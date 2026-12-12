use std::{
    io::{BufRead, BufReader, Read},
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::atomic::{AtomicBool, Ordering},
    thread,
    time::{Duration, Instant},
};

static RUNNING: AtomicBool = AtomicBool::new(false);
pub struct Job;
impl Job {
    pub fn begin() -> Result<Self, String> {
        if RUNNING.swap(true, Ordering::SeqCst) {
            return Err("A setup task is already running.".into());
        }
        STOP.store(false, Ordering::SeqCst);
        Ok(Self)
    }
}
impl Drop for Job {
    fn drop(&mut self) {
        RUNNING.store(false, Ordering::SeqCst);
    }
}
static STOP: AtomicBool = AtomicBool::new(false);

#[tauri::command]
pub fn cancel_install() {
    STOP.store(true, Ordering::SeqCst);
}

fn check_project(path: &Path) -> Result<(), String> {
    if !path.is_absolute() || !path.join("package.json").is_file() {
        return Err("Choose a project with an absolute path and package.json.".into());
    }
    let report = hatchdesk::scan(path)?;
    let ready = |name: &str| {
        report["checks"]
            .as_array()
            .unwrap()
            .iter()
            .any(|c| c["name"] == name && c["ok"] == true)
    };
    if !ready("npm") || !ready("Node.js") || path.join("node_modules").exists() {
        return Err("Setup requirements changed. Rescan and check Node.js and npm.".into());
    }
    Ok(())
}

fn run(path: &Path, log: impl Fn(String) + Sync) -> Result<(), String> {
    check_project(path)?;
    let mut command = npm_command()?;
    command
        .args([
            "install",
            "--ignore-scripts",
            "--no-audit",
            "--no-fund",
            "--progress=false",
        ])
        .current_dir(path);
    execute(command, "npm", log)
}
pub fn npm_command() -> Result<Command, String> {
    // Resolve the Node distribution before entering the project directory.
    let bin = std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default())
        .find(|dir| dir.is_absolute() && dir.join("node.exe").is_file())
        .ok_or("Node.js was not found on PATH.")?;
    let cli = bin.join("node_modules/npm/bin/npm-cli.js");
    if !cli.is_file() {
        return Err(
            "This Node installation does not include npm. Use the copy command instead.".into(),
        );
    }
    let mut command = Command::new(bin.join("node.exe"));
    command
        .arg(cli)
        .env_remove("NODE_OPTIONS")
        .env("GIT_TERMINAL_PROMPT", "0");
    Ok(command)
}

fn runtime_command(report: &serde_json::Value, name: &str) -> Result<Command, String> {
    let detail = report["checks"]
        .as_array()
        .and_then(|checks| {
            checks
                .iter()
                .find(|c| c["name"] == name && c["ok"] == false)
        })
        .and_then(|check| check["detail"].as_str())
        .unwrap_or("");
    let id = hatchdesk::runtime_id(name, detail)
        .ok_or("This runtime is no longer eligible. Rescan the project.")?;
    let dir = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .ok_or("Missing LOCALAPPDATA")?
        .join("Microsoft/WindowsApps");
    let program = dir.join("winget.exe");
    if !program.is_file() {
        return Err("WinGet is unavailable. Install Microsoft App Installer or set up the runtime manually.".into());
    }
    let mut command = Command::new(program);
    command.args(hatchdesk::winget_args(id)).current_dir(dir);
    Ok(command)
}
pub fn execute(
    mut command: Command,
    label: &str,
    log: impl Fn(String) + Sync,
) -> Result<(), String> {
    if STOP.load(Ordering::SeqCst) {
        return Err("Operation cancelled.".into());
    }
    let mut child = command
        .creation_flags(0x08000000)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    let stdout = child.stdout.take().unwrap();
    let stderr = child.stderr.take().unwrap();
    thread::scope(|s| {
        let stream = |reader: Box<dyn Read + Send>| {
            for line in BufReader::new(reader).split(b'\n').map_while(Result::ok) {
                if !line.is_empty() {
                    log(String::from_utf8_lossy(&line[..line.len().min(4096)])
                        .trim_end()
                        .to_owned())
                }
            }
        };
        s.spawn(move || stream(Box::new(stdout)));
        s.spawn(move || stream(Box::new(stderr)));
        let start = Instant::now();
        loop {
            match child.try_wait() {
                Ok(Some(status)) if status.success() => return Ok(()),
                Ok(Some(status)) => return Err(format!("{label} exited with {status}")),
                Err(e) => return Err(e.to_string()),
                Ok(None) => {}
            }
            let cancelled = STOP.load(Ordering::SeqCst);
            if cancelled || start.elapsed() > Duration::from_secs(300) {
                let _ = child.kill();
                let _ = child.wait();
                return Err(if cancelled {
                    "Operation cancelled."
                } else {
                    "Operation timed out."
                }
                .into());
            }
            thread::sleep(Duration::from_millis(100));
        }
    })
}

