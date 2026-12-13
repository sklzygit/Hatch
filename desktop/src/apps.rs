pub mod removal;
use serde_json::Value;
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{Manager, State};
use windows_sys::Win32::UI::{Controls::Dialogs::*, Shell::ShellExecuteW};
use winreg::{enums::*, RegKey};

#[derive(Default)]
pub struct Library(Mutex<Vec<String>>);

fn valid(path: &str) -> bool {
    let p = Path::new(path);
    matches!(p.components().next(),Some(std::path::Component::Prefix(x)) if matches!(x.kind(),std::path::Prefix::Disk(_)))
        && p.is_absolute()
        && !path.contains(['\0', '"', '/'])
        && !path[2..].contains(':')
        && p.extension().is_some_and(|x| x.eq_ignore_ascii_case("exe"))
        && p.components()
            .all(|x| !matches!(x, std::path::Component::ParentDir))
}
fn ready(path: &str) -> bool {
    valid(path) && Path::new(path).is_file()
}
fn index(list: &[String], path: &str) -> Option<usize> {
    list.iter()
        .position(|p| p.to_lowercase() == path.to_lowercase())
}
fn registered() -> Vec<String> {
    let mut found = Vec::new();
    for root in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
        for view in [KEY_WOW64_64KEY, KEY_WOW64_32KEY] {
            let Ok(key) = RegKey::predef(root).open_subkey_with_flags(
                r"Software\Microsoft\Windows\CurrentVersion\App Paths",
                KEY_READ | view,
            ) else {
                continue;
            };
            for name in key.enum_keys().flatten() {
                let Ok(raw) = key
                    .open_subkey_with_flags(&name, KEY_READ | view)
                    .and_then(|k| k.get_value::<String, _>(""))
                else {
                    continue;
                };
                let path = raw.trim().trim_matches('"');
                if ready(path) && index(&found, path).is_none() {
                    found.push(path.to_owned());
                }
            }
        }
    }
    found
}

fn file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("apps.json"))
}
fn read(path: &Path) -> Result<Vec<String>, String> {
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes)
            .map_err(|_| "Could not read your saved apps. The list was left untouched.".into()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(vec![]),
        Err(e) => Err(e.to_string()),
    }
}
fn write(path: &Path, list: &[String]) -> std::io::Result<()> {
    let dir = path.parent().unwrap();
    fs::create_dir_all(dir)?;
    let mut temp = tempfile::NamedTempFile::new_in(dir)?;
    serde_json::to_writer(&mut temp, list)?;
    temp.as_file().sync_all()?;
    temp.persist(path)?;
    Ok(())
}
fn describe(list: Vec<String>) -> Vec<Value> {
    list.into_iter()
        .map(|path| crate::metadata::app(&path, ready(&path)))
        .collect()
}

