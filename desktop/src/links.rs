use std::{io::ErrorKind, sync::Mutex};
use tauri::{Emitter, Manager};
use winreg::{enums::*, RegKey};

const KEY: &str = r"Software\Classes\hatchdesk";
const COMMAND: &str = r"shell\open\command";
const LABEL: &str = "URL:Hatch repository preview";

pub struct Inbox(pub Mutex<Option<String>>);

pub fn parse(args: &[String]) -> Option<String> {
    let [_, flag, link] = args else { return None };
    if flag == "--open-folder" {
        let bytes = link.as_bytes();
        return (bytes.len() >= 3
            && bytes[0].is_ascii_alphabetic()
            && bytes[1] == b':'
            && matches!(bytes[2], b'/' | b'\\')
            && !link.chars().any(char::is_control)
            && std::path::Path::new(link).is_dir())
        .then(|| link.clone());
    }
    if flag != "--open-repo" {
        return None;
    }
    let slug = link.strip_prefix("hatchdesk://open/")?;
    let url = format!("https://github.com/{slug}");
    let (owner, repo) = crate::github::repository(&url).ok()?;
    (slug == format!("{owner}/{repo}")).then_some(url)
}

pub fn forward(app: &tauri::AppHandle, args: Vec<String>, _cwd: String) {
    if let Some(url) = parse(&args) {
        *app.state::<Inbox>().0.lock().unwrap() = Some(url);
        let _ = app.emit("repository-pending", ());
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[tauri::command]
pub fn pending_repository(inbox: tauri::State<Inbox>) -> Option<String> {
    inbox.0.lock().unwrap().take()
}

fn registration(
    root: &RegKey,
    key: &str,
    command: &str,
    enable: Option<bool>,
) -> Result<bool, String> {
    let err = |e: std::io::Error| e.to_string();
    match root.open_subkey(key) {
        Ok(existing) => {
            let current = existing
                .open_subkey(COMMAND)
                .and_then(|k| k.get_value::<String, _>(""))
                .unwrap_or_default();
            if current != command
                || existing.get_value::<String, _>("").unwrap_or_default() != LABEL
            {
                return Err("Another installation owns these links. Disable them in that installation first.".into());
            }
            if enable == Some(false) {
                drop(existing);
                root.delete_subkey_all(key).map_err(err)?;
                return Ok(false);
            }
            Ok(true)
        }
        Err(e) if e.kind() == ErrorKind::NotFound => {
            if enable != Some(true) {
                return Ok(false);
            }
            let (handler, disposition) = root.create_subkey(key).map_err(err)?;
            if disposition != RegDisposition::REG_CREATED_NEW_KEY {
                return Err("Link settings changed. Try again.".into());
            }
            let result = (|| -> std::io::Result<()> {
                handler.set_value("", &LABEL)?;
                handler.create_subkey(COMMAND)?.0.set_value("", &command)?;
                handler.set_value("URL Protocol", &"")
            })();
            if let Err(e) = result {
                drop(handler);
                let _ = root.delete_subkey_all(key);
                return Err(e.to_string());
            }
            Ok(true)
        }
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
pub fn link_setting(enable: Option<bool>) -> Result<bool, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let path = exe
        .to_str()
        .ok_or("Cannot register this executable path.")?;
    if path.contains('%') {
        return Err("Move Hatch to a folder without percent signs.".into());
    }
    let command = format!(r#""{path}" --open-repo "%1""#);
    registration(&RegKey::predef(HKEY_CURRENT_USER), KEY, &command, enable)
}

#[test]
fn only_canonical_links() {
    let input = |slug: &str| {
        vec![
            "Hatch.exe".into(),
            "--open-repo".into(),
            format!("hatchdesk://open/{slug}"),
        ]
    };
    assert_eq!(
        parse(&input("owner/a.b-c_d")).as_deref(),
        Some("https://github.com/owner/a.b-c_d")
    );
    for slug in [
        "a/b.git",
        "a/b/",
        "a/b?run=true",
        "a/b#main",
        "a/b/c",
        "a/%2f",
        "a/..",
        "a/CON",
        "a/b ",
        "a/b\"",
        "a/b&go",
        "a/b\n",
    ] {
        assert_eq!(parse(&input(slug)), None)
    }
    let mut extra = input("a/b");
    extra.push("run".into());
    assert_eq!(parse(&extra), None);
}

#[test]
fn registration_roundtrip_in_test_key() {
    let root = RegKey::predef(HKEY_CURRENT_USER);
    let key = format!(r"Software\HatchRegistrationTest-{}", std::process::id());
    let update = |value| registration(&root, &key, "test command", value);
    assert!(!update(None).unwrap());
    assert!(update(Some(true)).unwrap());
    assert!(update(None).unwrap());
    assert!(registration(&root, &key, "unrelated", Some(false)).is_err());
    assert!(!update(Some(false)).unwrap());
    assert!(!update(None).unwrap());
}
