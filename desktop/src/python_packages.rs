use serde_json::{json, Value};
use std::{fs, io::Read, os::windows::fs::MetadataExt, path::Path, process::Command};
use windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT;

const MANUAL:&str="Follow the project's Python setup instructions. Hatch supports simple package names and versions from PyPI in requirements.txt.";
const ENV: &str =
    "Use a local .venv with Python and pip. Hatch won't change a shared or linked environment.";
const OPTIONS: &[&str] = &[
    "install",
    "--only-binary=:all:",
    "--index-url",
    "https://pypi.org/simple",
    "--progress-bar",
    "off",
];
const BASE: &[&str] = &[
    "-I",
    "-m",
    "pip",
    "--isolated",
    "--disable-pip-version-check",
    "--no-input",
    "--require-virtualenv",
];

fn regular(path: &Path, dir: bool) -> bool {
    path.symlink_metadata().is_ok_and(|m| {
        m.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT == 0
            && if dir { m.is_dir() } else { m.is_file() }
    })
}

fn read(path: &Path) -> Option<String> {
    if !regular(path, false) {
        return None;
    }
    let mut data = String::new();
    fs::File::open(path)
        .ok()?
        .take(65537)
        .read_to_string(&mut data)
        .ok()?;
    (data.len() <= 65536).then_some(data)
}

fn requirement(line: &str) -> bool {
    let Some(first) = line.as_bytes().first() else {
        return false;
    };
    if !first.is_ascii_alphanumeric()
        || line.len() > 240
        || [".whl", ".zip", ".tar.gz", ".tar.bz2", ".tgz"]
            .iter()
            .any(|ext| line.to_ascii_lowercase().ends_with(ext))
    {
        return false;
    }
    // Only pass single distribution specifications as arguments, never pip directives or URLs.
    line.bytes()
        .all(|b| b.is_ascii_alphanumeric() || b"._-[]<>=!~,+* ".contains(&b))
}

fn packages(path: &Path) -> Result<Vec<String>, &'static str> {
    let text = read(&path.join("requirements.txt")).ok_or(MANUAL)?;
    let mut list = Vec::new();
    for raw in text.trim_start_matches('\u{feff}').lines() {
        let raw = raw.trim();
        if raw.is_empty() || raw.starts_with('#') {
            continue;
        }
        let spec = raw.split_once(" #").map_or(raw, |(s, _)| s.trim_end());
        if !requirement(spec) || list.len() >= 128 {
            return Err(MANUAL);
        }
        list.push(spec.to_owned());
    }
    if list.iter().map(String::len).sum::<usize>() > 12000 {
        return Err(MANUAL);
    }
    Ok(list)
}

fn environment(root: &Path) -> bool {
    let env = root.join(".venv");
    regular(&env, true)
        && regular(&env.join("Scripts"), true)
        && regular(&env.join("Scripts/python.exe"), false)
        && regular(&env.join("Lib"), true)
        && regular(&env.join("Lib/site-packages"), true)
        && read(&env.join("pyvenv.cfg")).is_some_and(|cfg| {
            let mut settings = cfg
                .lines()
                .filter_map(|l| l.split_once('='))
                .filter(|(k, _)| {
                    k.trim()
                        .eq_ignore_ascii_case("include-system-site-packages")
                });
            settings
                .next()
                .is_some_and(|(_, v)| v.trim().eq_ignore_ascii_case("false"))
                && settings.next().is_none()
        })
}

fn preview(list: &[String]) -> String {
    let python = format!(".venv/Scripts/python.exe {}", BASE.join(" "));
    let specs = list
        .iter()
        .map(|s| format!("\"{s}\""))
        .collect::<Vec<_>>()
        .join(" ");
    format!("{python} {} {specs}\n{python} check", OPTIONS.join(" "))
}

pub fn describe(path: &Path) -> Value {
    if !path.join("requirements.txt").try_exists().unwrap_or(true) {
        return Value::Null;
    }
    match packages(path) {
        Err(message) => json!({"manual":message}),
        Ok(list) if list.is_empty() => Value::Null,
        Ok(list) if environment(path) => json!({"packages":list,"command":preview(&list)}),
        Ok(_) if path.join(".venv").symlink_metadata().is_ok() => {
            json!({"manual":ENV,"blocked":true})
        }
        Ok(list) => json!({"packages":list}),
    }
}

pub fn install(path: &Path, approved: &str, log: impl Fn(String) + Sync) -> Result<(), String> {
    if !path.is_absolute() || !environment(path) {
        return Err(ENV.into());
    }
    let list = packages(path)?;
    if list.is_empty() || preview(&list) != approved {
        return Err("Python requirements changed. Rescan and review them again.".into());
    }
    let work = tempfile::tempdir().map_err(|e| e.to_string())?;
    let command = || {
        let mut cmd = Command::new(path.join(".venv/Scripts/python.exe"));
        cmd.current_dir(work.path())
            .args(BASE)
            .env("PIP_CONFIG_FILE", "NUL")
            .env_remove("PYTHONPATH")
            .env_remove("PYTHONHOME");
        cmd
    };
    let mut pip = command();
    pip.args(OPTIONS).args(list);
    super::install::execute(pip, "Python package installation", &log)?;
    log("Checking installed Python dependencies…".into());
    let mut verify = command();
    verify.arg("check");
    super::install::execute(verify, "Python dependency check", log)
}

#[test]
fn requirements_are_all_or_nothing() {
    let d = tempfile::tempdir().unwrap();
    let file = d.path().join("requirements.txt");
    fs::write(
        &file,
        "\u{feff}# Project\r\ndjango>=4.2,<6 # Stable\nuvicorn[standard]==0.30.0",
    )
    .unwrap();
    assert_eq!(
        packages(d.path()).unwrap(),
        ["django>=4.2,<6", "uvicorn[standard]==0.30.0"]
    );
    for bad in [
        "--extra-index-url https://example.org",
        "-r extra.txt",
        "pkg @ https://host/file",
        "git+https://host/repo",
        ".",
        "../local",
        "files/local.whl",
        "some.whl",
        "lib; python_version<'3.11'",
        "pkg\" & echo",
    ] {
        fs::write(&file, format!("requests\n{bad}")).unwrap();
        assert!(describe(d.path())["manual"].is_string(), "{bad}");
    }
}
