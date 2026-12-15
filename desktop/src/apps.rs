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
pub struct Library(Mutex<Vec<String>>, Mutex<Option<(usize, String)>>);

impl Library {
    pub fn allow_downloads(&self, paths: &[String]) {
        self.0.lock().unwrap().extend_from_slice(paths)
    }
}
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

fn visit_entries(branch: &str, mut visit: impl FnMut(RegKey)) {
    for hive in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
        for view in [KEY_WOW64_64KEY, KEY_WOW64_32KEY] {
            let Ok(root) = RegKey::predef(hive).open_subkey_with_flags(
                format!(r"Software\Microsoft\Windows\CurrentVersion\{branch}"),
                KEY_READ | view,
            ) else {
                continue;
            };
            for id in root.enum_keys().flatten() {
                if let Ok(key) = root.open_subkey_with_flags(id, KEY_READ | view) {
                    visit(key);
                }
            }
        }
    }
}

// Only consider existing program files, never uninstall commands or icon arguments.
fn installed_path(name: &str, icon: &str, folder: &str) -> Option<String> {
    let name = name.trim();
    if name.is_empty() {
        return None;
    }
    let icon = icon
        .rsplit_once(',')
        .filter(|(_, n)| n.trim().parse::<i32>().is_ok())
        .map_or(icon, |(p, _)| p)
        .trim()
        .trim_matches('"');
    if usable(icon) {
        return Some(icon.to_owned());
    }
    if name.contains(['/', '\\', ':', '"']) || name.len() > 180 {
        return None;
    }
    let root = Path::new(folder.trim().trim_matches('"'));
    if !root.is_absolute() || root.parent().is_none() {
        return None;
    }
    // Windows uninstall entries often omit DisplayIcon. Probe only known
    // locations here, leaving recursive discovery to an explicit folder pick.
    for sub in ["", "bin", "app", "x64", r"bin\x64", "current"] {
        let candidate = root.join(sub).join(format!("{name}.exe"));
        if let Some(path) = candidate.to_str().filter(|p| usable(p)) {
            return Some(path.to_owned());
        }
    }
    None
}

fn usable(path: &str) -> bool {
    if !valid(path) {
        return false;
    }
    let Some(stem) = Path::new(path).file_stem().and_then(|n| n.to_str()) else {
        return false;
    };
    let lower = stem.to_lowercase();
    let compact: String = lower.chars().filter(|c| c.is_alphanumeric()).collect();
    !compact.is_empty()
        && ![
            "unins",
            "setup",
            "install",
            "update",
            "helper",
            "crash",
            "msiexec",
            "uninstall",
            "installer",
            "updater",
            "crashreporter",
            "uninstaller",
            "maintenancetool",
            "repair",
            "bootstrapper",
        ]
        .iter()
        .any(|word| compact.starts_with(word) || compact.ends_with(word))
        && !lower.ends_with("-cli")
        && !lower.ends_with("_cli")
        && ready(path)
}

fn scan_folder(root: &Path) -> Result<Vec<String>, String> {
    use std::os::windows::fs::MetadataExt;
    use windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT;
    let local = matches!(root.components().next(),Some(std::path::Component::Prefix(x)) if matches!(x.kind(),std::path::Prefix::Disk(_)));
    if !local
        || !root.is_absolute()
        || root.parent().is_none()
        || root.ancestors().any(|p| {
            fs::symlink_metadata(p).map_or(true, |m| {
                m.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
            })
        })
    {
        return Err("Choose the app's own folder on this PC.".into());
    }
    let mut queue = std::collections::VecDeque::from([(root.to_owned(), 0)]);
    let mut found = Vec::new();
    let mut entries = 0;
    while let Some((dir, depth)) = queue.pop_front() {
        let Ok(files) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in files.flatten() {
            entries += 1;
            if entries > 12000 || found.len() > 60 {
                return Err(
                    "That folder contains too many files. Choose the folder named after the app."
                        .into(),
                );
            }
            let Ok(metadata) = entry.metadata() else {
                continue;
            };
            if metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
                continue;
            }
            let path = entry.path();
            if metadata.is_dir() && depth < 4 {
                if !matches!(
                    entry.file_name().to_string_lossy().to_lowercase().as_str(),
                    "node_modules" | ".git" | "__pycache__" | ".venv" | "redist"
                ) {
                    queue.push_back((path, depth + 1));
                }
            } else if metadata.is_file() {
                if let Some(p) = path.to_str().filter(|p| usable(p)) {
                    found.push(p.to_owned())
                }
            }
        }
    }
    if found.is_empty() {
        return Err(
            "No app found here. Choose another folder or select the program directly.".into(),
        );
    }
    found.sort_by_key(|p| (Path::new(p).components().count(), p.to_lowercase()));
    Ok(found)
}