#[tauri::command]
pub async fn check_shortcuts(app: tauri::AppHandle) -> Result<Vec<Value>, String> {
    let path = file(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        Ok(read(&path)?
            .into_iter()
            .map(|path| serde_json::json!({"path":path,"ready":ready(&path)}))
            .collect())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn saved_apps(app: tauri::AppHandle) -> Result<Vec<Value>, String> {
    let path = file(&app)?;
    tauri::async_runtime::spawn_blocking(move || read(&path).map(describe))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn find_apps(state: State<'_, Library>) -> Result<Vec<String>, String> {
    let list = tauri::async_runtime::spawn_blocking(registered)
        .await
        .map_err(|e| e.to_string())?;
    state.0.lock().unwrap().clone_from(&list);
    Ok(list)
}

fn choose(owner: isize) -> Result<Option<String>, String> {
    let mut buf = vec![0u16; 32768];
    let filter: Vec<_> = "Windows applications (*.exe)\0*.exe\0\0"
        .encode_utf16()
        .collect();
    let mut dialog = OPENFILENAMEW {
        lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
        hwndOwner: owner as _,
        lpstrFilter: filter.as_ptr(),
        lpstrFile: buf.as_mut_ptr(),
        nMaxFile: buf.len() as u32,
        Flags: OFN_FILEMUSTEXIST
            | OFN_NOTESTFILECREATE
            | OFN_PATHMUSTEXIST
            | OFN_NOCHANGEDIR
            | OFN_EXPLORER,
        ..Default::default()
    };
    // SAFETY: the window owns this modal dialog and both UTF-16 buffers live through the call.
    if unsafe { GetOpenFileNameW(&mut dialog) } == 0 {
        // SAFETY: queried immediately after the dialog on the calling thread.
        return if unsafe { CommDlgExtendedError() } == 0 {
            Ok(None)
        } else {
            Err("Windows could not open the file picker.".into())
        };
    }
    let path =
        String::from_utf16_lossy(&buf[..buf.iter().position(|c| *c == 0).unwrap_or(buf.len())]);
    if !ready(&path) {
        return Err("Choose an application (.exe) on this PC.".into());
    }
    Ok(Some(path))
}

#[tauri::command]
pub async fn pick_app(
    window: tauri::Window,
    state: State<'_, Library>,
) -> Result<Option<String>, String> {
    let owner = window.hwnd().map_err(|e| e.to_string())?.0 as isize;
    let path = tauri::async_runtime::spawn_blocking(move || choose(owner))
        .await
        .map_err(|e| e.to_string())??;
    if let Some(p) = &path {
        state.0.lock().unwrap().push(p.clone())
    }
    Ok(path)
}

fn update(
    list: &mut Vec<String>,
    options: &[String],
    old: Option<String>,
    new: Option<String>,
) -> Result<(), String> {
    let pos = old
        .map(|p| index(list, &p).ok_or("Refresh your app list."))
        .transpose()?;
    if let Some(path) = new {
        if !options.contains(&path) || !ready(&path) {
            return Err("Choose an available app again.".into());
        }
        if index(list, &path).is_some_and(|i| Some(i) != pos) {
            return Err("This app is already saved.".into());
        }
        if let Some(i) = pos {
            list[i] = path
        } else {
            list.push(path)
        }
    } else if let Some(i) = pos {
        list.remove(i);
    }
    Ok(())
}

#[tauri::command]
pub async fn edit_app(
    app: tauri::AppHandle,
    state: State<'_, Library>,
    old: Option<String>,
    new: Option<String>,
) -> Result<Vec<Value>, String> {
    let options = state.0.lock().unwrap().clone();
    let path = file(&app)?;
    let mut list = read(&path)?;
    update(&mut list, &options, old, new)?;
    write(&path, &list).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || describe(list))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn launch_app(app: tauri::AppHandle, path: String) -> Result<(), String> {
    launch(&file(&app)?, path)
}
fn launch(library: &Path, path: String) -> Result<(), String> {
    if !read(library)?.contains(&path) || !ready(&path) {
        return Err("App unavailable. Locate the program again.".into());
    }
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<_>>();
    let dir = wide(Path::new(&path).parent().unwrap().to_str().unwrap());
    let exe = wide(&path);
    // SAFETY: absolute local executable and working directory are NUL terminated.
    // Use the Windows shell with no arguments to retain its normal prompts.
    let status = unsafe {
        ShellExecuteW(
            std::ptr::null_mut(),
            std::ptr::null(),
            exe.as_ptr(),
            std::ptr::null(),
            dir.as_ptr(),
            1,
        )
    } as isize;
    if status <= 32 {
        return Err("Windows could not open this app. Check its location and permissions.".into());
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "compiles and launches a local Windows test program"]
    fn launch_saved_program() {
        let dir = tempfile::tempdir().unwrap();
        let source = dir.path().join("fixture.rs");
        fs::write(
            &source,
            r#"#![windows_subsystem="windows"]
        fn main(){std::fs::write("launch-confirmed",b"ok").unwrap();}"#,
        )
        .unwrap();
        let exe = dir.path().join("Hatch test app.exe");
        let status = std::process::Command::new("rustc")
            .arg(source)
            .arg("-o")
            .arg(&exe)
            .status()
            .unwrap();
        assert!(status.success());
        let library = dir.path().join("apps.json");
        let path = exe.display().to_string();
        assert!(launch(&library, path.clone()).is_err());
        write(&library, std::slice::from_ref(&path)).unwrap();
        launch(&library, path).unwrap();
        for _ in 0..100 {
            std::thread::sleep(std::time::Duration::from_millis(50));
            if fs::read(dir.path().join("launch-confirmed")).is_ok_and(|s| s == b"ok") {
                return;
            }
        }
        panic!("The test app did not start in its folder");
    }
    #[test]
    fn only_local_executables() {
        assert!(valid(r"C:\Program Files\Example\Editor.exe"));
        for path in [
            r"\\server\app.exe",
            r"C:\a.bat",
            r"app.exe",
            r"C:\foo\..\app.exe",
            r"C:\app.exe --arg",
            r"C:\a:app.exe",
            r"https://example.org/app.exe",
        ] {
            assert!(!valid(path))
        }
    }
    #[test]
    fn saved_apps_repair_and_forget_without_deleting() {
        let root = tempfile::tempdir().unwrap();
        let path = root.path().join("apps.json");
        let mut list = read(&path).unwrap();
        let exe = root.path().join("Sample app.exe");
        fs::write(&exe, b"fixture").unwrap();
        let a = exe.display().to_string();
        assert!(update(&mut list, &[], None, Some(a.clone())).is_err());
        let options = vec![a.clone()];
        update(&mut list, &options, None, Some(a.clone())).unwrap();
        assert!(update(&mut list, &options, None, Some(a.clone())).is_err());
        write(&path, &list).unwrap();
        assert_eq!(read(&path).unwrap(), list);
        let other = root.path().join("Moved.exe");
        fs::rename(exe, &other).unwrap();
        assert_eq!(describe(list.clone())[0]["ready"], false);
        let b = other.display().to_string();
        update(
            &mut list,
            std::slice::from_ref(&b),
            Some(a),
            Some(b.clone()),
        )
        .unwrap();
        write(&path, &list).unwrap();
        assert_eq!(describe(read(&path).unwrap())[0]["ready"], true);
        update(&mut list, &[], Some(b), None).unwrap();
        write(&path, &list).unwrap();
        assert!(read(&path).unwrap().is_empty());
        assert!(other.exists());
    }
    #[test]
    fn registered_results_are_unique_local_programs() {
        let list = registered();
        for (i, p) in list.iter().enumerate() {
            assert!(valid(p));
            assert_eq!(index(&list, p), Some(i))
        }
    }
}
