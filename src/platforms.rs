use std::{collections::BTreeSet, fs, path::Path};

pub fn project_kind(file: &str) -> Option<&'static str> {
    Some(match file {
        "package.json" => "Node.js",
        "cargo.toml" => "Rust",
        "go.mod" => "Go",
        "manage.py" | "streamlit_app.py" | "main.py" | "app.py" | "pyproject.toml"
        | "requirements.txt" => "Python",
        "tauri.conf.json" => "Tauri",
        "pom.xml"
        | "build.gradle"
        | "build.gradle.kts"
        | "settings.gradle"
        | "settings.gradle.kts" => "Java",
        "composer.json" => "PHP",
        "compose.yml" | "compose.yaml" | "docker-compose.yaml" | "docker-compose.yml" => {
            "Docker Compose"
        }
        "dockerfile" => "Docker",
        name if [".sln", ".slnx", ".csproj", ".vbproj", ".fsproj"]
            .iter()
            .any(|suffix| name.ends_with(suffix)) =>
        {
            ".NET"
        }
        _ => return None,
    })
}

fn present(tool: &str) -> bool {
    std::env::split_paths(&std::env::var_os("PATH").unwrap_or_default())
        .filter(|p| p.is_absolute())
        .any(|p| {
            let suffixes: &[&str] = if cfg!(windows) {
                &[".exe", ".cmd", ".bat"]
            } else {
                &[""]
            };
            suffixes
                .iter()
                .any(|suffix| p.join(format!("{tool}{suffix}")).is_file())
        })
}

// Look for fixed tool names only. Preview never executes project content.
pub fn preview_tools(files: Vec<String>) -> Vec<(&'static str, bool)> {
    let kinds: BTreeSet<_> = files
        .iter()
        .filter_map(|f| project_kind(&f.to_ascii_lowercase()))
        .collect();
    let mut tools = vec![("Git", present("git"))];
    for kind in kinds {
        let (label, exe) = match kind {
            "Node.js" => ("Node.js", "node"),
            "Python" => ("Python", "python"),
            "Rust" => ("Rust (Cargo)", "cargo"),
            "Go" => ("Go", "go"),
            "Java" => ("Java compiler", "javac"),
            ".NET" => (".NET", "dotnet"),
            "PHP" => ("PHP", "php"),
            "Docker" | "Docker Compose" => ("Docker", "docker"),
            _ => continue,
        };
        if !tools.iter().any(|(name, _)| *name == label) {
            tools.push((label, present(exe)))
        }
    }
    tools
}

pub fn extra_tools(root: &Path) -> Vec<(&'static str, &'static str, bool)> {
    let names: BTreeSet<_> = fs::read_dir(root)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|f| f.file_type().is_ok_and(|t| t.is_file()))
        .map(|f| f.file_name().to_string_lossy().to_ascii_lowercase())
        .collect();
    let kinds: BTreeSet<_> = names.iter().filter_map(|file| project_kind(file)).collect();
    let mut items = vec![];
    if kinds.contains("Java") {
        items.push(("Java", "Java compiler", present("javac")));
        if names.contains("pom.xml") {
            items.push((
                "Java",
                "Maven",
                present("mvn") || names.contains("mvnw.cmd"),
            ));
        }
        if names
            .iter()
            .any(|n| n.ends_with(".gradle") || n.ends_with(".gradle.kts"))
        {
            items.push((
                "Java",
                "Gradle",
                present("gradle") || names.contains("gradlew.bat"),
            ));
        }
    }
    if kinds.contains(".NET") {
        items.push((".NET", ".NET CLI", present("dotnet")));
    }
    if kinds.contains("PHP") {
        items.push(("PHP", "PHP", present("php")));
        items.push((
            "PHP",
            "Composer",
            present("composer") || names.contains("composer.phar"),
        ));
    }
    if kinds.contains("Docker Compose") {
        items.push(("Docker Compose", "Docker CLI", present("docker")));
    } else if kinds.contains("Docker") {
        items.push(("Docker", "Docker CLI", present("docker")));
    }
    items
}

#[test]
fn multi_platform_fixture() {
    let dir = std::env::temp_dir().join(format!("hatch-platforms-{}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    for name in [
        "pom.xml",
        "mvnw.cmd",
        "build.gradle.kts",
        "gradlew.bat",
        "Test.csproj",
        "Test.slnx",
        "composer.json",
        "docker-compose.yml",
        "Dockerfile",
    ] {
        fs::write(dir.join(name), "fixture value").unwrap();
    }
    let r = super::scan(&dir).unwrap();
    assert_eq!(
        r["tags"],
        serde_json::json!(["Java", ".NET", "PHP", "Docker Compose"])
    );
    assert_eq!(r["checks"].as_array().unwrap().len(), 7);
    assert!(r["checks"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|c| c["name"] == "Maven" || c["name"] == "Gradle")
        .all(|c| c["ok"] == true));
    assert!(r["steps"]
        .as_array()
        .unwrap()
        .iter()
        .all(|s| s["command"] == ""));
    assert!(!r.to_string().contains("fixture value"));
    fs::remove_dir_all(dir).unwrap();
}
