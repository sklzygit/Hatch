use serde_json::{json, Value};
use std::{collections::BTreeSet, fs, path::Path, process::Command};

fn version(tool: &str) -> Option<String> {
    #[cfg(windows)]
    let mut cmd = {
        use std::os::windows::process::CommandExt;
        let mut c = if matches!(tool, "npm" | "pnpm" | "yarn") {
            let mut c = Command::new("cmd.exe");
            c.args(["/d", "/c", tool]);
            c
        } else {
            Command::new(tool)
        };
        c.creation_flags(0x08000000);
        c
    };
    #[cfg(not(windows))]
    let mut cmd = Command::new(tool);
    let out = cmd
        .current_dir(std::env::temp_dir())
        .arg(if tool == "go" { "version" } else { "--version" })
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    String::from_utf8_lossy(&out.stdout)
        .split_whitespace()
        .find(|s| {
            s.trim_start_matches("go")
                .trim_start_matches('v')
                .starts_with(|c: char| c.is_ascii_digit())
        })
        .map(|s| {
            s.trim_start_matches("go")
                .trim_start_matches('v')
                .to_string()
        })
}
fn keys(input: &str) -> BTreeSet<&str> {
    input
        .lines()
        .filter_map(|l| {
            l.trim()
                .trim_start_matches("export ")
                .split_once('=')
                .map(|(k, _)| k.trim())
        })
        .filter(|k| !k.is_empty() && k.chars().all(|c| c.is_ascii_alphanumeric() || c == '_'))
        .collect()
}