#[tauri::command]
pub async fn pick_app_folder(state: State<'_, Library>) -> Result<Vec<String>, String> {
    let paths = tauri::async_runtime::spawn_blocking(|| {
        let folder = crate::choose_folder()?;
        if folder.is_empty() {
            return Ok(Vec::new());
        }
        scan_folder(Path::new(&folder))
    })
    .await
    .map_err(|e| e.to_string())??;
    state.allow_downloads(&paths);
    Ok(paths)
}

fn registered() -> Vec<String> {
    let mut found = Vec::new();
    visit_entries("App Paths", |key| {
        if let Ok(raw) = key.get_value::<String, _>("") {
            let path = raw.trim().trim_matches('"');
            if ready(path) && index(&found, path).is_none() {
                found.push(path.to_owned())
            }
        }
    });
    visit_entries("Uninstall", |key| {
        if key.get_value::<u32, _>("SystemComponent").unwrap_or(0) != 0 {
            return;
        }
        let field = |name: &str| key.get_value::<String, _>(name).unwrap_or_default();
        if let Some(path) = installed_path(
            &field("DisplayName"),
            &field("DisplayIcon"),
            &field("InstallLocation"),
        ) {
            if index(&found, &path).is_none() {
                found.push(path)
            }
        }
    });
    found
}

