mod config;
pub mod desktop_app;
mod pins;
mod platforms;
pub mod python_app;
pub mod runtimes;
pub use platforms::{preview_tools, project_kind};
use serde_json::{json, Value};
use std::{collections::BTreeSet, fs, path::Path, process::Command};

fn version(root: &Path, tool: &str) -> Option<String> {
    #[cfg(windows)]
    let mut cmd = {
        use std::os::windows::process::CommandExt;
        let mut c = if matches!(tool, "npm" | "pnpm" | "yarn") {
            let mut c = Command::new("cmd.exe");
            c.args(["/d", "/c", tool]);
            c
        } else {
            Command::new(
                runtimes::selected(root, tool)
                    .map(|d| d.join(format!("{tool}.exe")))
                    .unwrap_or_else(|| tool.into()),
            )
        };
        c.creation_flags(0x08000000);
        c
    };
    #[cfg(not(windows))]
    let mut cmd = Command::new(tool);
    let out = cmd
        .env("PATH", runtimes::search(root))
        .env("COREPACK_ENABLE_NETWORK", "0")
        .env("COREPACK_ENABLE_AUTO_PIN", "0")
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
        .trim_start_matches('\u{feff}')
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

pub fn missing_settings(example: &str, local: &str) -> Vec<String> {
    keys(example)
        .difference(&keys(local))
        .map(|s| s.to_string())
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
fn manager(path: &Path, pkg: &Value) -> Result<(&'static str, bool), &'static str> {
    let mut selected = match pkg.get("packageManager") {
        None => None,
        Some(v) => Some(
            match v.as_str().unwrap_or("").split('@').next().unwrap_or("") {
                "npm" => "npm",
                "pnpm" => "pnpm",
                "yarn" => "yarn",
                "bun" => "bun",
                _ => {
                    return Err("Unrecognized package manager. Check the README before installing.")
                }
            },
        ),
    };
    let mut locked = false;
    for (name, file) in [
        ("npm", "package-lock.json"),
        ("npm", "npm-shrinkwrap.json"),
        ("pnpm", "pnpm-lock.yaml"),
        ("yarn", "yarn.lock"),
        ("bun", "bun.lock"),
        ("bun", "bun.lockb"),
    ] {
        if path.join(file).is_file() {
            if selected.is_some_and(|pm| pm != name) {
                return Err("Package manager settings disagree with the lockfiles. Check the README before installing.");
            }
            selected = Some(name);
            locked = true;
        }
    }
    Ok((selected.unwrap_or("npm"), locked))
}

pub fn corepack(root: &Path) -> Option<std::path::PathBuf> {
    std::env::split_paths(&runtimes::search(root))
        .filter(|dir| dir.is_absolute())
        .map(|dir| {
            if dir.ends_with(".bin") {
                dir.join("../corepack/dist/corepack.js")
            } else {
                dir.join("node_modules/corepack/dist/corepack.js")
            }
        })
        .find(|p| p.is_file())
}
fn exact_pin(pin: &str) -> bool {
    pin.len() < 30
        && pin.split('.').count() == 3
        && pin
            .split('.')
            .all(|part| part.parse::<u32>().is_ok_and(|n| n.to_string() == part))
}
fn install_preview(pm: &str, locked: bool) -> String {
    let mut command = match pm {
        "npm" => format!(
            "npm {} --ignore-scripts --no-audit --no-fund --progress=false",
            if locked { "ci" } else { "install" }
        ),
        "pnpm" => "pnpm install --ignore-scripts --ignore-pnpmfile".into(),
        "yarn" => "yarn install --ignore-scripts --non-interactive".into(),
        "bun" => "bun install --ignore-scripts".into(),
        _ => unreachable!(),
    };
    if locked && pm != "npm" {
        command.push_str(" --frozen-lockfile");
    }
    command
}

pub fn scan(path: &Path) -> Result<Value, String> {
    if !path.is_dir() {
        return Err("Choose an existing folder.".into());
    }
    let has = |n: &str| path.join(n).is_file();
    let read = |n: &str| fs::read_to_string(path.join(n)).map_err(|e| format!("{n}: {e}"));
    let mut tags = vec![];
    let mut scripts = vec![];
    let mut product = None;
    let mut package_install = None;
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
    let tool = |t: &str| version(path, t).unwrap_or_default();
    let node = has("package.json");
    let tauri = has("src-tauri/tauri.conf.json")
        || has("tauri.conf.json")
        || has("desktop/tauri.conf.json");
    let rust = has("Cargo.toml") || tauri || has("src-tauri/Cargo.toml");
    let python =
        has("pyproject.toml") || has("requirements.txt") || python_app::FILES.into_iter().any(has);
    let go = has("go.mod");
    let extra = platforms::extra_tools(path);
    let primary = node || rust || python || go;
    if !primary && extra.is_empty() {
        return Err("Open a folder with a supported project file. Check the README for the project location.".into());
    }
    let mut suggestions = vec![];
    for (kind, name, found) in extra {
        if !tags.contains(&kind) {
            tags.push(kind)
        }
        let detail = if found {
            "Tool or wrapper found"
        } else {
            "Tool not found"
        };
        if primary {
            suggestions.push(json!({"name":name,"detail":detail,"ok":found}));
        } else {
            check(
                name,
                detail.into(),
                found,
                &format!("Check the README for {name} setup instructions"),
                "",
            );
        }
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
        let (detail, ok, fix) =
            pins::assess_project(path, "Python", tool("python"), req.as_deref());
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
        let (detail, ok, fix) = pins::assess_project(
            path,
            "Node.js",
            tool("node"),
            pkg["engines"]["node"].as_str(),
        );
        check("Node.js", detail, ok, &fix, "");
        match manager(path, &pkg) {
            Err(reason) => check("Package manager", reason.into(), false, reason, ""),
            Ok((pm, locked)) => {
                if pm == "npm" {
                    if let Some(app) = desktop_app::detect(path, &pkg) {
                        if app["framework"] == "Electron" {
                            tags.push("Electron");
                        }
                        product = app["product"].as_str().map(str::to_owned);
                        scripts.push(app);
                    }
                    for key in ["dev", "start", "serve", "preview", "watch"] {
                        if scripts.iter().any(|s| {
                            s["name"]
                                .as_str()
                                .and_then(desktop_app::desktop_args)
                                .is_some_and(|args| args[0] == key)
                        }) {
                            continue;
                        }
                        if let Some(body) = pkg["scripts"][key]
                            .as_str()
                            .filter(|s| !s.trim().is_empty())
                        {
                            scripts.push(json!({"name":key,"body":body}));
                        }
                    }
                }
                let spec = pkg["packageManager"].as_str().unwrap_or_default();
                let version_pin = spec
                    .split_once('@')
                    .map(|(_, v)| v.split('+').next().unwrap_or(""))
                    .unwrap_or("");
                let modern = pm == "yarn"
                    && version_pin
                        .split('.')
                        .next()
                        .and_then(|major| major.parse::<u32>().ok())
                        .is_some_and(|n| n >= 2);
                let v = if modern { String::new() } else { tool(pm) };
                let use_core = matches!(pm, "yarn" | "pnpm")
                    && exact_pin(version_pin)
                    && (modern || v != version_pin)
                    && corepack(path).is_some();
                let pnp = pm == "yarn" && (has(".pnp.cjs") || has(".pnp.js"));
                if pnp {
                    tags.push("Plug'n'Play");
                }

                let classic = pm != "yarn"
                    || (!has(".yarnrc.yml")
                        && !has(".pnp.cjs")
                        && !fs::read_to_string(path.join("yarn.lock"))
                            .is_ok_and(|s| s.contains("__metadata:"))
                        && (v.is_empty() || v.starts_with("1.")));
                let pin = pkg["packageManager"]
                    .as_str()
                    .and_then(|p| p.split_once('@'))
                    .map(|(_, v)| v.split('+').next().unwrap_or(""));
                let matches = pin.is_none_or(|p| p == v);
                let ok = use_core || (!modern && classic && matches && !v.is_empty());
                let detail = if use_core {
                    format!("Corepack / {pm}@{version_pin}")
                } else if modern || !classic {
                    "Use Corepack and pin an exact Yarn version in package.json".into()
                } else if !matches {
                    format!("Needs {pm} {}", pin.unwrap())
                } else {
                    v
                };
                check(
                    pm,
                    detail,
                    ok,
                    &format!("Check {pm} and its version in the README"),
                    "",
                );
                let standalone = pm == "npm"
                    && pkg.get("workspaces").is_none()
                    && [
                        "dependencies",
                        "devDependencies",
                        "optionalDependencies",
                        "peerDependencies",
                    ]
                    .iter()
                    .all(|key| {
                        pkg.get(key).is_none_or(|value| {
                            value.as_object().is_some_and(serde_json::Map::is_empty)
                        })
                    });
                let installed = standalone || pnp || path.join("node_modules").is_dir();
                if ok && !installed {
                    package_install = Some(if use_core {
                        let flags = if modern {
                            format!(
                                "install --mode=skip-build{}",
                                if locked { " --immutable" } else { "" }
                            )
                        } else {
                            install_preview(pm, locked)[pm.len() + 1..].to_string()
                        };
                        format!("corepack {pm}@{version_pin} {flags}")
                    } else {
                        install_preview(pm, locked)
                    });
                }
                check(
                    "Project packages",
                    if standalone {
                        "No packages declared".into()
                    } else if pnp {
                        "Plug'n'Play".into()
                    } else {
                        "node_modules".into()
                    },
                    installed,
                    "Install dependencies after reviewing project scripts",
                    package_install.as_deref().unwrap_or(""),
                );
            }
        }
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
        let (detail, ok, fix) = pins::assess_project(path, "rustc", tool("rustc"), req.as_deref());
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
    if python {
        let interpreter = if has(".venv/Scripts/python.exe") {
            ".venv/Scripts/python.exe"
        } else {
            "python"
        };
        let mut targets = Vec::new();
        for file in python_app::FILES {
            if let Some(args) = python_app::arguments(path, file) {
                let framework = python_app::framework(&args);
                if let Some(label) = framework {
                    if !tags.contains(&label) {
                        tags.push(label);
                    }
                }
                targets.push((
                    framework.is_none(),
                    json!({"name":file,"body":format!("{interpreter} {}",args.join(" "))}),
                ));
            }
        }
        targets.sort_by_key(|(plain, _)| *plain);
        scripts.extend(targets.into_iter().map(|(_, target)| target));
    }
    if rust && has("Cargo.toml") && has("src/main.rs") {
        scripts.push(json!({"name":"Rust","body":"cargo run"}));
    }
    if go
        && fs::read_dir(path).into_iter().flatten().flatten().any(|f| {
            let name = f.file_name();
            let name = name.to_string_lossy();
            name.ends_with(".go")
                && !name.ends_with("_test.go")
                && f.file_type().is_ok_and(|t| t.is_file())
                && read(&name).is_ok_and(|s| {
                    s.lines()
                        .any(|l| l.split("//").next().unwrap_or("").trim() == "package main")
                })
        })
    {
        scripts.push(json!({"name":"Go","body":"go run ."}));
    }
    if tauri {
        tags.push("Tauri")
    }
    let mut missing_settings_names = Vec::new();
    if has(".env.example") {
        let example = read(".env.example")?;
        let local = if has(".env") {
            read(".env")?
        } else {
            String::new()
        };
        missing_settings_names = missing_settings(&example, &local);
        let missing = missing_settings_names.join(", ");
        check(
            "Environment",
            ".env".into(),
            missing.is_empty(),
            &format!("Add these keys to .env: {missing}"),
            "",
        );
    }
    let config = match config::apply(path, &mut scripts) {
        Ok(value) => value,
        Err(reason) => {
            check("hatchdesk.toml", reason.clone(), false, &reason, "");
            None
        }
    };
    let display = product.unwrap_or_else(|| {
        std::path::absolute(path)
            .unwrap_or_else(|_| path.to_owned())
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned()
    });
    Ok(
        json!({"missingSettings":missing_settings_names,"config":config,"suggestions":suggestions,"packageInstall":package_install,"pythonEnv":if python{Some(path.join(".venv/Scripts/python.exe").is_file())}else{None},"scripts":scripts,"launch":scripts.first(),"path":path,"name":display,"tags":tags,"checks":checks,"steps":steps}),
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

#[test]
fn conflicting_managers_require_review() {
    let path = std::env::temp_dir().join(format!("hatch-pm-{}", std::process::id()));
    fs::create_dir(&path).unwrap();
    fs::write(path.join("pnpm-lock.yaml"), "").unwrap();
    assert_eq!(manager(&path, &json!({})), Ok(("pnpm", true)));
    assert!(manager(&path, &json!({"packageManager":"npm@10.0.0"})).is_err());
    fs::write(path.join("yarn.lock"), "").unwrap();
    assert!(manager(&path, &json!({})).is_err());
    assert!(install_preview("npm", true).starts_with("npm ci "));
    fs::remove_dir_all(path).unwrap();
}

#[test]
fn go_only_offers_main_packages() {
    let dir = std::env::temp_dir().join(format!("hatch-go-{}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    fs::write(dir.join("go.mod"), "module sample\ngo 1.20").unwrap();
    fs::write(dir.join("service.go"), "package service").unwrap();
    assert_eq!(scan(&dir).unwrap()["scripts"], json!([]));
    fs::write(dir.join("service.go"), "package main\nfunc main(){}").unwrap();
    assert_eq!(scan(&dir).unwrap()["scripts"][0]["body"], "go run .");
    fs::remove_dir_all(dir).unwrap();
}