fn compatible(name: &str, installed: &str, required: &str) -> Option<bool> {
    match name {
        "Node.js" => Some(
            node_semver::Range::parse(required)
                .ok()?
                .satisfies(&node_semver::Version::parse(installed).ok()?),
        ),
        "Python" => Some(
            required
                .parse::<pep440_rs::VersionSpecifiers>()
                .ok()?
                .contains(&installed.parse().ok()?),
        ),
        _ => {
            let numeric = |s: &str| {
                let mut v = s
                    .split('.')
                    .map(str::parse::<u64>)
                    .collect::<Result<Vec<_>, _>>()
                    .ok()?;
                if !(2..=3).contains(&v.len()) {
                    return None;
                }
                v.resize(3, 0);
                Some(v)
            };
            Some(numeric(installed)? >= numeric(required)?)
        }
    }
}
fn manifest(input: &str, file: &str, section: &str, key: &str) -> Result<Option<String>, String> {
    let doc: toml::Table = toml::from_str(input).map_err(|_| format!("Cannot parse {file}"))?;
    Ok(doc
        .get(section)
        .and_then(|v| v.get(key))
        .and_then(|v| v.as_str())
        .map(String::from))
}
fn assess(name: &str, v: String, requirement: Option<&str>) -> (String, bool, String) {
    let req = requirement.unwrap_or("");
    let target = if req.is_empty() {
        String::new()
    } else if matches!(name, "Go" | "rustc") {
        format!(" >= {req}")
    } else {
        format!(" {req}")
    };
    let result = if v.is_empty() {
        Some(false)
    } else if req.is_empty() {
        Some(true)
    } else {
        compatible(name, &v, req)
    };
    let fix = if result.is_none() {
        format!("Review the {name} requirement manually:{target}")
    } else {
        format!("Install or select {name}{target} on PATH, then restart Hatch")
    };
    (
        format!(
            "{}{}",
            if v.is_empty() { "Missing" } else { &v },
            if target.is_empty() {
                String::new()
            } else {
                format!(" / needs{target}")
            }
        ),
        result == Some(true),
        fix,
    )
}
// Runtime choices are fixed here. Project metadata never supplies an executable or arguments.
pub fn runtime_id(name: &str, detail: &str) -> Option<&'static str> {
    if detail != "Missing" {
        return None;
    }
    match name {
        "Node.js" => Some("OpenJS.NodeJS.LTS"),
        "Python" => Some("Python.Python.3.13"),
        "Go" => Some("GoLang.Go"),
        "rustc" => Some("Rustlang.Rustup"),
        _ => None,
    }
}
pub fn winget_args(id: &str) -> [&str; 8] {
    [
        "install",
        "--id",
        id,
        "--exact",
        "--source",
        "winget",
        "--disable-interactivity",
        "--no-upgrade",
    ]
}
pub fn scan(path: &Path) -> Result<Value, String> {
    if !path.is_dir() {
        return Err("Choose an existing folder.".into());
    }
    let has = |n: &str| path.join(n).is_file();
    let read = |n: &str| fs::read_to_string(path.join(n)).map_err(|e| format!("{n}: {e}"));
    let mut tags = vec![];
    let mut launch = Value::Null;
    let mut checks = vec![];
    let mut steps = vec![];
    let mut check = |name: &str, detail: String, ok: bool, fix: &str, command: &str| {
        checks.push(json!({"name":name,"detail":detail,"ok":ok}));
        if !ok {
            if let Some(id) = runtime_id(name, &detail) {
                let args = winget_args(id).join(" ");
                steps.push(json!({"title":fix,"command":format!("winget {args}"),"runtime":name,"packageId":id}))
            } else {
                steps.push(json!({"title":fix,"command":command}))
            }
        }
    };
    let tool = |t: &str| version(t).unwrap_or_default();
    let node = has("package.json");
    let tauri = has("src-tauri/tauri.conf.json")
        || has("tauri.conf.json")
        || has("desktop/tauri.conf.json");
    let rust = has("Cargo.toml") || tauri || has("src-tauri/Cargo.toml");
    let python = has("pyproject.toml") || has("requirements.txt");
    let go = has("go.mod");
    if !node && !rust && !python && !go {
        return Err("Open the folder containing package.json, Cargo.toml, pyproject.toml, requirements.txt or go.mod.".into());
    }
    if python {
        tags.push("Python");
        let req = if has("pyproject.toml") {
            manifest(
                &read("pyproject.toml")?,
                "pyproject.toml",
                "project",
                "requires-python",
            )?
        } else {
            None
        };
        let (detail, ok, fix) = assess("Python", tool("python"), req.as_deref());
        check("Python", detail, ok, &fix, "");
    }
    if go {
        tags.push("Go");
        let input = read("go.mod")?;
        let req = input.lines().find_map(|l| {
            let mut words = l.split_whitespace();
            if words.next() == Some("go") {
                words.next()
            } else {
                None
            }
        });
        let (detail, ok, fix) = assess("Go", tool("go"), req);
        check("Go", detail, ok, &fix, "");
    }
    if node {
        let pkg: Value = serde_json::from_str(read("package.json")?.trim_start_matches('\u{feff}'))
            .map_err(|e| format!("package.json: {e}"))?;
        tags.push("Node.js");
        for (key, label) in [("react", "React"), ("vite", "Vite"), ("next", "Next.js")] {
            if !pkg["dependencies"][key].is_null() || !pkg["devDependencies"][key].is_null() {
                tags.push(label)
            }
        }
        let (detail, ok, fix) = assess("Node.js", tool("node"), pkg["engines"]["node"].as_str());
        check("Node.js", detail, ok, &fix, "");
        let pm = match pkg["packageManager"]
            .as_str()
            .and_then(|s| s.split('@').next())
        {
            Some("npm") => "npm",
            Some("pnpm") => "pnpm",
            Some("yarn") => "yarn",
            Some("bun") => "bun",
            _ if has("pnpm-lock.yaml") => "pnpm",
            _ if has("yarn.lock") => "yarn",
            _ if has("bun.lock") || has("bun.lockb") => "bun",
            _ => "npm",
        };
        if pm == "npm" {
            for key in ["dev", "start"] {
                if let Some(body) = pkg["scripts"][key]
                    .as_str()
                    .filter(|s| !s.trim().is_empty())
                {
                    launch = json!({"name":key,"body":body});
                    break;
                }
            }
        }
        let v = tool(pm);
        check(
            pm,
            v.clone(),
            !v.is_empty(),
            &format!("Install {pm} and check your PATH"),
            "",
        );
        check(
            "Project packages",
            "node_modules".into(),
            path.join("node_modules").is_dir(),
            "Install dependencies after reviewing project scripts",
            &format!("{pm} install"),
        );
    }
    if rust {
        tags.push("Rust");
        let file = if has("Cargo.toml") {
            "Cargo.toml"
        } else {
            "src-tauri/Cargo.toml"
        };
        let req = if has(file) {
            manifest(&read(file)?, file, "package", "rust-version")?
        } else {
            None
        };
        let (detail, ok, fix) = assess("rustc", tool("rustc"), req.as_deref());
        check("rustc", detail, ok, &fix, "");
        {
            let t = "cargo";
            let v = tool(t);
            check(
                t,
                v.clone(),
                !v.is_empty(),
                &format!("Set up {t} with rustup"),
                "",
            )
        }
    }
    if tauri {
        tags.push("Tauri")
    }
    if has(".env.example") {
        let example = read(".env.example")?;
        let local = if has(".env") {
            read(".env")?
        } else {
            String::new()
        };
        let missing = keys(&example)
            .difference(&keys(&local))
            .copied()
            .collect::<Vec<_>>()
            .join(", ");
        check(
            "Environment",
            ".env".into(),
            missing.is_empty(),
            &format!("Add these keys to .env: {missing}"),
            "",
        );
    }
    Ok(
        json!({"launch":launch,"path":path,"name":std::path::absolute(path).unwrap_or_else(|_|path.to_owned()).file_name().unwrap_or_default().to_string_lossy(),"tags":tags,"checks":checks,"steps":steps}),
    )
}
#[test]
fn env_names() {
    assert_eq!(
        keys("# TOKEN=bad\nexport A=secret\nA=b\nB =")
            .into_iter()
            .collect::<Vec<_>>(),
        ["A", "B"]
    )
}
#[test]
fn unsupported() {
    assert!(scan(Path::new("src")).is_err())
}