pub(crate) fn file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("apps.json"))
}
pub(crate) fn read(path: &Path) -> Result<Vec<String>, String> {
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
fn describe(list: Vec<String>, documents: Option<PathBuf>) -> Vec<Value> {
    let root = documents.map(|dir| dir.join("Hatch").join("Apps"));
    list.into_iter()
        .map(|path| {
            let mut item = crate::metadata::app(&path, ready(&path));
            if root
                .as_ref()
                .is_some_and(|dir| Path::new(&path).starts_with(dir))
            {
                item["inHatchFolder"] = Value::Bool(true);
            }
            item
        })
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
    let docs = app.path().document_dir().ok();
    tauri::async_runtime::spawn_blocking(move || read(&path).map(|list| describe(list, docs)))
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

pub(crate) fn edit_saved(
    state: &Library,
    path: &Path,
    old: Option<String>,
    new: Option<String>,
    restore: bool,
) -> Result<Vec<String>, String> {
    let options = state.0.lock().unwrap().clone();

    let list = {
        let mut last = state.1.lock().unwrap();
        let mut list = read(path)?;
        let removed = if restore {
            let (pos, saved) = last.as_ref().ok_or("Nothing to restore.")?;
            if new.as_ref() != Some(saved) || old.is_some() || index(&list, saved).is_some() {
                return Err("This shortcut can no longer be restored.".into());
            }
            list.insert((*pos).min(list.len()), saved.clone());
            None
        } else {
            let removed = old
                .as_ref()
                .filter(|_| new.is_none())
                .and_then(|p| index(&list, p))
                .map(|i| (i, list[i].clone()));
            update(&mut list, &options, old, new)?;
            removed
        };
        write(path, &list).map_err(|e| e.to_string())?;
        *last = removed;
        list
    };

    Ok(list)
}

fn add_batch(state: &Library, path: &Path, paths: Vec<String>) -> Result<Vec<String>, String> {
    if paths.is_empty() || paths.len() > 100 {
        return Err("Choose between 1 and 100 apps.".into());
    }
    let options = state.0.lock().unwrap().clone();
    let mut last = state.1.lock().unwrap();
    let mut list = read(path)?;
    for item in paths {
        update(&mut list, &options, None, Some(item))?;
    }
    write(path, &list).map_err(|e| e.to_string())?;
    *last = None;
    Ok(list)
}

#[tauri::command]
pub async fn add_apps(
    app: tauri::AppHandle,
    state: State<'_, Library>,
    paths: Vec<String>,
) -> Result<Vec<Value>, String> {
    let list = add_batch(&state, &file(&app)?, paths)?;
    let docs = app.path().document_dir().ok();
    tauri::async_runtime::spawn_blocking(move || describe(list, docs))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn edit_app(
    app: tauri::AppHandle,
    state: State<'_, Library>,
    old: Option<String>,
    new: Option<String>,
    restore: Option<bool>,
) -> Result<Vec<Value>, String> {
    let list = edit_saved(&state, &file(&app)?, old, new, restore.unwrap_or(false))?;
    let docs = app.path().document_dir().ok();
    tauri::async_runtime::spawn_blocking(move || describe(list, docs))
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
    shell_open(&path)
}
pub fn shell_open(path: &str) -> Result<(), String> {
    let wide = |s: &str| s.encode_utf16().chain([0]).collect::<Vec<_>>();
    let dir = wide(Path::new(path).parent().unwrap().to_str().unwrap());
    let exe = wide(path);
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
    fn batch_checks_every_app_before_writing() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("apps.json");
        let state = Library::default();
        let apps: Vec<_> = ["A.exe", "B.exe"]
            .iter()
            .map(|n| {
                let p = dir.path().join(n);
                std::fs::write(&p, b"fixture").unwrap();
                p.display().to_string()
            })
            .collect();
        write(&path, &[]).unwrap();
        state.0.lock().unwrap().push(apps[0].clone());
        assert!(add_batch(&state, &path, apps.clone()).is_err());
        assert!(add_batch(&state, &path, vec![apps[0].clone(); 2]).is_err());
        assert!(read(&path).unwrap().is_empty());
        *state.0.lock().unwrap() = apps.clone();
        assert_eq!(add_batch(&state, &path, apps.clone()).unwrap(), apps);
        assert_eq!(read(&path).unwrap(), apps);
    }
    #[test]
    fn undo_restores_only_the_last_shortcut_once_in_its_original_position() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("apps.json");
        let state = Library::default();
        let original: Vec<String> = ["First", "Second", "Third"]
            .iter()
            .map(|name| format!(r"C:\Demo\{name}.exe"))
            .collect();
        write(&path, &original).unwrap();
        let remove = |i: usize| edit_saved(&state, &path, Some(original[i].clone()), None, false);
        let undo = |i: usize| edit_saved(&state, &path, None, Some(original[i].clone()), true);
        assert!(undo(1).is_err());
        remove(0).unwrap();
        remove(1).unwrap();
        assert!(undo(0).is_err());
        assert_eq!(read(&path).unwrap(), original[2..]);
        assert_eq!(undo(1).unwrap(), original[1..]);
        assert!(undo(1).is_err());
        assert_eq!(read(&path).unwrap(), original[1..]);
    }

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
    #[ignore = "requires HATCH_TEST_MAKENSIS and rustc, runs a temporary fixture installer"]
    fn temporary_installer_lifecycle() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let app_dir = root.join("fixture");
        let exe = app_dir.join("Example.exe");
        let path = exe.display().to_string();
        let library = root.join("library.json");
        let setup = root.join("setup.exe");
        fs::write(
            root.join("setup.nsi"),
            r#"
Unicode true
Name "Hatch QA"
OutFile "setup.exe"
RequestExecutionLevel user
SilentInstall silent
SilentUnInstall silent
Section
  IfFileExists "$EXEDIR\cancel" 0 +3
  SetErrorLevel 2
  Quit
  StrCpy $INSTDIR "$EXEDIR\fixture"
  SetOutPath "$INSTDIR"
  File "Example.exe"
  WriteUninstaller "$INSTDIR\remove.exe"
SectionEnd
Section "Uninstall"
  Delete "$INSTDIR\Example.exe"
  Delete "$INSTDIR\remove.exe"
SectionEnd
"#,
        )
        .unwrap();
        for version in ["first", "upgraded"] {
            fs::write(
                root.join("app.rs"),
                format!(
                    r#"#![windows_subsystem="windows"]
fn main(){{std::fs::write("opened","{version}").unwrap();}}"#
                ),
            )
            .unwrap();
            let run = |cmd: &std::ffi::OsStr, args: &[&str]| {
                std::process::Command::new(cmd)
                    .args(args)
                    .current_dir(root)
                    .output()
                    .unwrap()
                    .status
            };
            assert!(run(
                std::ffi::OsStr::new("rustc"),
                &["app.rs", "-o", "Example.exe"]
            )
            .success());
            assert!(run(
                &std::env::var_os("HATCH_TEST_MAKENSIS").unwrap(),
                &["/V1", "setup.nsi"]
            )
            .success());
            assert!(
                crate::publisher::check(&setup, &fs::File::open(&setup).unwrap())
                    .unwrap()
                    .is_none()
            );
            if version == "first" {
                fs::write(root.join("cancel"), "").unwrap();
                assert_eq!(run(setup.as_os_str(), &[]).code(), Some(2));
                assert!(!exe.exists());
                fs::remove_file(root.join("cancel")).unwrap();
            }
            assert!(run(setup.as_os_str(), &[]).success());
            let found = installed_path("Example", "", &app_dir.display().to_string()).unwrap();
            assert_eq!(found, path);
            if version == "first" {
                let state = Library::default();
                state.allow_downloads(std::slice::from_ref(&found));
                edit_saved(&state, &library, None, Some(found), false).unwrap();
            }
            launch(&library, path.clone()).unwrap();
            for _ in 0..100 {
                std::thread::sleep(std::time::Duration::from_millis(50));
                if fs::read_to_string(app_dir.join("opened")).is_ok_and(|x| x == version) {
                    break;
                }
            }
            assert_eq!(fs::read_to_string(app_dir.join("opened")).unwrap(), version);
        }
        assert!(std::process::Command::new(app_dir.join("remove.exe"))
            .arg("/S")
            .arg(format!("_?={}", app_dir.display()))
            .current_dir(root)
            .output()
            .unwrap()
            .status
            .success());
        assert!(!exe.exists());
        assert!(launch(&library, path).is_err());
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
        assert_eq!(describe(list.clone(), None)[0]["ready"], false);
        let b = other.display().to_string();
        update(
            &mut list,
            std::slice::from_ref(&b),
            Some(a),
            Some(b.clone()),
        )
        .unwrap();
        write(&path, &list).unwrap();
        assert_eq!(describe(read(&path).unwrap(), None)[0]["ready"], true);
        update(&mut list, &[], Some(b), None).unwrap();
        write(&path, &list).unwrap();
        assert!(read(&path).unwrap().is_empty());
        assert!(other.exists());
    }
    #[test]
    fn nested_install_and_manual_folder_find_the_gui() {
        let tmp = tempfile::tempdir().unwrap();
        let root = tmp.path().join("Flameshot");
        let bin = root.join("bin");
        fs::create_dir_all(&bin).unwrap();
        for file in [
            "flameshot.exe",
            "flameshot-cli.exe",
            "Flameshot-Setup.exe",
            "unins000.exe",
            "crashreporter.exe",
            "helper.exe",
        ] {
            fs::write(bin.join(file), b"fixture").unwrap();
        }
        let expected = bin.join("flameshot.exe").to_str().unwrap().to_owned();
        assert_eq!(
            installed_path("Flameshot", "", root.to_str().unwrap())
                .unwrap()
                .to_lowercase(),
            expected.to_lowercase()
        );
        assert_eq!(scan_folder(&root).unwrap(), vec![expected]);
        fs::write(bin.join("second.exe"), b"fixture").unwrap();
        assert_eq!(scan_folder(&root).unwrap().len(), 2);
        assert!(scan_folder(Path::new(r"C:\")).is_err());
    }

    #[test]
    fn installed_programs_require_real_local_executables() {
        let tmp = tempfile::tempdir().unwrap();
        let folder = tmp.path().to_str().unwrap();
        let app = tmp.path().join("Notepad++.exe");
        fs::write(&app, b"fixture").unwrap();
        let path = app.to_str().unwrap();
        let icon = format!(r#""{path}",-1"#);
        assert_eq!(installed_path("Editor", &icon, "").as_deref(), Some(path));
        assert_eq!(
            installed_path("Notepad++", "", folder).as_deref(),
            Some(path)
        );
        for name in [
            "unins000.exe",
            "editorHelper.exe",
            "setup.exe",
            "Update.exe",
            "app.ico",
        ] {
            let bad = tmp.path().join(name);
            fs::write(&bad, b"fixture").unwrap();
            assert_eq!(
                installed_path("Editor", bad.to_str().unwrap(), folder),
                None
            );
        }
        assert_eq!(
            installed_path("Editor", &format!("{path} -remove"), folder),
            None
        );
        assert_eq!(
            installed_path("Editor", r"\\host\share\app.exe", folder),
            None
        );
    }
    #[test]
    #[ignore = "Optional read-only integration check on a Windows PC with Flameshot"]
    fn installed_flameshot_matches_registered_and_folder_scan() {
        let root = Path::new(r"C:\Program Files\Flameshot");
        let expected = root.join(r"bin\flameshot.exe");
        let path = expected.to_str().unwrap();
        let programs = registered();
        assert!(index(&programs, path).is_some());
        let selected = scan_folder(root).unwrap();
        assert_eq!(selected.len(), 1);
        assert!(index(&selected, path).is_some());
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
