mod manager;
pub use manager::*;
use std::{
    fs::{self, File},
    io::{self, Seek},
    path::{Path, PathBuf},
};
use tauri::Manager;

const UNAVAILABLE:&str="Hatch couldn’t use your Documents folder. Check folder permissions or choose another location.";
fn documents(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    app.path().document_dir().map_err(|_| UNAVAILABLE.into())
}
fn ensure(base: &Path, kind: &str) -> Result<PathBuf, String> {
    let root = base.join("Hatch");
    let destination = root.join(kind);
    for path in [&root, &destination] {
        crate::portable::directory(path).map_err(|_| UNAVAILABLE)?;
    }
    Ok(destination)
}

#[tauri::command]
pub fn project_folder(app: tauri::AppHandle, create: bool) -> Result<PathBuf, String> {
    let base = documents(&app)?;
    if create {
        ensure(&base, "Projects")
    } else {
        Ok(base.join("Hatch").join("Projects"))
    }
}

pub fn apps(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    ensure(&documents(app)?, "Apps")
}

#[tauri::command]
pub fn open_hatch_folder(app: tauri::AppHandle, projects: bool) -> Result<(), String> {
    let folder = ensure(
        &documents(&app)?,
        if projects { "Projects" } else { "Apps" },
    )?;
    open(folder)
}

fn open(folder: PathBuf) -> Result<(), String> {
    let windows = std::env::var_os("SystemRoot").ok_or(UNAVAILABLE)?;
    std::process::Command::new(PathBuf::from(windows).join("explorer.exe"))
        .arg(folder)
        .spawn()
        .map(|_| ())
        .map_err(|_| UNAVAILABLE.into())
}

pub fn copy_program(
    mut file: File,
    source: &Path,
    root: &Path,
    name: &str,
    hash: [u8; 32],
) -> Result<(PathBuf, Vec<String>), String> {
    let error = "Couldn’t save this app in Documents. Check disk space and folder permissions.";
    let dir = tempfile::Builder::new()
        .prefix(&format!("{name}-"))
        .tempdir_in(root)
        .map_err(|_| error)?;
    let target = dir.path().join(source.file_name().ok_or(error)?);
    file.rewind().map_err(|_| error)?;
    let mut out = File::create_new(&target).map_err(|_| error)?;
    fs::write(
        format!("{}:Zone.Identifier", target.display()),
        b"[ZoneTransfer]\r\nZoneId=3\r\n",
    )
    .map_err(|_| error)?;
    io::copy(&mut file, &mut out).map_err(|_| error)?;
    drop(out);
    crate::portable::verified(&target, hash)?;
    let program = target.to_str().ok_or(error)?.to_owned();
    Ok((dir.keep(), vec![program]))
}

#[cfg(test)]
mod tests {
    use super::*;
    use sha2::{Digest, Sha256};
    #[test]
    fn defaults_are_separate_and_never_overwrite_existing_files() {
        let d = tempfile::tempdir().unwrap();
        let projects = ensure(d.path(), "Projects").unwrap();
        assert_eq!(projects, ensure(d.path(), "Projects").unwrap());
        let root = ensure(d.path(), "Apps").unwrap();
        let src = d.path().join("Editor.exe");
        fs::write(&src, b"demo").unwrap();
        let copy = |hash| copy_program(File::open(&src).unwrap(), &src, &root, "Editor", hash);
        assert!(copy([0; 32]).is_err());
        assert_eq!(fs::read_dir(&root).unwrap().count(), 0);
        let hash = Sha256::digest(b"demo").into();
        let (a, apps) = copy(hash).unwrap();
        let (b, _) = copy(hash).unwrap();
        assert_ne!(a, b);
        fs::remove_file(src).unwrap();
        assert!(crate::portable::verified(Path::new(&apps[0]), hash).is_ok());
        assert!(a.starts_with(root) && !a.starts_with(projects));
    }
    #[test]
    fn occupied_root_is_preserved() {
        let d = tempfile::tempdir().unwrap();
        fs::write(d.path().join("Hatch"), b"keep").unwrap();
        assert!(ensure(d.path(), "Apps").is_err());
        assert_eq!(fs::read(d.path().join("Hatch")).unwrap(), b"keep");
    }
}
