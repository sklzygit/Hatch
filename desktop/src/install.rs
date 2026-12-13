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

fn regular_modules(path: &Path) -> bool {
    use std::os::windows::fs::MetadataExt;
    path.join("node_modules").symlink_metadata().is_ok_and(|m| {
        m.is_dir()
            && m.file_attributes()
                & windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT
                == 0
    })
}

pub fn setup_report(path: &Path) -> Result<serde_json::Value, String> {
    let mut report = hatchdesk::scan(path)?;
    let missing = crate::metadata::missing_packages(path);
    if !missing.is_empty() {
        let checks = report["checks"].as_array_mut().unwrap();
        if let Some(packages) = checks.iter_mut().find(|c| c["name"] == "Project packages") {
            packages["ok"] = false.into();
            packages["detail"] = "Some required packages are missing.".into();
        }
        // Never use npm ci for repairs. It removes the existing dependency tree.
        if regular_modules(path)
            && ["npm", "Node.js"]
                .iter()
                .all(|name| checks.iter().any(|c| c["name"] == *name && c["ok"] == true))
        {
            report["packageInstall"] =
                "npm install --ignore-scripts --no-audit --no-fund --progress=false --prefer-offline".into();
        }
    }
    report["missingPackages"] = serde_json::json!(missing);
    Ok(report)
}

fn check_project(path: &Path, preview: &str) -> Result<String, String> {
    if !path.is_absolute() || !path.join("package.json").is_file() {
        return Err("Choose a project with an absolute path and package.json.".into());
    }
    let report = setup_report(path)?;
    if report["packageInstall"].as_str() != Some(preview)
        || !report["checks"]
            .as_array()
            .unwrap()
            .iter()
            .any(|c| c["name"] == "Node.js" && c["ok"] == true)
        || (report["missingPackages"].as_array().unwrap().is_empty()
            && !matches!(path.join("node_modules").symlink_metadata(), Err(e) if e.kind()==std::io::ErrorKind::NotFound))
    {
        return Err("Setup requirements changed. Rescan and review the install command.".into());
    }
    let pm = preview.split_ascii_whitespace().next().unwrap_or_default();
    if pm == "corepack" {
        return Ok("corepack".into());
    }
    report["checks"]
        .as_array()
        .unwrap()
        .iter()
        .find(|c| c["name"] == pm)
        .and_then(|c| c["detail"].as_str())
        .map(str::to_owned)
        .ok_or_else(|| "Rescan the project.".to_owned())
}

pub(crate) fn locate(file: &str) -> Result<PathBuf, String> {
    std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default())
        .filter(|dir| dir.is_absolute())
        .map(|dir| dir.join(file))
        .find(|p| p.is_file())
        .ok_or_else(|| {
            format!("Could not locate {file} on PATH. Check the installation and restart Hatch.")
        })
}

fn node_path(path: &Path) -> Result<PathBuf, String> {
    match hatchdesk::runtimes::selected(path, "node") {
        Some(dir) => Ok(dir.join("node.exe")),
        None => locate("node.exe"),
    }
}
fn package_command(path: &Path, pm: &str) -> Result<Command, String> {
    match pm {
        "npm" => npm_command(path),
        "bun" => Ok(Command::new(locate("bun.exe")?)),
        "pnpm" | "yarn" => {
            let cli = if pm == "pnpm" {
                "pnpm/bin/pnpm.cjs"
            } else {
                "yarn/bin/yarn.js"
            };
            let mut cmd = Command::new(node_path(path)?);
            let script=std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default()).filter(|dir|dir.is_absolute()).map(|dir|if dir.ends_with(".bin"){dir.join("../").join(cli)}else{dir.join("node_modules").join(cli)}).find(|p|p.is_file()).ok_or_else(||format!("Hatch needs a standalone {pm} installation through npm. For other installations, follow the README manually."))?;
            cmd.arg(script)
                .env_remove("NODE_OPTIONS")
                .env("YARN_IGNORE_PATH", "1")
                .env("npm_config_manage_package_manager_versions", "false");
            Ok(cmd)
        }
        _ => Err("Unsupported package manager.".into()),
    }
}

