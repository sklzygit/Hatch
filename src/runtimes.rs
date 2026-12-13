use serde_json::{json, Value};
use std::{
    collections::HashMap,
    env,
    path::{Path, PathBuf},
    sync::{LazyLock, Mutex},
};
type Choices = HashMap<(PathBuf, String), PathBuf>;
static PICKS: LazyLock<Mutex<Choices>> = LazyLock::new(Default::default);

fn key(root: &Path, tool: &str) -> (PathBuf, String) {
    (
        root.canonicalize().unwrap_or_else(|_| root.to_owned()),
        tool.to_owned(),
    )
}
pub fn selected(root: &Path, tool: &str) -> Option<PathBuf> {
    let tool = match tool {
        "cargo" => "rustc",
        "npm" => "node",
        t => t,
    };
    PICKS.lock().unwrap().get(&key(root, tool)).cloned()
}
pub fn search(root: &Path) -> std::ffi::OsString {
    let original = env::var_os("PATH").unwrap_or_default();
    env::join_paths(
        ["node", "python", "rustc", "go"]
            .into_iter()
            .filter_map(|tool| selected(root, tool))
            .chain(env::split_paths(&original)),
    )
    .unwrap_or(original)
}
fn candidates(tool: &str) -> Vec<(String, PathBuf)> {
    let exe = format!("{tool}.exe");
    let mut found = vec![];
    let mut add = |source: &str, dir: PathBuf| {
        if dir.is_absolute() && dir.join(&exe).is_file() && !found.iter().any(|(_, d)| *d == dir) {
            found.push((source.to_owned(), dir))
        }
    };
    for dir in env::split_paths(&env::var_os("PATH").unwrap_or_default()) {
        add("PATH", dir)
    }
    let Some(home) = env::var_os("USERPROFILE").map(PathBuf::from) else {
        return found;
    };
    for (target, manager, var, fallback, suffix) in [
        ("node", "nvm", "NVM_HOME", "AppData/Roaming/nvm", ""),
        (
            "node",
            "fnm",
            "FNM_DIR",
            "AppData/Roaming/fnm",
            "installation",
        ),
        ("node", "Volta", "VOLTA_HOME", "AppData/Local/Volta", ""),
        ("python", "pyenv", "PYENV_ROOT", ".pyenv/pyenv-win", ""),
        ("python", "Python", "LOCALAPPDATA", "AppData/Local", ""),
        (
            "python",
            "uv",
            "UV_PYTHON_INSTALL_DIR",
            "AppData/Roaming/uv/python",
            "",
        ),
        ("rustc", "rustup", "RUSTUP_HOME", ".rustup", "bin"),
        ("go", "Go SDK", "USERPROFILE", "", "bin"),
    ] {
        if tool != target {
            continue;
        }
        let base = env::var_os(var)
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(fallback));
        let folder = base.join(match manager {
            "fnm" => "node-versions",
            "Volta" => "tools/image/node",
            "Python" => "Programs/Python",
            "rustup" => "toolchains",
            "pyenv" => "versions",
            "Go SDK" => "sdk",
            _ => "",
        });
        for entry in std::fs::read_dir(folder)
            .into_iter()
            .flatten()
            .flatten()
            .take(128)
        {
            add(manager, entry.path().join(suffix));
        }
    }
    found
}
pub fn choose(root: &Path, tool: &str, dir: Option<PathBuf>) -> Result<(), String> {
    if !root.is_absolute() || !root.is_dir() || !matches!(tool, "node" | "python" | "rustc" | "go")
    {
        return Err("Choose an existing project and supported runtime.".into());
    }
    let key = key(root, tool);
    if let Some(dir) = dir {
        if !candidates(tool).iter().any(|(_, d)| *d == dir) {
            return Err("Runtime no longer available. Rescan first.".into());
        }
        PICKS.lock().unwrap().insert(key, dir);
    } else {
        PICKS.lock().unwrap().remove(&key);
    }
    Ok(())
}
pub fn options(root: &Path, checks: &[Value]) -> Vec<Value> {
    [
        ("Node.js", "node"),
        ("Python", "python"),
        ("rustc", "rustc"),
        ("Go", "go"),
    ]
    .into_iter()
    .filter(|(label, _)| checks.iter().any(|c| c["name"] == *label))
    .map(|(label, tool)| {
        let choices: Vec<_> = candidates(tool)
            .into_iter()
            .map(|(source, path)| json!({"source":source,"path":path}))
            .collect();
        json!({"label":label,"tool":tool,"choices":choices,"selected":selected(root,tool)})
    })
    .collect()
}
#[test]
fn isolated_choice() {
    let root = std::env::temp_dir();
    let other = std::env::current_dir().unwrap();
    let old = env::var_os("PATH");
    let path = candidates("node")[0].1.clone();
    choose(&root, "node", Some(path.clone())).unwrap();
    assert_eq!(selected(&root, "node"), Some(path));
    assert_eq!(selected(&other, "node"), None);
    assert!(choose(&root, "node", Some(other)).is_err());
    choose(&root, "node", None).unwrap();
    assert_eq!(env::var_os("PATH"), old);
}
