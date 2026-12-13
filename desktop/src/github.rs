use serde_json::Value;
use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
};

pub(crate) fn repository(input: &str) -> Result<(&str, &str), String> {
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

fn default_git(root: &std::path::Path) -> Option<std::path::PathBuf> {
    let exe = root.join("Git/cmd/git.exe");
    (root.is_absolute() && exe.is_file()).then_some(exe)
}

fn git_path() -> Option<std::path::PathBuf> {
    std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default())
        .filter(|p| p.is_absolute())
        .map(|p| p.join("git.exe"))
        .find(|p| p.is_file())
        .or_else(|| {
            // A running Hatch process has the old PATH after Windows installs Git.
            let system = std::env::var_os("ProgramFiles").map(std::path::PathBuf::from);
            let user = std::env::var_os("LOCALAPPDATA")
                .map(|p| std::path::PathBuf::from(p).join("Programs"));
            [system, user]
                .into_iter()
                .flatten()
                .find_map(|root| default_git(&root))
        })
}

#[tauri::command]
pub fn git_available() -> bool {
    git_path().is_some()
}

#[cfg(test)]
#[test]
fn finds_new_git_without_restarting() {
    let root = tempfile::tempdir().unwrap();
    let exe = root.path().join("Git/cmd/git.exe");
    assert!(default_git(root.path()).is_none());
    std::fs::create_dir_all(exe.parent().unwrap()).unwrap();
    std::fs::write(&exe, b"fixture").unwrap();
    assert_eq!(default_git(root.path()), Some(exe));
    assert!(default_git(std::path::Path::new(".")).is_none());
}

pub(crate) fn git_command() -> Result<Command, String> {
    let git = git_path().ok_or("Install Git for Windows and restart Hatch.")?;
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
            "-c",
            "core.fsmonitor=false",
            "-c",
            "submodule.recurse=false",
            "-c",
            "core.untrackedCache=false",
            "-c",
            "http.lowSpeedLimit=1",
            "-c",
            "http.lowSpeedTime=30",
        ]);
    for (key, _) in std::env::vars_os() {
        if key
            .to_string_lossy()
            .to_ascii_uppercase()
            .starts_with("GIT_")
            && !cmd.get_envs().any(|(k, _)| k == key)
        {
            cmd.env_remove(key);
        }
    }
    Ok(cmd)
}

pub(crate) fn authorize(cmd: &mut Command, slug: &str, token: &str) {
    use base64::Engine;
    let auth = base64::engine::general_purpose::STANDARD.encode(format!("x-access-token:{token}"));
    cmd.env("GIT_CONFIG_COUNT", "1")
        .env(
            "GIT_CONFIG_KEY_0",
            format!("http.https://github.com/{slug}.git.extraHeader"),
        )
        .env("GIT_CONFIG_VALUE_0", format!("Authorization: Basic {auth}"))
        .args(["-c", "http.followRedirects=false"]);
}

#[test]
fn git_matches_header_only_for_expected_project() {
    for (url, matched) in [
        ("https://github.com/owner/project.git", true),
        ("https://github.com/owner/project.git/info/refs", true),
        ("https://github.com/owner/project-other.git", false),
        ("https://github.com/other/project.git", false),
        ("https://example.org/owner/project.git", false),
    ] {
        let mut cmd = git_command().unwrap();
        authorize(&mut cmd, "owner/project", "test-only");
        let response = cmd
            .args(["config", "--get-urlmatch", "http.extraHeader", url])
            .output()
            .unwrap();
        assert_eq!(response.status.success(), matched, "{url}");
        assert_eq!(response.stdout.is_empty(), !matched);
    }
}

#[test]
fn git_auth_is_scoped_and_never_in_arguments() {
    let mut cmd = Command::new("git");
    authorize(&mut cmd, "owner/project", "fixture");
    let env: std::collections::HashMap<_, _> = cmd
        .get_envs()
        .map(|(k, v)| (k.to_str().unwrap(), v.unwrap().to_str().unwrap()))
        .collect();
    assert_eq!(
        env["GIT_CONFIG_KEY_0"],
        "http.https://github.com/owner/project.git.extraHeader"
    );
    assert!(env["GIT_CONFIG_VALUE_0"].starts_with("Authorization: Basic "));
    assert_eq!(
        cmd.get_args().collect::<Vec<_>>(),
        vec!["-c", "http.followRedirects=false"]
    );
}
pub(crate) fn clone_to(
    url: &str,
    parent: &Path,
    log: impl Fn(String) + Sync,
) -> Result<PathBuf, String> {
    clone_with_auth(url, parent, log, None)
}
pub(crate) fn clone_with_auth(
    url: &str,
    parent: &Path,
    log: impl Fn(String) + Sync,
    token: Option<&str>,
) -> Result<PathBuf, String> {
    let (owner, name) = repository(url)?;
    if !parent.is_absolute() || !parent.is_dir() {
        return Err("Choose an existing parent folder.".into());
    }
    let mut cmd = git_command()?;
    if let Some(token) = token {
        authorize(&mut cmd, &format!("{owner}/{name}"), token);
    }
    let destination = parent.join(name);
    if let Err(e) = fs::create_dir(&destination) {
        if e.kind() == std::io::ErrorKind::AlreadyExists {
            return Err(
                "Destination exists. Choose another parent or open the existing project.".into(),
            );
        }
        return Err(e.to_string());
    }
    cmd.args(["clone", "--progress", "--no-recurse-submodules", "--"])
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

pub fn validate_launch(report: &Value, script: &str, preview: &str) -> Result<(), String> {
    if !report["scripts"].as_array().is_some_and(|scripts| {
        scripts
            .iter()
            .any(|entry| entry["name"] == script && entry["body"] == preview)
    }) || !report["steps"].as_array().is_some_and(Vec::is_empty)
    {
        return Err("Project requirements or script changed. Scan again before starting.".into());
    }
    Ok(())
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
    let report = serde_json::json!({"steps":[],"scripts":[{"name":"dev","body":"vite"}]});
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
