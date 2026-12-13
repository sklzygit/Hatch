use serde_json::{json, Value};
use std::{
    collections::{HashMap, VecDeque},
    io::Read,
    os::windows::{
        io::{AsRawHandle, FromRawHandle, OwnedHandle},
        process::CommandExt,
    },
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{Arc, Mutex},
    thread,
    time::Instant,
};
use windows_sys::Win32::System::JobObjects::*;

fn last_error() -> String {
    std::io::Error::last_os_error().to_string()
}
pub(crate) struct ProcessTree(OwnedHandle);
impl ProcessTree {
    pub(crate) fn new() -> Result<Self, String> {
        // SAFETY: an unnamed, non-inheritable job has one owner. Closing it ends only its assigned processes.
        unsafe {
            let raw = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if raw.is_null() {
                return Err(last_error());
            }
            let handle = OwnedHandle::from_raw_handle(raw);
            let mut limits = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
            limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            if SetInformationJobObject(
                raw,
                JobObjectExtendedLimitInformation,
                (&limits as *const JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
                size_of_val(&limits) as u32,
            ) == 0
            {
                return Err(last_error());
            }
            Ok(Self(handle))
        }
    }
    pub(crate) fn attach_handle(
        &self,
        handle: std::os::windows::io::RawHandle,
    ) -> Result<(), String> {
        // SAFETY: both handles remain live for the duration of this call.
        if unsafe { AssignProcessToJobObject(self.0.as_raw_handle(), handle) } == 0 {
            Err(last_error())
        } else {
            Ok(())
        }
    }
    fn sample(&self) -> (i64, usize) {
        let mut cpu = JOBOBJECT_BASIC_ACCOUNTING_INFORMATION::default();
        let mut memory = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
        // SAFETY: buffers match their information classes and are initialized even if sampling fails.
        unsafe {
            QueryInformationJobObject(
                self.0.as_raw_handle(),
                JobObjectBasicAccountingInformation,
                (&mut cpu as *mut JOBOBJECT_BASIC_ACCOUNTING_INFORMATION).cast(),
                size_of_val(&cpu) as u32,
                std::ptr::null_mut(),
            );
            QueryInformationJobObject(
                self.0.as_raw_handle(),
                JobObjectExtendedLimitInformation,
                (&mut memory as *mut JOBOBJECT_EXTENDED_LIMIT_INFORMATION).cast(),
                size_of_val(&memory) as u32,
                std::ptr::null_mut(),
            );
        }
        (
            cpu.TotalKernelTime + cpu.TotalUserTime,
            memory.PeakJobMemoryUsed,
        )
    }
}

type Logs = Arc<Mutex<VecDeque<String>>>;
fn drain(mut input: impl Read + Send + 'static, lines: Logs) {
    thread::spawn(move || {
        let mut buffer = [0; 4096];
        let mut pending = Vec::new();
        loop {
            let n = input.read(&mut buffer).unwrap_or(0);
            for &byte in buffer[..n].iter().chain((n == 0).then_some(&b'\n')) {
                if byte != b'\n' && byte != b'\r' {
                    pending.push(byte);
                    if pending.len() < 4096 {
                        continue;
                    }
                }
                if pending.is_empty() {
                    continue;
                }
                let mut out = lines.lock().unwrap();
                if out.len() >= 300 {
                    out.pop_front();
                }
                out.push_back(String::from_utf8_lossy(&pending).into_owned());
                pending.clear();
            }
            if n == 0 {
                break;
            }
        }
    });
}

// Start suspended so even a fast launcher cannot create children outside its job.
fn resume_launcher(child: &Child) -> Result<(), String> {
    use windows_sys::Win32::{
        Foundation::INVALID_HANDLE_VALUE,
        System::{Diagnostics::ToolHelp::*, Threading::*},
    };
    // SAFETY: handles are validated and owned, and only the newly created child's thread is resumed.
    unsafe {
        let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPTHREAD, 0);
        if snapshot == INVALID_HANDLE_VALUE {
            return Err(last_error());
        }
        let snapshot = OwnedHandle::from_raw_handle(snapshot);
        let mut entry = THREADENTRY32 {
            dwSize: std::mem::size_of::<THREADENTRY32>() as u32,
            ..Default::default()
        };
        let mut found = Thread32First(snapshot.as_raw_handle(), &mut entry);
        while found != 0 {
            if entry.th32OwnerProcessID == child.id() {
                let handle = OpenThread(
                    THREAD_SUSPEND_RESUME | THREAD_QUERY_LIMITED_INFORMATION,
                    0,
                    entry.th32ThreadID,
                );
                if handle.is_null() {
                    return Err(last_error());
                }
                let handle = OwnedHandle::from_raw_handle(handle);
                if GetProcessIdOfThread(handle.as_raw_handle()) != child.id() {
                    return Err("Launcher changed.".into());
                }
                if ResumeThread(handle.as_raw_handle()) == u32::MAX {
                    return Err(last_error());
                }
                return Ok(());
            }
            found = Thread32Next(snapshot.as_raw_handle(), &mut entry);
        }
        Err("Could not start the managed process.".into())
    }
}
fn launch_command(path: &Path, script: &str, preview: &str) -> Result<Command, String> {
    let locate =
        |file: &str| match hatchdesk::runtimes::selected(path, file.trim_end_matches(".exe")) {
            Some(dir) => Ok(dir.join(file)),
            None => crate::install::locate(file),
        };
    let mut command = match script {
        name if hatchdesk::python_app::FILES.contains(&name) => {
            let args = hatchdesk::python_app::arguments(path, script)
                .ok_or("Python entry point changed. Rescan.")?;
            let local = path.join(".venv/Scripts/python.exe");
            let interpreter = if local.is_file() {
                ".venv/Scripts/python.exe"
            } else {
                "python"
            };
            if preview != format!("{interpreter} {}", args.join(" ")) {
                return Err("Python environment changed. Rescan.".into());
            }
            let mut cmd = Command::new(if local.is_file() {
                local
            } else {
                locate("python.exe")?
            });
            cmd.args(args);
            cmd
        }
        "Rust" => {
            let mut cmd = Command::new(locate("cargo.exe")?);
            cmd.arg("run");
            cmd
        }
        "Go" => {
            let mut cmd = Command::new(locate("go.exe")?);
            cmd.args(["run", "."]);
            cmd
        }
        name if hatchdesk::desktop_app::desktop_args(name).is_some() => {
            let mut cmd = crate::install::npm_command(path)?;
            cmd.args(["--ignore-scripts", "run"])
                .args(hatchdesk::desktop_app::desktop_args(name).unwrap());
            cmd
        }
        "dev" | "start" | "preview" | "serve" | "watch" => {
            let mut cmd = crate::install::npm_command(path)?;
            cmd.args(["--ignore-scripts", "run", script]);
            cmd
        }
        _ => return Err("Unsupported launch target.".into()),
    };
    command
        .env_remove("NODE_OPTIONS")
        .env("PATH", hatchdesk::runtimes::search(path));
    Ok(command)
}
struct Run {
    group: Option<u32>,
    path: PathBuf,
    script: String,
    preview: String,
    child: Child,
    tree: Option<ProcessTree>,
    lines: Logs,
    started: Instant,
    last: Instant,
    ticks: i64,
    cpu: f64,
    peak: usize,
    state: String,
    elapsed: u64,
}
impl Run {
    fn spawn(path: &Path, script: &str, preview: &str) -> Result<Self, String> {
        let tree = ProcessTree::new()?;
        let mut child = launch_command(path, script, preview)?
            .env("NO_COLOR", "1")
            .env("GIT_TERMINAL_PROMPT", "0")
            .creation_flags(0x08000000 | windows_sys::Win32::System::Threading::CREATE_SUSPENDED)
            .current_dir(path)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|e| e.to_string())?;
        if let Err(e) = tree
            .attach_handle(child.as_raw_handle())
            .and_then(|_| resume_launcher(&child))
        {
            let _ = child.kill();
            let _ = child.wait();
            return Err(e);
        }
        let lines = Logs::default();
        drain(child.stdout.take().unwrap(), lines.clone());
        drain(child.stderr.take().unwrap(), lines.clone());
        let now = Instant::now();
        Ok(Self {
            group: None,
            path: path.into(),
            script: script.into(),
            preview: preview.into(),
            child,
            tree: Some(tree),
            lines,
            started: now,
            last: now,
            ticks: 0,
            cpu: 0.,
            peak: 0,
            state: "Running".into(),
            elapsed: 0,
        })
    }
    fn stop(&mut self) {
        if self.tree.take().is_some() {
            let _ = self.child.wait();
            self.state = "Stopped".into();
            self.cpu = 0.;
            self.elapsed = self.started.elapsed().as_secs()
        }
    }
    fn refresh(&mut self) {
        let Some(tree) = &self.tree else { return };
        self.elapsed = self.started.elapsed().as_secs();
        if let Ok(Some(exit)) = self.child.try_wait() {
            self.state = if exit.success() {
                "Finished".into()
            } else {
                format!("Exited {}", exit.code().unwrap_or(-1))
            };
            self.tree = None;
            self.cpu = 0.;
            return;
        }
        let delta = self.last.elapsed().as_secs_f64();
        if delta >= 0.4 {
            let (ticks, peak) = tree.sample();
            self.cpu = ((ticks - self.ticks).max(0) as f64
                / 100000.0
                / delta
                / thread::available_parallelism().map_or(1, usize::from) as f64)
                .min(100.);
            self.last = Instant::now();
            self.ticks = ticks;
            self.peak = peak;
        }
    }
}
#[derive(Default)]
pub struct Workspace(
    Mutex<HashMap<String, Run>>,
    Mutex<()>,
    std::sync::atomic::AtomicU32,
);
impl Workspace {
    fn start(&self, path: PathBuf, script: String, preview: String) -> Result<(), String> {
        self.start_many(vec![(path, script, preview)])
    }
    fn start_many(&self, targets: Vec<(PathBuf, String, String)>) -> Result<(), String> {
        self.ordered(targets, vec![])
    }
    fn ordered(
        &self,
        targets: Vec<(PathBuf, String, String)>,
        markers: Vec<String>,
    ) -> Result<(), String> {
        let _startup = self
            .1
            .try_lock()
            .map_err(|_| "Another group is starting.")?;
        use std::sync::atomic::{AtomicU32, Ordering};
        let epoch = self.2.load(Ordering::SeqCst);
        static NEXT: AtomicU32 = AtomicU32::new(1);
        if targets.is_empty() || targets.len() > 8 {
            return Err("Choose up to eight projects.".into());
        }
        let mut checked = Vec::new();
        let mut keys = std::collections::HashSet::new();
        for (path, script, preview) in targets {
            if !path.is_absolute() {
                return Err("Choose an absolute path.".into());
            }
            let key = path
                .canonicalize()
                .map_err(|e| e.to_string())?
                .to_string_lossy()
                .to_lowercase();
            if !keys.insert(key.clone()) {
                return Err("Choose each folder once.".into());
            }
            crate::github::validate_launch(&hatchdesk::scan(&path)?, &script, &preview)?;
            checked.push((key, path, script, preview));
        }
        let mut runs = self.0.lock().unwrap();
        if runs.len() + keys.iter().filter(|k| !runs.contains_key(*k)).count() > 32 {
            return Err("Clear stopped processes before starting more.".into());
        }
        for key in keys {
            if let Some(old) = runs.get_mut(&key) {
                old.refresh();
                if old.tree.is_some() {
                    return Err(format!(
                        "Already running: {}. Use the Processes tab.",
                        old.path.display()
                    ));
                }
            }
        }
        drop(runs);
        let group = (checked.len() > 1).then(|| NEXT.fetch_add(1, Ordering::Relaxed));
        let mut staged = Vec::new();
        for (i, (key, path, script, preview)) in checked.into_iter().enumerate() {
            // Dropping the staged jobs stops only this batch if spawning a later member fails.
            let mut run = Run::spawn(&path, &script, &preview)?;
            run.group = group;
            if let Some(marker) = markers.get(i).filter(|m| !m.is_empty()) {
                let start = Instant::now();
                loop {
                    run.refresh();
                    if self.2.load(Ordering::SeqCst) != epoch {
                        return Err("Group cancelled.".into());
                    }
                    if run.tree.is_none() || start.elapsed().as_secs() >= 45 {
                        return Err(format!(
                            "{} did not produce the expected output in time. Group stopped.",
                            path.display()
                        ));
                    }
                    if run
                        .lines
                        .lock()
                        .unwrap()
                        .iter()
                        .any(|line| line.contains(marker))
                    {
                        break;
                    }
                    thread::sleep(std::time::Duration::from_millis(80));
                }
            }
            staged.push((key, run));
        }
        let mut runs = self.0.lock().unwrap();
        if self.2.load(Ordering::SeqCst) != epoch {
            return Err("Group cancelled.".into());
        }
        runs.extend(staged);
        Ok(())
    }
    fn stop_group(&self, group: u32) {
        for run in self
            .0
            .lock()
            .unwrap()
            .values_mut()
            .filter(|r| r.group == Some(group))
        {
            run.stop();
        }
    }

