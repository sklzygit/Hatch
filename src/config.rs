use serde_json::{json, Value};
use std::{fs, path::Path};

// Only reference targets discovered independently by the scanner.
pub fn apply(root: &Path, scripts: &mut [Value]) -> Result<Option<Value>, String> {
    let file = root.join("hatchdesk.toml");
    if !file.is_file() {
        return Ok(None);
    }
    if fs::metadata(&file).map_err(|e| e.to_string())?.len() > 16384 {
        return Err("hatchdesk.toml exceeds 16 KB".into());
    }
    let text = fs::read_to_string(file).map_err(|e| e.to_string())?;
    let config: toml::Table = toml::from_str(text.trim_start_matches('\u{feff}'))
        .map_err(|_| "Invalid hatchdesk.toml")?;
    if config
        .keys()
        .any(|k| !matches!(k.as_str(), "version" | "launch" | "description"))
        || config.get("version").and_then(|v| v.as_integer()) != Some(1)
    {
        return Err(
            "Expected hatchdesk.toml version 1 with launch and optional description.".into(),
        );
    }
    let desc = match config.get("description") {
        None => "",
        Some(v) => v
            .as_str()
            .filter(|s| s.chars().count() <= 180 && !s.chars().any(char::is_control))
            .ok_or("Invalid project description")?,
    };
    let name = config
        .get("launch")
        .and_then(|v| v.as_str())
        .ok_or("Missing launch target")?;
    let idx = scripts
        .iter()
        .position(|s| s["name"] == name)
        .ok_or("The requested launch target was not detected. Check hatchdesk.toml.")?;
    scripts.swap(0, idx);
    Ok(Some(json!({"launch":name,"description":desc})))
}
#[test]
fn only_detected_commands() {
    let root = std::env::temp_dir().join(format!("hatch-config-{}", std::process::id()));
    fs::create_dir(&root).unwrap();
    let mut scripts = [
        json!({"name":"dev","body":"vite"}),
        json!({"name":"start","body":"node server"}),
    ];
    let config = root.join("hatchdesk.toml");
    for invalid in [
        "version=1\nlaunch='cmd.exe'",
        "version=1\nlaunch='dev'\ncommand='echo'",
        "version=2\nlaunch='start'",
    ] {
        fs::write(&config, invalid).unwrap();
        assert!(apply(&root, &mut scripts).is_err());
    }
    fs::write(
        config,
        "version=1\nlaunch='start'\ndescription='Web server'",
    )
    .unwrap();
    assert_eq!(
        apply(&root, &mut scripts).unwrap().unwrap()["description"],
        "Web server"
    );
    assert_eq!(scripts[0]["body"], "node server");
    fs::remove_dir_all(root).unwrap();
}
