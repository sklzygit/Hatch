use serde_json::{json, Value};
use std::{fs, path::Path};

// The launcher only accepts these fixed npm script names. Never interpret a
// command string from the repository as an executable chosen by Hatch.
pub fn desktop_args(name: &str) -> Option<&'static [&'static str]> {
    match name {
        "Desktop" => Some(&["tauri", "--", "dev"]),
        "tauri:dev" => Some(&["tauri:dev"]),
        "desktop:dev" => Some(&["desktop:dev"]),
        "Desktop (dev)" => Some(&["dev"]),
        "Desktop (start)" => Some(&["start"]),
        "electron:dev" => Some(&["electron:dev"]),
        "electron:start" => Some(&["electron:start"]),
        _ => None,
    }
}
pub fn detect(path: &Path, pkg: &Value) -> Option<Value> {
    let scripts = &pkg["scripts"];
    for (key, name) in [
        ("electron:dev", "electron:dev"),
        ("electron:start", "electron:start"),
        ("desktop:dev", "desktop:dev"),
        ("start", "Desktop (start)"),
        ("dev", "Desktop (dev)"),
    ] {
        let Some(body) = scripts[key].as_str() else {
            continue;
        };
        let mut words = body.split_whitespace();
        let binary = words.next();
        let arg = words.next();
        if matches!(
            (binary, arg),
            (Some("electron"), Some("."))
                | (Some("electron-vite"), Some("dev"))
                | (Some("electron-forge"), Some("start"))
        ) {
            let title = pkg["productName"]
                .as_str()
                .or_else(|| pkg["build"]["productName"].as_str());
            return Some(
                json!({"name":name,"body":format!("npm --ignore-scripts run {key}\n\n{body}"),"desktop":true,"product":title,"framework":"Electron"}),
            );
        }
    }
    let config = [
        "src-tauri/tauri.conf.json",
        "desktop/tauri.conf.json",
        "tauri.conf.json",
    ]
    .into_iter()
    .map(|p| path.join(p))
    .find(|f| f.is_file())?;
    let text = fs::read_to_string(config).ok()?;
    let doc: Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    let scripts = &pkg["scripts"];
    let name = if scripts["tauri"]
        .as_str()
        .is_some_and(|s| s.trim() == "tauri")
    {
        "Desktop"
    } else {
        [
            "tauri:dev",
            "desktop:dev",
            "Desktop (dev)",
            "Desktop (start)",
        ]
        .into_iter()
        .find(|name| {
            let key = desktop_args(name).unwrap()[0];
            scripts[key]
                .as_str()
                .is_some_and(|s| s.split_whitespace().eq(["tauri", "dev"]))
        })?
    };
    let args = desktop_args(name)?;
    let mut body = format!(
        "npm --ignore-scripts run {}\n\n{} = {}",
        args.join(" "),
        args[0],
        scripts[args[0]].as_str()?
    );
    let hook = &doc["build"]["beforeDevCommand"];
    if !hook.is_null() {
        body.push_str(&format!("\nBefore launch: {hook}"));
    }
    for (key, value) in scripts.as_object()? {
        if let Some(command) = value.as_str() {
            if key != args[0] && (key == "dev" || hook.to_string().contains(&format!("run {key}")))
            {
                body.push_str(&format!("\n{key} = {command}"));
            }
        }
    }
    let title = doc["productName"]
        .as_str()
        .filter(|n| !n.trim().is_empty() && n.len() < 90 && !n.chars().any(char::is_control));
    Some(json!({"name":name,"body":body,"desktop":true,"product":title,"framework":"Tauri"}))
}
pub fn preferred_root(path: &Path) -> bool {
    let Ok(raw) = fs::read_to_string(path.join("package.json")) else {
        return false;
    };
    let Ok(pkg) = serde_json::from_str::<Value>(raw.trim_start_matches('\u{feff}')) else {
        return false;
    };
    matches!(super::manager(path, &pkg), Ok(("npm", _))) && detect(path, &pkg).is_some()
}

#[test]
fn desktop_beats_frontend() {
    let root = std::env::temp_dir().join(format!("hatch-tauri-{}", std::process::id()));
    fs::create_dir(&root).unwrap();
    fs::create_dir(root.join("src-tauri")).unwrap();
    fs::write(
        root.join("src-tauri/tauri.conf.json"),
        r#"{"productName":"Example","build":{"beforeDevCommand":"npm run dev"}}"#,
    )
    .unwrap();
    fs::write(
        root.join("package.json"),
        r#"{"scripts":{"dev":"vite","preview":"vite preview","tauri":"tauri"}}"#,
    )
    .unwrap();
    assert!(preferred_root(&root));
    let report = super::scan(&root).unwrap();
    assert_eq!(report["launch"]["name"], "Desktop");
    assert_eq!(report["name"], "Example");
    assert!(report["launch"]["body"]
        .as_str()
        .unwrap()
        .contains("dev = vite"));
    fs::write(
        root.join("package.json"),
        r#"{"scripts":{"dev":"vite","tauri":"something else"}}"#,
    )
    .unwrap();
    assert!(!preferred_root(&root));
    fs::remove_dir_all(root).unwrap();
}