#[test]
fn rust_report_hides_values_and_lists_missing_keys() {
    let folder = std::env::temp_dir().join(format!("hatchdesk-test-{}", std::process::id()));
    fs::create_dir(&folder).unwrap();
    fs::write(folder.join("Cargo.toml"), "[workspace]").unwrap();
    fs::write(folder.join(".env.example"), "TOKEN=\nHOST=").unwrap();
    fs::write(folder.join(".env"), "TOKEN=hidden-value").unwrap();
    let report = scan(&folder).unwrap();
    for name in ["Cargo.toml", ".env.example", ".env"] {
        fs::remove_file(folder.join(name)).unwrap();
    }
    fs::remove_dir(folder).unwrap();
    assert_eq!(report["tags"], json!(["Rust"]));
    assert!(report["steps"].to_string().contains("HOST"));
    assert!(!report.to_string().contains("hidden-value"));
}

#[test]
fn ranges() {
    for (name, v, req, ok) in [
        ("Node.js", "22.4.0", "^20 || >=22", true),
        ("Node.js", "21.0.0", "^20 || >=22", false),
        ("Python", "3.12.1", ">=3.10,!=3.12.*", false),
        ("Python", "3.11.1", ">=3.10,!=3.12.*", true),
        ("Go", "1.9.2", "1.22", false),
        ("rustc", "1.80.0", "1.80", true),
    ] {
        assert_eq!(compatible(name, v, req), Some(ok));
    }
    assert!(!assess("Python", "3.11.0".into(), Some("invalid")).1);
    assert!(!assess("Go", String::new(), None).1);
}

#[test]
fn mixed_project() {
    let dir = std::env::temp_dir().join(format!("hatchdesk-mixed-{}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    for (name, content) in [
        ("go.mod", "module example.org/test\ngo 99.0 // minimum"),
        ("pyproject.toml", "[project]\nrequires-python = '>=99'"),
        ("package.json", r#"{"engines":{"node":">=99"}}"#),
    ] {
        fs::write(dir.join(name), content).unwrap();
    }
    let r = scan(&dir).unwrap();
    for file in ["go.mod", "pyproject.toml", "package.json"] {
        fs::remove_file(dir.join(file)).unwrap()
    }
    fs::remove_dir(dir).unwrap();
    for name in ["Python", "Go", "Node.js"] {
        assert!(r["checks"]
            .as_array()
            .unwrap()
            .iter()
            .any(|c| c["name"] == name
                && c["ok"] == false
                && c["detail"].as_str().unwrap().contains("99")));
    }
}

#[test]
fn runtime_candidates_are_fixed_and_never_replace_installed_tools() {
    for name in ["Node.js", "Python", "Go", "rustc"] {
        let id = runtime_id(name, "Missing").unwrap();
        assert_eq!(winget_args(id)[2], id);
        assert!(runtime_id(name, "1.0 / needs >= 2.0").is_none());
        assert!(runtime_id(name, "Missing / needs >= 2.0").is_none());
    }
    assert!(runtime_id("npm", "Missing").is_none());
    assert!(runtime_id("custom", "Missing").is_none());
}
