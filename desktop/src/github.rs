use serde_json::Value;
use std::{
    fs,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::Command,
};

fn repository(input: &str) -> Result<(&str, &str), String> {
    let error = "Enter a public https://github.com/owner/repository URL.";
    let raw = input
        .trim()
        .strip_prefix("https://github.com/")
        .ok_or(error)?
        .trim_end_matches('/');
    let (owner, name) = raw.split_once('/').ok_or(error)?;
    let name = name.strip_suffix(".git").unwrap_or(name);
    let allowed = |c: u8| c.is_ascii_alphanumeric() || c == b'-';
    let base = name
        .split('.')
        .next()
        .unwrap_or_default()
        .to_ascii_uppercase();
    let reserved = matches!(base.as_str(), "CON" | "AUX" | "PRN" | "NUL")
        || ((base.starts_with("COM") || base.starts_with("LPT"))
            && base.len() == 4
            && base.as_bytes()[3].is_ascii_digit());
    if owner.is_empty()
        || owner.len() > 39
        || !owner.bytes().all(allowed)
        || owner.starts_with('-')
        || owner.ends_with('-')
        || name.is_empty()
        || name.len() > 100
        || name.ends_with('.')
        || name.eq_ignore_ascii_case(".git")
        || reserved
        || !name.bytes().all(|c| allowed(c) || matches!(c, b'.' | b'_'))
    {
        return Err(error.into());
    }
    Ok((owner, name))
}

fn clone_to(url: &str, parent: &Path, log: impl Fn(String) + Sync) -> Result<PathBuf, String> {
    let (owner, name) = repository(url)?;
    if !parent.is_absolute() || !parent.is_dir() {
        return Err("Choose an existing parent folder.".into());
    }
    let git = std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default())
        .filter(|p| p.is_absolute())
        .map(|p| p.join("git.exe"))
        .find(|p| p.is_file())
        .ok_or("Install Git for Windows and restart Hatch.")?;
    let destination = parent.join(name);
    if let Err(e) = fs::create_dir(&destination) {
        if e.kind() == std::io::ErrorKind::AlreadyExists {
            return Err(
                "Destination exists. Choose another parent or open the existing project.".into(),
            );
        }
        return Err(e.to_string());
    }
    let mut cmd = Command::new(git);
    cmd.current_dir(std::env::temp_dir())
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_ALLOW_PROTOCOL", "https")
        .env("GIT_CONFIG_GLOBAL", "NUL")
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .env("GIT_CONFIG_COUNT", "0")
        .env_remove("GIT_CONFIG_PARAMETERS")
        .env_remove("GIT_DIR")
        .env_remove("GIT_WORK_TREE")
        .env_remove("GIT_TEMPLATE_DIR")
        .args([
            "-c",
            "http.sslBackend=schannel",
            "-c",
            "core.hooksPath=NUL",
            "-c",
            "credential.helper=",
            "clone",
            "--progress",
            "--no-recurse-submodules",
            "--",
        ])
        .arg(format!("https://github.com/{owner}/{name}.git"))
        .arg(&destination);
    if let Err(err) = crate::install::execute(cmd, "Git", log) {
        // Only remove the empty directory just reserved. Preserve any partial checkout.
        let _ = fs::remove_dir(&destination);
        return Err(err);
    }
    Ok(destination)
}

#[tauri::command]
pub async fn clone_github(
    url: String,
    parent: PathBuf,
    output: tauri::ipc::Channel<String>,
) -> Result<PathBuf, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = crate::install::Job::begin()?;
        clone_to(&url, &parent, |line| {
            let _ = output.send(line);
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

fn validate_launch(report: &Value, script: &str, preview: &str) -> Result<(), String> {
    if !matches!(script, "dev" | "start")
        || report["launch"]["name"] != script
        || report["launch"]["body"] != preview
        || !report["steps"].as_array().is_some_and(Vec::is_empty)
    {
        return Err("Project requirements or script changed. Scan again before starting.".into());
    }
    Ok(())
}

#[tauri::command]
pub async fn start_project(path: PathBuf, script: String, preview: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !path.is_absolute() {
            return Err("Choose an absolute path.".into());
        }
        validate_launch(&hatchdesk::scan(&path)?, &script, &preview)?;
        let mut command = crate::install::npm_command()?;
        let mut child = command
            .args(["--ignore-scripts", "run", &script])
            .current_dir(path)
            .creation_flags(0x00000010)
            .spawn()
            .map_err(|e| e.to_string())?;
        std::thread::spawn(move || {
            let _ = child.wait();
        });
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[test]
fn accepts_only_repository_roots() {
    assert_eq!(
        repository("https://github.com/sample-org/a.b_c.git/").unwrap(),
        ("sample-org", "a.b_c")
    );
    for part in [
        "../foo",
        "a/..",
        "abc/CON.txt",
        "a/.git",
        "a/aa?x",
        "a/project/tree/main",
        "a/a%2Fb",
        "a/a\\b",
        "a/foo:bar",
        "a/b & echo",
        "a/PRN",
    ] {
        assert!(
            repository(&format!("https://github.com/{part}")).is_err(),
            "{part}"
        )
    }
    for bad in [
        "file:///tmp/test",
        "https://github.com.evil/ab/repo",
        "https://token@github.com/org/name",
    ] {
        assert!(repository(bad).is_err())
    }
}

#[test]
fn refuses_existing_folder() {
    let result = clone_to(
        "https://github.com/test/src",
        &std::env::current_dir().unwrap(),
        |_| {},
    );
    assert!(result.unwrap_err().contains("Destination exists"))
}
#[test]
fn launch_must_match_review() {
    let report = serde_json::json!({"steps":[],"launch":{"name":"dev","body":"vite"}});
    assert!(validate_launch(&report, "dev", "vite").is_ok());
    assert!(validate_launch(&report, "dev", "other").is_err());
    assert!(validate_launch(&report, "build", "vite").is_err());
}
#[test]
#[ignore = "requires GitHub access"]
fn public_clone() {
    let dir = std::env::temp_dir().join(format!("hatch-check-{}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    let dest = clone_to("https://github.com/expressjs/express", &dir, |s| {
        println!("{s}")
    })
    .unwrap();
    assert!(dest.join(".git").is_dir());
    assert!(hatchdesk::scan(&dest).unwrap()["tags"]
        .as_array()
        .unwrap()
        .contains(&serde_json::json!("Node.js")));
    fs::remove_dir_all(dir).unwrap();
}
