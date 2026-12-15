use std::{io::ErrorKind, sync::Mutex};
use tauri::{Emitter, Manager};
use winreg::{enums::*, RegKey};

const KEY: &str = r"Software\Classes\hatchdesk";
const COMMAND: &str = r"shell\open\command";
const LABEL: &str = "URL:Hatch repository preview";

pub struct Inbox(pub Mutex<Option<String>>);

pub fn parse(args: &[String]) -> Option<String> {
    // MSIX protocol activation supplies the URI without the registry switch.
    let (flag, link) = match args {
        [_, uri] if cfg!(feature = "store") => ("--open-repo", uri),
        [_, flag, uri] => (flag.as_str(), uri),
        _ => return None,
    };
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

fn registration(root: &RegKey, key: &str, command: &str) -> Result<(), String> {
    let err = |e: std::io::Error| e.to_string();
    match root.open_subkey(key) {
        Ok(existing) => {
            let current = existing
                .open_subkey(COMMAND)
                .and_then(|k| k.get_value::<String, _>(""))
                .unwrap_or_default();
            if existing.get_value::<String, _>("").unwrap_or_default() != LABEL {
                return Err("Another application handles these links. Paste the GitHub address here instead.".into());
            }
            if current != command {
                // Repair a moved portable copy, but never displace a live handler.
                let missing = current
                    .strip_prefix('"')
                    .and_then(|s| s.strip_suffix(r#"" --open-repo "%1""#))
                    .map(std::path::Path::new)
                    .is_some_and(|p| {
                        p.is_absolute()
                            && !p.to_string_lossy().starts_with(r"\\")
                            && matches!(p.try_exists(), Ok(false))
                    });
                if !missing {
                    return Err("Another copy of Hatch handles these links. Paste the GitHub address here to use this copy.".into());
                }
                existing
                    .open_subkey_with_flags(COMMAND, KEY_SET_VALUE)
                    .map_err(err)?
                    .set_value("", &command)
                    .map_err(err)?;
            }
            if existing.get_value::<String, _>("URL Protocol").is_err() {
                root.open_subkey_with_flags(key, KEY_SET_VALUE)
                    .map_err(err)?
                    .set_value("URL Protocol", &"")
                    .map_err(err)?;
            }
            Ok(())
        }
        Err(e) if e.kind() == ErrorKind::NotFound => {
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
            Ok(())
        }
        Err(e) => Err(e.to_string()),
    }
}

pub struct LinkStatus(pub Result<(), String>);

#[tauri::command]
pub fn link_status(status: tauri::State<LinkStatus>) -> Result<(), String> {
    status.0.clone()
}

pub fn ensure_links() -> Result<(), String> {
    if cfg!(feature = "store") {
        return Ok(()); // Registered declaratively by AppxManifest.xml.
    }
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let path = exe
        .to_str()
        .ok_or("Cannot register this executable path.")?;
    if path.contains('%') {
        return Err("Move Hatch to a folder without percent signs.".into());
    }
    let command = format!(r#""{path}" --open-repo "%1""#);
    registration(&RegKey::predef(HKEY_CURRENT_USER), KEY, &command)
}

#[cfg(all(test, feature = "store"))]
#[test]
fn store_activation_only_previews_valid_repositories() {
    let launch = |uri: &str| parse(&["Hatch.exe".into(), uri.into()]);
    assert_eq!(
        launch("hatchdesk://open/owner/app").as_deref(),
        Some("https://github.com/owner/app")
    );
    assert!(launch("hatchdesk://open/owner/app?run=1").is_none());
    assert!(launch("https://github.com/owner/app").is_none());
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
    let install = |cmd| registration(&root, &key, cmd);
    let original = format!(
        r#""{}" --open-repo "%1""#,
        std::env::current_exe().unwrap().display()
    );
    install(&original).unwrap();
    install(&original).unwrap();
    assert!(install("other").is_err());
    let handler = root.open_subkey_with_flags(&key, KEY_ALL_ACCESS).unwrap();
    let cmd = handler
        .open_subkey_with_flags(COMMAND, KEY_ALL_ACCESS)
        .unwrap();
    assert_eq!(cmd.get_value::<String, _>("").unwrap(), original);
    let tmp = tempfile::tempdir().unwrap();
    let moved = format!(
        r#""{}" --open-repo "%1""#,
        tmp.path().join("moved.exe").display()
    );
    cmd.set_value("", &moved).unwrap();
    handler.delete_value("URL Protocol").unwrap();
    install(&original).unwrap();
    assert_eq!(cmd.get_value::<String, _>("").unwrap(), original);
    assert_eq!(handler.get_value::<String, _>("URL Protocol").unwrap(), "");
    handler.set_value("", &"unrelated").unwrap();
    assert!(install(&original).is_err());
    drop(cmd);
    drop(handler);
    root.delete_subkey_all(key).unwrap();
}
