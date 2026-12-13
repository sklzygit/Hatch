use serde_json::{json, Value};
use std::{collections::VecDeque, fs, os::windows::fs::MetadataExt, path::Path};

fn classify(dir: &Path, relative: &Path) -> (&'static str, &'static str, bool) {
    let auxiliary = relative.components().any(|c| {
        matches!(
            c.as_os_str().to_string_lossy().to_lowercase().as_str(),
            "src-tauri"
                | "bootstrapper"
                | "examples"
                | "example"
                | "samples"
                | "sample"
                | "docs"
                | "tests"
                | "test"
                | "fixtures"
                | "benchmarks"
                | "scripts"
                | "tools"
                | "migrations"
                | "e2e"
                | "storybook"
        )
    });
    let has = |name: &str| dir.join(name).is_file();
    let pkg = dir.join("package.json");
    let package = fs::symlink_metadata(&pkg)
        .ok()
        .filter(|m| m.is_file() && m.file_attributes() & 0x400 == 0 && m.len() < 2_000_000)
        .and_then(|_| fs::read_to_string(pkg).ok())
        .and_then(|text| serde_json::from_str::<Value>(text.trim_start_matches('\u{feff}')).ok());
    let (role, hint) = if has("hatchdesk.toml") {
        (
            "configured",
            "The project provides Hatch setup instructions.",
        )
    } else if let Some(p) = package {
        if hatchdesk::desktop_app::detect(dir, &p).is_some() || has("src-tauri/tauri.conf.json") {
            (
                "desktop",
                "The desktop application. Start here for a separate app window.",
            )
        } else if ["dev", "start", "serve", "preview"].iter().any(|k| {
            p["scripts"][k]
                .as_str()
                .is_some_and(|s| !s.trim().is_empty())
        }) {
            if !p["workspaces"].is_null() || has("pnpm-workspace.yaml") || has("turbo.json") {
                (
                    "workspace",
                    "The main workspace has a command to start the project.",
                )
            } else if ["vite", "next", "react", "vue", "@angular/core"]
                .iter()
                .any(|k| !p["dependencies"][k].is_null() || !p["devDependencies"][k].is_null())
            {
                (
                    "web",
                    "The web interface. Open it in a browser after it starts.",
                )
            } else {
                ("app", "This folder provides a start command.")
            }
        } else if !p["workspaces"].is_null() || has("pnpm-workspace.yaml") {
            (
                "container",
                "Shared workspace settings for the projects below.",
            )
        } else {
            (
                "project",
                "Project tools or a library. No common start command found.",
            )
        }
    } else if let Some(framework) = hatchdesk::python_app::FILES.into_iter().find_map(|file| {
        hatchdesk::python_app::arguments(dir, file)
            .and_then(|args| hatchdesk::python_app::framework(&args))
    }) {
        (
            "web",
            if framework == "Django" {
                "Django website. Open it in a browser after setup."
            } else {
                "Streamlit app. Open it in a browser after setup."
            },
        )
    } else if has("main.py") || has("app.py") || has("src/main.rs") || has("main.go") {
        ("app", "This folder contains a program entry point.")
    } else if has("tauri.conf.json") {
        ("native", "Native component of a desktop application.")
    } else {
        (
            "project",
            "Check the project's instructions for this component.",
        )
    };
    (role, hint, auxiliary)
}

fn recommend(choices: &[Value]) -> Option<usize> {
    let primary: Vec<_> = choices
        .iter()
        .enumerate()
        .filter(|(_, c)| c["auxiliary"] != true)
        .collect();
    if primary.len() == 1 {
        return Some(primary[0].0);
    }
    let starts: Vec<_> = primary
        .iter()
        .filter(|(_, c)| {
            matches!(
                c["role"].as_str(),
                Some("configured" | "desktop" | "workspace" | "web" | "app")
            )
        })
        .collect();
    if let Some((i, _)) = starts.iter().copied().find(|(_, c)| {
        c["name"] == "" && matches!(c["role"].as_str(), Some("configured" | "workspace"))
    }) {
        return Some(*i);
    }
    if starts.len() == 1
        && (starts[0].1["name"] == ""
            || primary.iter().all(|(idx, c)| {
                *idx == starts[0].0 || matches!(c["role"].as_str(), Some("container" | "native"))
            }))
    {
        return Some(starts[0].0);
    }
    None
}
fn discover(root: &Path) -> Result<Value, String> {
    if !root.is_absolute() || !root.is_dir() {
        return Err("Choose an existing project folder.".into());
    }
    let mut pending = VecDeque::from([(root.to_owned(), 0)]);
    let mut choices = Vec::new();
    let mut entries = 0;
    let mut partial = false;
    while let Some((dir, depth)) = pending.pop_front() {
        let Ok(files) = fs::read_dir(&dir) else {
            partial = true;
            continue;
        };
        let mut kinds = Vec::new();
        for file in files {
            entries += 1;
            if entries > 6000 {
                partial = true;
                break;
            }
            let Ok(file) = file else {
                partial = true;
                continue;
            };
            let Ok(meta) = file.metadata() else { continue };
            if meta.file_attributes() & 0x400 != 0 {
                continue;
            } // Windows reparse points
            let name = file.file_name().to_string_lossy().to_lowercase();
            if meta.is_dir() {
                if name.starts_with('.')
                    || matches!(
                        name.as_str(),
                        "node_modules"
                            | "target"
                            | "dist"
                            | "build"
                            | "vendor"
                            | "venv"
                            | "__pycache__"
                            | "coverage"
                    )
                {
                    continue;
                }
                if depth < 4 && pending.len() < 300 {
                    pending.push_back((file.path(), depth + 1));
                } else {
                    partial = true;
                }
            } else if meta.is_file() {
                let Some(kind) = hatchdesk::project_kind(&name) else {
                    continue;
                };
                if !kinds.contains(&kind) {
                    kinds.push(kind);
                }
            }
        }
        if !kinds.is_empty() {
            kinds.sort();
            let relative = dir.strip_prefix(root).unwrap().to_string_lossy();
            let (role, hint, auxiliary) = classify(&dir, dir.strip_prefix(root).unwrap());
            choices.push(json!({"path":dir,"name":relative,"types":kinds,"role":role,"hint":hint,"auxiliary":auxiliary}));
        }
        if choices.len() >= 40 || entries > 6000 {
            partial = true;
            break;
        }
    }
    choices.sort_by_key(|item| item["name"].as_str().unwrap().to_lowercase());
    let recommended = recommend(&choices);
    Ok(json!({"choices":choices,"partial":partial,"recommended":recommended}))
}