#[tauri::command]
pub async fn install(
    path: PathBuf,
    runtime: Option<String>,
    output: tauri::ipc::Channel<String>,
) -> Result<(), String> {
    let guard = Job::begin()?;
    tauri::async_runtime::spawn_blocking(move || {
        let log = |line| {
            let _ = output.send(line);
        };
        let result = match runtime {
            None => run(&path, log),
            Some(name) => hatchdesk::scan(&path)
                .and_then(|report| runtime_command(&report, &name))
                .and_then(|command| execute(command, "WinGet", log)),
        };
        drop(guard);
        result
    })
    .await
    .map_err(|e| e.to_string())?
}

#[test]
fn local_install_skips_scripts() {
    use std::fs;
    let dir = std::env::temp_dir().join(format!("hatchdesk npm test {}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    fs::create_dir(dir.join("local")).unwrap();
    fs::write(
        dir.join("local/package.json"),
        r#"{"name":"local","version":"1.0.0"}"#,
    )
    .unwrap();
    fs::write(dir.join("package.json"),r#"{"name":"fixture","version":"1.0.0","dependencies":{"local":"file:./local"},"scripts":{"postinstall":"exit 9"}}"#).unwrap();
    fs::write(dir.join(".npmrc"), "offline=true\n").unwrap();
    let lines = std::sync::Mutex::new(Vec::new());
    let result = run(&dir, |line| lines.lock().unwrap().push(line));
    assert!(result.is_ok(), "{result:?} {lines:?}");
    assert!(!lines.lock().unwrap().is_empty());
    assert!(dir.join("node_modules/local/package.json").is_file());
    assert!(check_project(&dir).is_err());
    fs::remove_dir_all(dir).unwrap();
}
#[test]
fn refuses_relative_path() {
    assert!(check_project(Path::new(".")).is_err())
}

#[test]
fn runtime_install_rejects_stale_or_unknown_requests() {
    for (name, detail, ok) in [
        ("python", "Missing", false),
        ("Go", "1.21", true),
        ("Python", "Missing / needs >=3.14", false),
    ] {
        let report = serde_json::json!({"checks":[{"name":name,"detail":detail,"ok":ok}]});
        assert!(runtime_command(&report, name).is_err());
    }
}

#[test]
fn winget_preview_uses_expected_args() {
    let report = serde_json::json!({"checks":[{"name":"Python","detail":"Missing","ok":false}]});
    let dir =
        PathBuf::from(std::env::var_os("LOCALAPPDATA").unwrap()).join("Microsoft/WindowsApps");
    if dir.join("winget.exe").symlink_metadata().is_err() {
        return;
    }
    let cmd = runtime_command(&report, "Python").unwrap();
    assert_eq!(
        cmd.get_args().collect::<Vec<_>>(),
        hatchdesk::winget_args("Python.Python.3.13")
    );
    assert_eq!(cmd.get_current_dir(), Some(dir.as_path()));
}