fn run(path: &Path, preview: &str, log: impl Fn(String) + Sync) -> Result<(), String> {
    let expected = check_project(path, preview)?;
    // Only the exact command regenerated by the scanner reaches this point.
    let mut args = preview.split_ascii_whitespace();
    let pm = args.next().ok_or("Missing package manager.")?;
    if pm == "corepack" {
        let cli = hatchdesk::corepack(path).ok_or("Corepack is missing. Rescan the project.")?;
        let mut command = Command::new(node_path(path)?);
        command
            .arg(cli)
            .args(args)
            .current_dir(path)
            .env("PATH", hatchdesk::runtimes::search(path))
            .env_remove("NODE_OPTIONS")
            .env("COREPACK_ENABLE_AUTO_PIN", "0")
            .env("COREPACK_ENABLE_DOWNLOAD_PROMPT", "0")
            .env("COREPACK_ENV_FILE", "0")
            .env("YARN_IGNORE_PATH", "1")
            .env("YARN_ENABLE_SCRIPTS", "false")
            .env("GIT_TERMINAL_PROMPT", "0");
        return execute(command, pm, log);
    }
    let version = package_command(path, pm)?
        .arg("--version")
        .current_dir(std::env::temp_dir())
        .creation_flags(0x08000000)
        .output()
        .map_err(|e| e.to_string())?;
    if !version.status.success() || String::from_utf8_lossy(&version.stdout).trim() != expected {
        return Err(format!(
            "The installed {pm} version differs from the scan. Check your tools and rescan."
        ));
    }
    let mut command = package_command(path, pm)?;
    command
        .args(args)
        .env("GIT_TERMINAL_PROMPT", "0")
        .current_dir(path);
    command.env("PATH", hatchdesk::runtimes::search(path));
    execute(command, pm, log)
}
pub fn npm_command(path: &Path) -> Result<Command, String> {
    // Resolve the Node distribution before entering the project directory.
    let bin = std::env::split_paths(&hatchdesk::runtimes::search(path))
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
    winget_command(id)
}
#[tauri::command]
pub async fn install_git() -> Result<(), String> {
    let guard = Job::begin()?;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = guard;
        if crate::github::git_available() {
            return Ok(());
        }
        execute(winget_command("Git.Git")?, "WinGet", |_| {})?;
        if !crate::github::git_available() {
            return Err("Git was not found after setup. Try restarting Hatch.".into());
        }
        Ok(())
    })
    .await
    .map_err(|_| "Git setup stopped.")?
}
fn winget_command(id: &str) -> Result<Command, String> {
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

fn create_env(path: &Path, log: impl Fn(String) + Sync) -> Result<(), String> {
    if !path.is_absolute() {
        return Err("Choose a project folder.".into());
    }
    let report = hatchdesk::scan(path)?;
    if report["pythonEnv"] != false
        || !report["checks"]
            .as_array()
            .unwrap()
            .iter()
            .any(|c| c["name"] == "Python" && c["ok"] == true)
    {
        return Err("Check Python and rescan the project.".into());
    }
    let python = std::env::split_paths(&hatchdesk::runtimes::search(path))
        .filter(|dir| dir.is_absolute())
        .map(|dir| dir.join("python.exe"))
        .find(|p| p.is_file())
        .ok_or("Python was not found.")?;
    let destination = path.join(".venv");
    std::fs::create_dir(&destination)
        .map_err(|e| format!("Hatch requires a new .venv folder. {e}"))?;
    let mut cmd = Command::new(python);
    cmd.args(["-I", "-m", "venv"])
        .arg(destination)
        .current_dir(std::env::temp_dir());
    execute(cmd, "Python", log)
}

#[tauri::command]
pub async fn install(
    path: PathBuf,
    runtime: Option<String>,
    preview: Option<String>,
    output: tauri::ipc::Channel<String>,
) -> Result<(), String> {
    let guard = Job::begin()?;
    tauri::async_runtime::spawn_blocking(move || {
        let log = |line| {
            let _ = output.send(line);
        };
        let result = match runtime {
            None => run(&path, preview.as_deref().unwrap_or_default(), log),
            Some(name) if name == "pip" => {
                crate::python_packages::install(&path, preview.as_deref().unwrap_or_default(), log)
            }
            Some(name) if name == "venv" => create_env(&path, log),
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
    let preview = hatchdesk::scan(&dir).unwrap()["packageInstall"]
        .as_str()
        .unwrap()
        .to_owned();
    assert!(check_project(&dir, "npm install").is_err());
    let result = run(&dir, &preview, |line| lines.lock().unwrap().push(line));
    assert!(result.is_ok(), "{result:?} {lines:?}");
    assert!(!lines.lock().unwrap().is_empty());
    assert!(dir.join("node_modules/local/package.json").is_file());
    assert!(check_project(&dir, &preview).is_err());
    let local = dir.join("node_modules/local");
    fs::rename(&local, dir.join("saved-local")).unwrap();
    let repair = setup_report(&dir).unwrap();
    assert_eq!(repair["missingPackages"][0], "local");
    let cmd = repair["packageInstall"].as_str().unwrap();
    assert!(cmd.starts_with("npm install --ignore-scripts"));
    assert!(check_project(&dir, &preview).is_err());
    assert!(check_project(&dir, "npm ci").is_err());
    run(&dir, cmd, |_| {}).unwrap();
    assert!(local.join("package.json").is_file());
    assert!(check_project(&dir, cmd).is_err());
    fs::remove_dir_all(dir).unwrap();
}
#[test]
fn refuses_relative_path() {
    assert!(check_project(Path::new("."), "").is_err())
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

#[test]
fn create_isolated_venv() {
    let dir = std::env::temp_dir().join(format!("hatch python {}", std::process::id()));
    std::fs::create_dir(&dir).unwrap();
    std::fs::write(dir.join("requirements.txt"), "").unwrap();
    create_env(&dir, |line| println!("{line}")).unwrap();
    assert_eq!(hatchdesk::scan(&dir).unwrap()["pythonEnv"], true);
    assert!(create_env(&dir, |_| {}).is_err());
    let file = dir.join("requirements.txt");
    std::fs::write(&file, "pip>=1").unwrap();
    let plan = crate::python_packages::describe(&dir);
    let command = plan["command"].as_str().unwrap();
    std::fs::write(&file, "different").unwrap();
    assert!(crate::python_packages::install(&dir, command, |_| {})
        .unwrap_err()
        .contains("changed"));
    std::fs::write(&file, "pip>=1").unwrap();
    crate::python_packages::install(&dir, command, |line| println!("{line}")).unwrap();
    std::fs::write(
        dir.join(".venv/pyvenv.cfg"),
        "include-system-site-packages = true",
    )
    .unwrap();
    assert!(crate::python_packages::install(&dir, command, |_| {}).is_err());
    std::fs::remove_dir_all(dir).unwrap();
}

#[test]
#[ignore = "requires standalone pnpm, Yarn Classic and Bun on PATH"]
fn manager_installs() {
    use std::fs;
    for pm in ["pnpm", "yarn", "bun"] {
        let dir = std::env::temp_dir().join(format!("hatch-{pm}-{}", std::process::id()));
        fs::create_dir(&dir).unwrap();
        fs::create_dir(dir.join("lib")).unwrap();
        fs::write(
            dir.join("lib/package.json"),
            r#"{"name":"fixture-lib","version":"1.0.0"}"#,
        )
        .unwrap();
        fs::write(dir.join("package.json"),serde_json::json!({"name":"fixture","version":"1.0.0","packageManager":format!("{pm}@{}",String::from_utf8(package_command(&dir,pm).unwrap().arg("--version").output().unwrap().stdout).unwrap().trim()),"scripts":{"postinstall":"exit 9"},"dependencies":{"fixture-lib":"file:./lib"}}).to_string()).unwrap();
        for locked in [false, true] {
            let data = hatchdesk::scan(&dir).unwrap();
            let preview = data["packageInstall"]
                .as_str()
                .unwrap_or_else(|| panic!("{data}"));
            assert_eq!(preview.contains("--frozen-lockfile"), locked);
            run(&dir, preview, |line| println!("{pm} {line}")).unwrap();
            assert!(dir.join("node_modules/fixture-lib/package.json").is_file());
            fs::remove_dir_all(dir.join("node_modules")).unwrap();
        }
        fs::remove_dir_all(&dir).unwrap();
    }
}

#[test]
#[ignore = "requires Corepack and network on first run"]
fn corepack_yarn() {
    use std::fs;
    let root = std::env::temp_dir().join(format!("hatch-yarn4-{}", std::process::id()));
    fs::create_dir(&root).unwrap();
    fs::write(
        root.join("package.json"),
        r#"{"name":"sample","packageManager":"yarn@4.6.0","scripts":{"postinstall":"exit 9"}}"#,
    )
    .unwrap();
    for locked in [false, true] {
        let report = hatchdesk::scan(&root).unwrap();
        let preview = report["packageInstall"]
            .as_str()
            .unwrap_or_else(|| panic!("{report}"));
        assert!(preview.starts_with("corepack yarn@4.6.0 install --mode=skip-build"));
        assert_eq!(preview.contains("--immutable"), locked);
        assert!(check_project(&root, "corepack yarn@4.7.0 install --mode=skip-build").is_err());
        run(&root, preview, |line| println!("{line}")).unwrap();
        let r = hatchdesk::scan(&root).unwrap();
        assert!(r["tags"].to_string().contains("Plug'n'Play"));
        assert!(r["packageInstall"].is_null());
        fs::remove_file(root.join(".pnp.cjs")).unwrap();
    }
    fs::remove_dir_all(root).unwrap();
}

#[test]
#[ignore = "downloads a prebuilt packaging wheel from PyPI"]
fn python_wheel_install() {
    let tmp = tempfile::tempdir().unwrap();
    let path = tmp.path();
    std::fs::write(path.join("requirements.txt"), "packaging==25.0").unwrap();
    create_env(path, |_| {}).unwrap();
    let target = path.join(".venv/Lib/site-packages/packaging/__init__.py");
    assert!(!target.exists());
    let plan = crate::python_packages::describe(path);
    crate::python_packages::install(path, plan["command"].as_str().unwrap(), |line| {
        println!("{line}")
    })
    .unwrap();
    assert!(target.is_file());
}