#[tauri::command]
pub async fn find_projects(path: String) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || discover(Path::new(&path)))
        .await
        .map_err(|e| e.to_string())?
}

#[test]
fn lists_projects_without_reading_or_running_them() {
    let root = std::env::temp_dir().join(format!("hatch-discovery-{}", std::process::id()));
    fs::create_dir(&root).unwrap();
    for sub in [
        "apps/web",
        "apps/api",
        "node_modules/hidden",
        ".git/other",
        "a/b/c/d/e",
    ] {
        fs::create_dir_all(root.join(sub)).unwrap();
        fs::write(root.join(sub).join("package.json"), "invalid").unwrap();
    }
    fs::write(root.join("apps/api/requirements.txt"), "").unwrap();
    fs::write(root.join("apps/api/pyproject.toml"), "").unwrap();
    let data = discover(&root).unwrap();
    assert_eq!(data["choices"].as_array().unwrap().len(), 2);
    assert_eq!(data["choices"][0]["types"], json!(["Node.js", "Python"]));
    assert_eq!(data["partial"], true);
    fs::write(root.join("Cargo.toml"), "").unwrap();
    assert_eq!(discover(&root).unwrap()["choices"][0]["name"], "");
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn selection_across_layouts() {
    let root = std::env::temp_dir().join(format!("hatch-layouts-{}", std::process::id()));
    fs::create_dir(&root).unwrap();
    let write = |name: &str, data: &str| {
        let file = root.join(name);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, data).unwrap()
    };
    let pick = || {
        let data = discover(&root).unwrap();
        data["recommended"].as_u64().map(|index| {
            data["choices"][index as usize]["name"]
                .as_str()
                .unwrap()
                .replace('\\', "/")
        })
    };
    write("examples/demo/main.py", "pass");
    write(
        "apps/site/package.json",
        r#"{"scripts":{"dev":"vite"},"devDependencies":{"vite":"5"}}"#,
    );
    assert_eq!(pick().as_deref(), Some("apps/site"));
    write("package.json", r#"{"workspaces":["apps/*"]}"#);
    assert_eq!(pick().as_deref(), Some("apps/site"));
    write("apps/service/app.py", "pass");
    assert_eq!(pick(), None);
    write(
        "package.json",
        r#"{"workspaces":["apps/*"],"scripts":{"dev":"turbo dev"}}"#,
    );
    assert_eq!(pick().as_deref(), Some(""));
    fs::remove_dir_all(root.join("apps")).unwrap();
    write(
        "package.json",
        r#"{"scripts":{"dev":"vite","tauri":"tauri"}}"#,
    );
    write("src-tauri/tauri.conf.json", "{}");
    write("src-tauri/Cargo.toml", "[workspace]");
    write("bootstrapper/native/Cargo.toml", "[workspace]");
    assert_eq!(pick().as_deref(), Some(""));
    write(
        "apps/other/package.json",
        r#"{"scripts":{"start":"electron ."}}"#,
    );
    assert_eq!(pick(), None);
    let app = hatchdesk::scan(&root.join("apps/other")).unwrap();
    assert!(app["packageInstall"].is_null());
    assert_eq!(app["launch"]["name"], "Desktop (start)");
    assert_eq!(app["scripts"].as_array().unwrap().len(), 1);
    fs::remove_dir_all(root).unwrap();
}

#[test]
fn python_web_imports_match_reviewed_commands() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    fs::create_dir_all(root.join("examples")).unwrap();
    fs::write(root.join("examples/main.py"), "pass").unwrap();
    fs::write(root.join("manage.py"), "# django").unwrap();
    assert!(hatchdesk::scan(root).unwrap()["scripts"]
        .as_array()
        .unwrap()
        .is_empty());
    fs::write(
        root.join("manage.py"),
        "from django.core.management import execute_from_command_line",
    )
    .unwrap();
    let data = discover(root).unwrap();
    assert_eq!(data["recommended"], 0);
    assert_eq!(data["choices"][0]["role"], "web");
    assert_eq!(
        hatchdesk::scan(root).unwrap()["launch"]["body"],
        "python -u manage.py runserver 127.0.0.1:8000 --noreload"
    );
    fs::remove_file(root.join("manage.py")).unwrap();
    fs::write(root.join("main.py"), "# import streamlit_fake").unwrap();
    fs::write(root.join("app.py"), "import streamlit as st").unwrap();
    let report = hatchdesk::scan(root).unwrap();
    assert_eq!(report["scripts"][1]["body"], "python -u main.py");
    assert!(report["launch"]["body"]
        .as_str()
        .unwrap()
        .starts_with("python -u -m streamlit run app.py --server.address=127.0.0.1"));
    fs::write(root.join("app.py"), "import streamlit_fake").unwrap();
    assert_eq!(
        hatchdesk::scan(root).unwrap()["scripts"][1]["body"],
        "python -u app.py"
    );
}
