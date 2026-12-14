use crate::github::{git_command, repository};
use serde_json::{json, Value};
use std::{
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
};

const CLEAN:&str="You have local changes or new files. Save your work in Git before updating. Hatch won't stash or discard anything.";
const STALE: &str = "The repository changed. Close this window and check again.";
const UNSUPPORTED: &str =
    "This repository uses an advanced Git configuration. Update it in your Git client.";
const FAILED: &str = "Could not inspect this project. Check its Git history and file permissions.";

fn git(root: &Path, args: &[&str], error: &str) -> Result<String, String> {
    execute_git(git_command()?, root, args, error)
}
fn execute_git(
    mut command: std::process::Command,
    root: &Path,
    args: &[&str],
    error: &str,
) -> Result<String, String> {
    let output = command
        .creation_flags(0x08000000)
        .current_dir(root)
        .args(args)
        .output()
        .map_err(|_| FAILED)?;
    if !output.status.success() {
        return Err(error.into());
    }
    Ok(String::from_utf8_lossy(&output.stdout)
        .trim_end_matches(['\r', '\n'])
        .to_owned())
}
fn inspect(path: &Path) -> Result<Value, String> {
    if !path.is_absolute() || !path.is_dir() {
        return Err("Open the saved project folder again.".into());
    }
    let root = path.ancestors().find(|p| p.join(".git").exists()).ok_or(
        "This folder has no Git history. Import the repository from GitHub to track changes.",
    )?;
    let meta = root.join(".git");
    if !meta.is_dir() || meta.is_symlink() || meta.join("commondir").exists() {
        return Err(UNSUPPORTED.into());
    }
    for name in [
        "MERGE_HEAD",
        "CHERRY_PICK_HEAD",
        "REVERT_HEAD",
        "rebase-merge",
        "rebase-apply",
        "sequencer",
        "BISECT_START",
        "index.lock",
    ] {
        if meta.join(name).exists() {
            return Err("Finish the current Git operation before checking for updates.".into());
        }
    }
    let config = git(
        root,
        &[
            "config",
            "--local",
            "--no-includes",
            "--name-only",
            "--list",
        ],
        FAILED,
    )?;
    for key in config.lines() {
        if !(matches!(
            key,
            "core.repositoryformatversion"
                | "core.filemode"
                | "core.bare"
                | "core.logallrefupdates"
                | "core.symlinks"
                | "core.ignorecase"
                | "core.autocrlf"
                | "core.eol"
                | "core.longpaths"
                | "user.name"
                | "user.email"
                | "remote.origin.url"
                | "remote.origin.fetch"
        ) || (key.starts_with("branch.")
            && ["remote", "merge", "vscode-merge-base", "rebase"]
                .contains(&key.rsplit('.').next().unwrap_or_default())))
        {
            return Err(UNSUPPORTED.into());
        }
    }
    let url = git(
        root,
        &["config", "--local", "--get-all", "remote.origin.url"],
        "This project has no GitHub origin.",
    )?;
    let (owner, name) =
        repository(&url).map_err(|_| "Use a GitHub HTTPS address for this project.")?;
    let branch = git(
        root,
        &["symbolic-ref", "--quiet", "--short", "HEAD"],
        "Switch to a branch in Git before updating.",
    )?;
    let upstream = git(
        root,
        &["rev-parse", "--symbolic-full-name", "@{upstream}"],
        "This branch has no tracked GitHub branch.",
    )?;
    if upstream != format!("refs/remotes/origin/{branch}") {
        return Err("This branch tracks a different name or remote. Use your Git client.".into());
    }
    let head = git(root, &["rev-parse", "--verify", "HEAD"], FAILED)?;
    Ok(
        json!({"root":root,"slug":format!("{owner}/{name}"),"branch":branch,"head":head,"upstream":upstream}),
    )
}
fn local_changes(root: &Path) -> Result<Vec<String>, String> {
    let flags = git(root, &["ls-files", "-v", "-z"], FAILED)?;
    if flags
        .split('\0')
        .any(|s| !s.is_empty() && !s.starts_with("H "))
    {
        return Err("Git has hidden or unresolved files. Review them in your Git client.".into());
    }
    let status = git(
        root,
        &[
            "status",
            "--porcelain=v1",
            "-z",
            "--no-renames",
            "--untracked-files=normal",
            "--ignore-submodules=none",
        ],
        FAILED,
    )?;
    Ok(status
        .split_terminator('\0')
        .take(16)
        .map(|line| line.chars().skip(3).take(512).collect())
        .collect())
}
fn review(root: &Path, upstream: &str) -> Result<Value, String> {
    let local = local_changes(root)?;
    let target = git(root, &["rev-parse", "--verify", upstream], FAILED)?;
    let counts = git(
        root,
        &[
            "rev-list",
            "--left-right",
            "--count",
            &format!("HEAD...{target}"),
        ],
        FAILED,
    )?;
    let (ahead, behind) = counts.split_once('\t').ok_or(FAILED)?;
    let status = match (ahead, behind) {
        ("0", "0") => "current",
        ("0", _) => "available",
        (_, "0") => "ahead",
        _ => "diverged",
    };
    let mut result = json!({"target":target,"status":status,"count":behind,"local":local});
    if status == "available" {
        let range = format!("HEAD..{target}");
        let commits = git(
            root,
            &[
                "log",
                "--no-show-signature",
                "-10",
                "--format=%h %s",
                &range,
            ],
            FAILED,
        )?;
        let files = git(
            root,
            &[
                "diff",
                "--no-ext-diff",
                "--no-textconv",
                "--stat=75,45,15",
                &range,
            ],
            FAILED,
        )?;
        result["commits"] = json!(commits.chars().take(2500).collect::<String>());
        result["files"] = json!(files);
    }
    Ok(result)
}
fn apply(root: &Path, upstream: &str, expected: &Value) -> Result<(), String> {
    let fresh = review(root, upstream)?;
    if !fresh["local"].as_array().unwrap().is_empty() {
        return Err(CLEAN.into());
    }
    if fresh["status"] != "available" || &fresh != expected {
        return Err(STALE.into());
    }
    let target = fresh["target"].as_str().ok_or(STALE)?;
    let stopped="Git stopped the update. Check for local files in the way or a locked file. Review the project in Git before retrying.";
    git(
        root,
        &[
            "merge",
            "--ff-only",
            "--no-overwrite-ignore",
            "--no-autostash",
            "--no-edit",
            target,
        ],
        stopped,
    )?;
    if git(root, &["rev-parse", "HEAD"], FAILED)? != target {
        return Err(STALE.into());
    }
    Ok(())
}
fn update(
    account: &crate::account::Account,
    path: PathBuf,
    previous: Option<Value>,
    approval: Option<Value>,
) -> Result<Value, String> {
    let info = inspect(&path)?;
    let Some(previous) = previous else {
        return Ok(info);
    };
    if info != previous {
        return Err(STALE.into());
    }
    let root = Path::new(info["root"].as_str().ok_or(FAILED)?);
    let upstream = info["upstream"].as_str().ok_or(FAILED)?;
    if let Some(plan) = approval {
        apply(root, upstream, &plan)?;
        return Ok(json!({"status":"updated"}));
    }
    let url = format!(
        "https://github.com/{}.git",
        info["slug"].as_str().ok_or(FAILED)?
    );
    let spec = format!(
        "+refs/heads/{}:{upstream}",
        info["branch"].as_str().ok_or(FAILED)?
    );
    let slug = info["slug"].as_str().ok_or(FAILED)?;
    let mut command = git_command()?;
    let message = if let Some(token) = tauri::async_runtime::block_on(account.private_access(slug))?
    {
        crate::github::authorize(&mut command, slug, &token);
        "Couldn’t check this private project. Check your connection and GitHub access, then sign in again."
    } else {
        "Couldn’t check this branch. For a private project, sign in and find it in Your repositories before checking again."
    };
    execute_git(
        command,
        root,
        &[
            "fetch",
            "--no-tags",
            "--no-recurse-submodules",
            "--no-write-fetch-head",
            "--no-auto-maintenance",
            "--",
            &url,
            &spec,
        ],
        message,
    )?;
    if inspect(&path)? != info {
        return Err(STALE.into());
    }
    review(root, upstream)
}
#[tauri::command]
pub async fn project_update(
    app: tauri::AppHandle,
    path: PathBuf,
    previous: Option<Value>,
    approval: Option<Value>,
) -> Result<Value, String> {
    use tauri::Manager;
    tauri::async_runtime::spawn_blocking(move || {
        update(
            &app.state::<crate::account::Account>(),
            path,
            previous,
            approval,
        )
    })
    .await
    .map_err(|_| FAILED)?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    const UP: &str = "refs/remotes/origin/main";
    fn run(p: &Path, args: &[&str]) -> String {
        git(p, args, "test Git failed").unwrap_or_else(|_| panic!("{args:?}"))
    }
    fn fixture() -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        let p = d.path();
        run(p, &["init", "-b", "main"]);
        run(p, &["config", "user.name", "Fixture"]);
        run(p, &["config", "user.email", "test@example.invalid"]);
        run(
            p,
            &[
                "remote",
                "add",
                "origin",
                "https://github.com/owner/example.git",
            ],
        );
        fs::write(p.join("file"), "old").unwrap();
        fs::write(p.join(".gitignore"), "local.txt").unwrap();
        run(p, &["add", "."]);
        run(p, &["commit", "-m", "initial"]);
        run(p, &["checkout", "-b", "incoming"]);
        fs::write(p.join("file"), "new").unwrap();
        fs::write(p.join("local.txt"), "incoming").unwrap();
        run(p, &["add", "-f", "local.txt"]);
        run(p, &["commit", "-am", "new version"]);
        run(p, &["update-ref", UP, "HEAD"]);
        run(p, &["checkout", "main"]);
        run(p, &["branch", "--set-upstream-to=origin/main"]);
        d
    }
    #[test]
    fn exact_approval_and_nested_path() {
        let d = fixture();
        let p = d.path();
        fs::create_dir(p.join("nested")).unwrap();
        let info = inspect(&p.join("nested")).unwrap();
        assert_eq!(info["slug"], "owner/example");
        let plan = review(p, UP).unwrap();
        assert_eq!(plan["status"], "available");
        let mut stale = plan.clone();
        stale["target"] = json!("not-the-approved-commit");
        assert!(apply(p, UP, &stale).is_err());
        let updated = update(&Default::default(), p.to_path_buf(), Some(info), Some(plan)).unwrap();
        assert_eq!(updated["status"], "updated");
        assert_eq!(fs::read_to_string(p.join("file")).unwrap(), "new");
        assert_eq!(review(p, UP).unwrap()["status"], "current");
    }
    #[test]
    fn protects_new_ignored_and_modified_files() {
        let d = fixture();
        let p = d.path();
        let plan = review(p, UP).unwrap();
        fs::write(p.join("local.txt"), "keep").unwrap();
        assert!(apply(p, UP, &plan).is_err());
        assert_eq!(fs::read_to_string(p.join("local.txt")).unwrap(), "keep");
        fs::write(p.join("notes"), "notes").unwrap();
        assert!(!local_changes(p).unwrap().is_empty());
        fs::remove_file(p.join("notes")).unwrap();
        fs::write(p.join("file"), "mine").unwrap();
        assert!(apply(p, UP, &plan).is_err());
        run(p, &["add", "file"]);
        assert!(!local_changes(p).unwrap().is_empty());
        assert_eq!(fs::read_to_string(p.join("file")).unwrap(), "mine");
    }
    #[test]
    fn preview_with_local_work_never_authorizes_an_update() {
        let d = fixture();
        let p = d.path();
        fs::write(p.join("file"), "my edits").unwrap();
        run(p, &["add", "file"]);
        fs::write(p.join("my notes.txt"), "notes").unwrap();
        let preview = review(p, UP).unwrap();
        assert_eq!(preview["status"], "available");
        assert_eq!(preview["local"], json!(["file", "my notes.txt"]));
        assert_eq!(apply(p, UP, &preview).unwrap_err(), CLEAN);
        assert_eq!(fs::read_to_string(p.join("file")).unwrap(), "my edits");
        assert_eq!(fs::read_to_string(p.join("my notes.txt")).unwrap(), "notes");
    }
    #[test]
    fn never_merges_diverged_or_local_history() {
        let d = fixture();
        let p = d.path();
        run(p, &["commit", "--allow-empty", "-m", "local"]);
        let plan = review(p, UP).unwrap();
        assert_eq!(plan["status"], "diverged");
        assert!(apply(p, UP, &plan).is_err());
        run(p, &["update-ref", UP, "HEAD~1"]);
        assert_eq!(review(p, UP).unwrap()["status"], "ahead");
    }
    #[test]
    fn rejects_changed_branch_and_advanced_merge_options() {
        let d = fixture();
        let p = d.path();
        let info = inspect(p).unwrap();
        let plan = review(p, UP).unwrap();
        run(p, &["commit", "--allow-empty", "-m", "local change"]);
        assert_eq!(
            update(&Default::default(), p.to_path_buf(), Some(info), Some(plan)).unwrap_err(),
            STALE
        );
        run(p, &["config", "branch.main.mergeOptions", "--squash"]);
        assert_eq!(inspect(p).unwrap_err(), UNSUPPORTED);
    }
    #[test]
    #[ignore = "requires GitHub access"]
    fn public_check() {
        let d = tempfile::tempdir().unwrap();
        let path =
            crate::github::clone_to("https://github.com/expressjs/express", d.path(), |_| {})
                .unwrap();
        let info = inspect(&path).unwrap();
        let result = update(&Default::default(), path, Some(info), None).unwrap();
        assert!(matches!(
            result["status"].as_str(),
            Some("current" | "available")
        ));
    }
}