    pub fn tray_items(&self) -> Vec<(u32, String)> {
        let mut entries = Vec::new();
        for run in self.0.lock().unwrap().values_mut() {
            if run.tree.is_some() && run.child.try_wait().ok().flatten().is_none() {
                let name = run.path.file_name().unwrap_or_default().to_string_lossy();
                entries.push((run.child.id(), name.to_string()));
            }
        }
        entries.sort();
        entries
    }
    pub fn tray_target(&self, pid: u32, stop: bool) -> Option<Value> {
        let mut runs = self.0.lock().unwrap();
        let (id, run) = runs
            .iter_mut()
            .find(|(_, r)| r.tree.is_some() && r.child.id() == pid)?;
        run.refresh();
        run.tree.as_ref()?;
        if stop {
            run.stop();
            return None;
        }
        Some(
            json!({"id":id,"pid":pid,"path":run.path,"script":run.script,"preview":run.preview,"status":run.state}),
        )
    }
    pub fn stop_all(&self) {
        self.2.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        for run in self.0.lock().unwrap().values_mut() {
            run.stop()
        }
    }
}
#[tauri::command]
pub async fn start_group(
    app: tauri::AppHandle,
    targets: Vec<(PathBuf, String, String)>,
    markers: Vec<String>,
) -> Result<(), String> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || app.state::<Workspace>().ordered(targets, markers))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn stop_group(state: tauri::State<Workspace>, group: u32) {
    state.stop_group(group)
}
#[tauri::command]
pub async fn start_project(
    app: tauri::AppHandle,
    path: PathBuf,
    script: String,
    preview: String,
) -> Result<(), String> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<Workspace>().start(path, script, preview)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn processes(state: tauri::State<Workspace>, selected: Option<String>) -> Vec<Value> {
    let mut runs = state.0.lock().unwrap();
    let mut items = Vec::new();
    for (key, r) in runs.iter_mut() {
        r.refresh();
        let lines = if selected.as_ref() == Some(key) {
            json!(*r.lines.lock().unwrap())
        } else {
            Value::Null
        };
        // Other rows only need recent local address candidates while Running is visible.
        let addresses = if selected.is_some() && lines.is_null() && r.state == "Running" {
            let log = r.lines.lock().unwrap();
            let mut candidates: Vec<_> = log
                .iter()
                .rev()
                .filter(|line| {
                    ["localhost:", "127.0.0.1:", "0.0.0.0:", "[::1]:"]
                        .iter()
                        .any(|host| line.contains(host))
                })
                .take(8)
                .collect();
            candidates.reverse();
            json!(candidates)
        } else {
            Value::Null
        };
        items.push(json!({"addresses":addresses,"group":r.group,"id":key,"path":r.path,"script":r.script,"preview":r.preview,"status":r.state,"elapsed":r.elapsed,"cpu":r.cpu,"peak":r.peak,"pid":r.child.id(),"lines":lines}));
    }
    items.sort_by_key(|v| std::cmp::Reverse(v["pid"].as_u64()));
    items
}
#[tauri::command]
pub fn control(
    state: tauri::State<Workspace>,
    id: String,
    action: String,
    pid: Option<u32>,
) -> Result<(), String> {
    let mut runs = state.0.lock().unwrap();
    let r = runs.get_mut(&id).ok_or("Session no longer exists.")?;
    if pid.is_some_and(|x| x != r.child.id()) {
        return Err("The session changed. Review the current project.".into());
    }
    match action.as_str() {
        "stop" => r.stop(),
        "clear" if r.tree.is_none() => {
            runs.remove(&id);
        }
        _ => return Err("Stop the project before clearing it.".into()),
    }
    Ok(())
}
#[tauri::command]
pub fn open_local(port: u16, https: bool) -> Result<(), String> {
    if port == 0 {
        return Err("Missing port".into());
    }
    let protocol = if https { "https" } else { "http" };
    Command::new(
        PathBuf::from(std::env::var_os("SystemRoot").ok_or("Windows folder unavailable")?)
            .join("explorer.exe"),
    )
    .arg(format!("{protocol}://localhost:{port}/"))
    .spawn()
    .map(|_| ())
    .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{fs, net::TcpListener, time::Duration};

    #[test]
    fn python_launch_matches_review_and_rejects_changed_framework() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::create_dir_all(root.join(".venv/Scripts")).unwrap();
        fs::write(root.join(".venv/Scripts/python.exe"), "").unwrap();
        fs::write(root.join("app.py"), "import streamlit as st").unwrap();
        let preview = ".venv/Scripts/python.exe -u -m streamlit run app.py --server.address=127.0.0.1 --server.headless=true --browser.gatherUsageStats=false";
        let cmd = launch_command(root, "app.py", preview).unwrap();
        assert!(cmd.get_args().eq(preview.split_whitespace().skip(1)));
        fs::write(root.join("app.py"), "print('hello')").unwrap();
        assert!(launch_command(root, "app.py", preview).is_err());
    }
    #[test]
    fn two_servers_are_isolated() {
        let dir = std::env::temp_dir().join(format!("hatch runs {}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        let body = "node server.cjs";
        fs::write(
            dir.join("package.json"),
            json!({"scripts":{"dev":body}}).to_string(),
        )
        .unwrap();
        fs::write(dir.join("server.cjs"),"const s=require('node:net').createServer();s.listen(0,'127.0.0.1',()=>console.log('PORT='+s.address().port))").unwrap();
        let launch =
            || {
                let run = Run::spawn(&dir, "dev", body).unwrap();
                for _ in 0..150 {
                    let found =
                        run.lines.lock().unwrap().iter().find_map(|s| {
                            s.strip_prefix("PORT=").and_then(|p| p.parse::<u16>().ok())
                        });
                    if let Some(port) = found {
                        return (run, port);
                    }
                    thread::sleep(Duration::from_millis(100));
                }
                panic!("No port: {:?}", run.lines.lock().unwrap())
            };
        let (mut a, pa) = launch();
        let (mut b, pb) = launch();
        a.stop();
        thread::sleep(Duration::from_millis(250));
        assert!(TcpListener::bind(("127.0.0.1", pa)).is_ok());
        assert!(TcpListener::bind(("127.0.0.1", pb)).is_err());
        b.stop();
        let (mut restart, _) = launch();
        restart.stop();
        let workspace = Workspace::default();
        fs::create_dir(dir.join("node_modules")).unwrap();
        let start = || workspace.start(dir.clone(), "dev".into(), body.into());
        start().unwrap();
        assert!(start().unwrap_err().contains("Already running"));
        let items = workspace.tray_items();
        assert_eq!(items.len(), 1);
        let pid = items[0].0;
        assert_eq!(workspace.tray_target(pid, false).unwrap()["pid"], pid);
        workspace.tray_target(pid, true);
        assert!(workspace.tray_items().is_empty());
        assert!(workspace.tray_target(pid, false).is_none());
        start().unwrap();
        workspace.stop_all();
        fs::write(dir.join("server.cjs"), "process.exit(1)").unwrap();
        start().unwrap();
        for _ in 0..100 {
            thread::sleep(Duration::from_millis(100));
            let mut runs = workspace.0.lock().unwrap();
            let run = runs.values_mut().next().unwrap();
            run.refresh();
            if run.tree.is_none() {
                break;
            }
        }
        assert_eq!(
            workspace.0.lock().unwrap().values().next().unwrap().state,
            "Exited 1"
        );
        fs::remove_dir_all(dir).unwrap();
    }
}

#[test]
fn grouped_native_launches() {
    use std::{fs, time::Duration};
    let dir = std::env::temp_dir().join(format!("hatch-native-{}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    let python = dir.join("python");
    let rust = dir.join("rust");
    let other = dir.join("other");
    for path in [&python, &other] {
        fs::create_dir(path).unwrap();
        fs::write(
            path.join("main.py"),
            "import time\nprint('ready')\ntime.sleep(90)",
        )
        .unwrap();
    }
    fs::create_dir_all(rust.join("src")).unwrap();
    fs::write(
        rust.join("Cargo.toml"),
        "[package]\nname='fixture'\nversion='0.1.0'\nedition='2021'",
    )
    .unwrap();
    fs::write(
        rust.join("src/main.rs"),
        r#"fn main(){println!("ready");std::thread::sleep(std::time::Duration::from_secs(90));}"#,
    )
    .unwrap();
    let workspace = Workspace::default();
    let targets = vec![
        (python.clone(), "main.py".into(), "python -u main.py".into()),
        (rust.clone(), "Rust".into(), "cargo run".into()),
    ];
    let mut invalid = targets.clone();
    invalid[1].2 = String::from("edited");
    assert!(workspace.start_many(invalid).is_err());
    assert!(workspace.0.lock().unwrap().is_empty());
    workspace
        .start(other, "main.py".into(), "python -u main.py".into())
        .unwrap();
    workspace.start_many(targets).unwrap();
    for _ in 0..300 {
        if workspace
            .0
            .lock()
            .unwrap()
            .values()
            .all(|r| r.lines.lock().unwrap().iter().any(|line| line == "ready"))
        {
            break;
        }
        thread::sleep(Duration::from_millis(100));
    }
    let group = {
        let runs = workspace.0.lock().unwrap();
        for run in runs.values() {
            let lines = run.lines.lock().unwrap();
            assert!(lines.iter().any(|l| l == "ready"), "{lines:?}");
        }
        runs.values().find_map(|r| r.group).unwrap()
    };
    workspace.stop_group(group);
    for run in workspace.0.lock().unwrap().values_mut() {
        run.refresh();
        assert_eq!(run.tree.is_some(), run.group.is_none());
    }
    workspace.stop_all();
    fs::remove_dir_all(dir).unwrap();
}

#[test]
#[ignore = "requires Go and Python"]
fn go_before_python() {
    use std::fs;
    let root = std::env::temp_dir().join(format!("hatch-order-{}", std::process::id()));
    fs::create_dir(&root).unwrap();
    let ui = root.join("frontend");
    fs::create_dir(&ui).unwrap();
    fs::write(root.join("go.mod"), "module local.test/backend\ngo 1.20").unwrap();
    fs::write(root.join("main.go"),r#"package main
import ("time";"os";"fmt")
func main(){time.Sleep(time.Second);os.WriteFile("flag",[]byte("ok"),0600);fmt.Println("server ready");time.Sleep(time.Minute)}"#).unwrap();
    fs::write(ui.join("app.py"),"import pathlib,time\nassert pathlib.Path('../flag').exists()\nprint('client ready')\ntime.sleep(60)").unwrap();
    let ws = Workspace::default();
    ws.ordered(
        vec![
            (root.clone(), "Go".into(), "go run .".into()),
            (ui, "app.py".into(), "python -u app.py".into()),
        ],
        vec!["server ready".into(), "client ready".into()],
    )
    .unwrap();
    ws.stop_all();
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn tauri_uses_desktop_command() {
    let root = std::env::temp_dir().join(format!("desktop-args-{}", std::process::id()));
    std::fs::create_dir(&root).unwrap();
    std::fs::write(
        root.join("package.json"),
        r#"{"scripts":{"tauri":"node fixture.cjs","dev":"exit 88"}}"#,
    )
    .unwrap();
    std::fs::write(
        root.join("fixture.cjs"),
        "console.log('target='+process.argv[2])",
    )
    .unwrap();
    let mut cmd = launch_command(&root, "Desktop", "").unwrap();
    let output = cmd.current_dir(&root).output().unwrap();
    assert!(output.status.success());
    assert!(String::from_utf8_lossy(&output.stdout).contains("target=dev"));
    std::fs::remove_dir_all(root).unwrap();
}
