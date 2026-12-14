use super::*;
#[cfg(test)]
mod tests;
use crate::{apps as library, portable};
use serde_json::{json, Value};

use std::{
    io::Write,
    os::windows::{
        ffi::OsStrExt,
        fs::{MetadataExt, OpenOptionsExt},
    },
    sync::Mutex,
};
use windows_sys::Win32::{Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT, UI::Shell::*};

const CHANGED: &str = "The files changed or are in use. Close the app and refresh Storage.";
const RECEIPT: &str = ".hatch-copy.json";
const LIMIT: u64 = 2 << 30;
static OPERATION: Mutex<()> = Mutex::new(());

pub(crate) fn busy() -> bool {
    OPERATION.try_lock().is_err()
}

fn plain(path: &Path) -> Option<fs::Metadata> {
    path.symlink_metadata()
        .ok()
        .filter(|m| m.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT == 0)
}
fn folder(path: &Path) -> bool {
    plain(path).is_some_and(|m| m.is_dir())
}
fn regular(path: &Path) -> bool {
    plain(path).is_some_and(|m| m.is_file())
}
fn hatch_dir(path: &Path, prefix: &str) -> bool {
    path.file_name()
        .and_then(|n| n.to_str())
        .and_then(|n| n.strip_prefix(prefix))
        .is_some_and(|id| id.len() == 6 && id.bytes().all(|b| b.is_ascii_alphanumeric()))
        && folder(path)
}
fn one_name(name: &str) -> bool {
    portable::safe(name) && !name.contains('/')
}

#[derive(Default)]
struct Usage {
    bytes: u64,
    files: usize,
    partial: bool,
    seen: usize,
}
impl Usage {
    fn count(&mut self, path: &Path, depth: usize) {
        if depth > 64 || self.seen >= 100_000 {
            self.partial = true;
            return;
        }
        self.seen += 1;
        let Some(meta) = plain(path) else {
            self.partial = true;
            return;
        };
        if meta.is_file() {
            self.files += 1;
            self.bytes = self.bytes.saturating_add(meta.len());
            return;
        }
        let Ok(entries) = fs::read_dir(path) else {
            self.partial = true;
            return;
        };
        for entry in entries {
            if self.seen >= 100_000 {
                self.partial = true;
                break;
            }
            match entry {
                Ok(e) => self.count(&e.path(), depth + 1),
                Err(_) => self.partial = true,
            }
        }
    }
}
fn usage(path: &Path) -> Value {
    let mut total = Usage::default();
    if !matches!(path.try_exists(), Ok(false)) {
        total.count(path, 0)
    }
    json!({"bytes":total.bytes,"files":total.files,"partial":total.partial})
}

fn breakdown(path: &Path) -> Value {
    let mut total = Usage::default();
    let mut rows = Vec::new();
    if folder(path) {
        if let Ok(entries) = fs::read_dir(path) {
            for entry in entries {
                if total.seen >= 100_000 {
                    total.partial = true;
                    break;
                }
                let Ok(entry) = entry else {
                    total.partial = true;
                    continue;
                };
                let before = total.bytes;
                let dir = entry.path();
                total.count(&dir, 1);
                if folder(&dir) && total.bytes > before {
                    rows.push((
                        total.bytes - before,
                        entry.file_name().to_string_lossy().into_owned(),
                    ));
                }
            }
        } else {
            total.partial = true
        }
    } else if !matches!(path.try_exists(), Ok(false)) {
        total.partial = true
    }
    rows.sort_unstable_by_key(|row| std::cmp::Reverse(row.0));
    rows.truncate(5);
    json!({"bytes":total.bytes,"files":total.files,"partial":total.partial,"largest":rows})
}

fn folder_to_open(base: &Path, projects: bool, name: &str) -> Result<PathBuf, String> {
    if !one_name(name) {
        return Err(CHANGED.into());
    }
    let root = base.join("Hatch");
    let category = root.join(if projects { "Projects" } else { "Apps" });
    let path = category.join(name);
    if !folder(&root) || !folder(&category) || !folder(&path) {
        return Err(CHANGED.into());
    }
    Ok(path)
}

#[tauri::command]
pub fn inspect_folder(app: tauri::AppHandle, projects: bool, name: String) -> Result<(), String> {
    super::open(folder_to_open(&documents(&app)?, projects, &name)?)
}

// Record only copies made by Hatch. Never infer cleanup eligibility from a filename alone.
pub(crate) fn record_copy(source: &Path, copy: &Path, hash: [u8; 32]) {
    let (Some(root), Some(name), Some(dest)) =
        (source.parent(), source.file_name(), copy.file_name())
    else {
        return;
    };
    if let Ok(mut file) = File::create_new(root.join(RECEIPT)) {
        let _ = serde_json::to_writer(
            &mut file,
            &(name.to_string_lossy(), dest.to_string_lossy(), hash),
        );
    }
}

struct Candidate {
    path: PathBuf,
    hash: [u8; 32],
    bytes: u64,
}
fn candidate(root: &Path, apps: &Path, saved: &[String]) -> Option<Candidate> {
    if !hatch_dir(root, "Hatch-") || !folder(apps) {
        return None;
    }
    let receipt = root.join(RECEIPT);
    let metadata = plain(&receipt)?;
    if !metadata.is_file() || metadata.len() > 4096 {
        return None;
    }
    let (name, dest, hash): (String, String, [u8; 32]) =
        serde_json::from_slice(&fs::read(receipt).ok()?).ok()?;
    if !one_name(&name) || !one_name(&dest) {
        return None;
    }
    let path = root.join(name);
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    let copy = apps.join(dest);
    if !matches!(ext.as_str(), "zip" | "exe") || !folder(&copy) || !regular(&path) {
        return None;
    }
    let root_key = root.to_string_lossy().to_lowercase();
    if saved.iter().any(|p| {
        Path::new(p).ancestors().any(|ancestor| {
            ancestor.to_string_lossy().replace('/', "\\").to_lowercase()
                == root_key.replace('/', "\\")
        })
    }) {
        return None;
    }
    if !saved
        .iter()
        .any(|p| Path::new(p).starts_with(&copy) && regular(Path::new(p)))
    {
        return None;
    }
    let bytes = plain(&path)?.len();
    Some(Candidate { path, hash, bytes })
}

fn legacy_root(downloads: &Path, path: &Path) -> Option<PathBuf> {
    let relative = path.strip_prefix(downloads).ok()?;
    if !relative
        .components()
        .all(|c| matches!(c, std::path::Component::Normal(_)))
        || !path.extension()?.eq_ignore_ascii_case("exe")
    {
        return None;
    }
    let mut parts = relative.components();
    let root = downloads.join(parts.next()?);
    if !hatch_dir(&root, "Hatch-") || !regular(path) || root.join(RECEIPT).exists() {
        return None;
    }
    let second = root.join(parts.next()?);
    if second == path {
        return Some(root);
    }
    if !hatch_dir(&second, "Hatch-App-") {
        return None;
    }
    let mut dir = second.clone();
    for part in parts {
        dir.push(part);
        if dir != path && !folder(&dir) {
            return None;
        }
    }
    Some(second)
}
fn report(base: &Path, downloads: &Path, saved: &[String]) -> Value {
    let root = base.join("Hatch");
    let apps = root.join("Apps");
    let mut clean = vec![];
    let mut migrate = vec![];
    let can_scan = folder(&root);
    if let Some(entries) = can_scan.then(|| fs::read_dir(downloads).ok()).flatten() {
        for entry in entries.flatten() {
            if let Some(c) = candidate(&entry.path(), &apps, saved) {
                clean.push(json!({"path":c.path,"name":c.path.file_name().unwrap().to_string_lossy(),"bytes":c.bytes,"hash":c.hash}));
            }
        }
    }
    for path in saved {
        if let Some(dir) = legacy_root(downloads, Path::new(path)) {
            let size = usage(&dir);
            if size["partial"] == false && size["bytes"].as_u64().unwrap_or(u64::MAX) <= LIMIT {
                migrate.push(json!({"path":path,"bytes":size["bytes"],"files":size["files"]}));
            }
        }
    }
    let measure = |name: &str| {
        if can_scan {
            breakdown(&root.join(name))
        } else {
            json!({"bytes":0,"files":0,"partial":root.exists()})
        }
    };
    json!({"apps":measure("Apps"),"projects":measure("Projects"),"clean":clean,"migrate":migrate})
}

#[tauri::command]
pub async fn storage_report(app: tauri::AppHandle) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let saved = library::read(&library::file(&app)?)?;
        Ok(report(
            &documents(&app)?,
            &app.path().download_dir().map_err(|_| UNAVAILABLE)?,
            &saved,
        ))
    })
    .await
    .map_err(|_| UNAVAILABLE)?
}

fn copy_tree(
    from: &Path,
    to: &Path,
    depth: u32,
    remaining: &mut u64,
    count: &mut usize,
) -> io::Result<()> {
    use std::io::Read;
    if depth > 32 || !folder(from) {
        return Err(io::Error::other(CHANGED));
    }
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        *count += 1;
        let name = entry.file_name();
        if *count > 10000 || !name.to_str().is_some_and(one_name) {
            return Err(io::Error::other(CHANGED));
        }
        let src = entry.path();
        let dst = to.join(name);
        let meta = plain(&src).ok_or_else(|| io::Error::other(CHANGED))?;
        if meta.is_dir() {
            fs::create_dir(&dst)?;
            copy_tree(&src, &dst, depth + 1, remaining, count)?;
        } else {
            if !meta.is_file() || meta.len() > *remaining {
                return Err(io::Error::other(CHANGED));
            }
            let input = File::options().read(true).share_mode(1).open(&src)?;
            let mut output = File::create_new(&dst)?;
            fs::write(
                format!("{}:Zone.Identifier", dst.display()),
                b"[ZoneTransfer]\r\nZoneId=3\r\n",
            )?;
            let copied = io::copy(&mut input.take(meta.len() + 1), &mut output)?;
            if copied != meta.len() {
                return Err(io::Error::other(CHANGED));
            }
            *remaining -= copied;
            output.flush()?;
        }
    }
    Ok(())
}

fn migrate(
    state: &library::Library,
    index: &Path,
    downloads: &Path,
    apps: &Path,
    path: String,
) -> Result<String, String> {
    let saved = library::read(index)?;
    if !saved.contains(&path) {
        return Err(CHANGED.into());
    }
    let source = Path::new(&path);
    let root = legacy_root(downloads, source).ok_or(CHANGED)?;
    let stem = source
        .file_stem()
        .and_then(|s| s.to_str())
        .filter(|s| one_name(s))
        .ok_or(CHANGED)?;
    let dir = tempfile::Builder::new()
        .prefix(&format!("{stem}-"))
        .tempdir_in(apps)
        .map_err(|_| UNAVAILABLE)?;
    let mut remaining = LIMIT;
    copy_tree(&root, dir.path(), 0, &mut remaining, &mut 0).map_err(|_| CHANGED)?;
    let mut target = dir.path().to_owned();
    target.extend(
        source
            .strip_prefix(&root)
            .map_err(|_| CHANGED)?
            .components(),
    );
    let new = target.to_str().ok_or(CHANGED)?.to_owned();
    state.allow_downloads(std::slice::from_ref(&new));
    library::edit_saved(state, index, Some(path), Some(new.clone()), false)?;
    let _ = dir.keep();
    Ok(new)
}

struct Migration {
    original: String,
    copy: String,
    digest: [u8; 32],
}
#[derive(Default)]
pub struct RecentCopy(Mutex<Option<Migration>>);

fn digest(path: &Path) -> Result<[u8; 32], String> {
    use sha2::{Digest, Sha256};
    let mut file = File::options()
        .read(true)
        .share_mode(1)
        .open(path)
        .map_err(|_| CHANGED)?;
    let mut hash = Sha256::new();
    use std::io::Read;
    let mut buf = [0; 65536];
    loop {
        let n = file.read(&mut buf).map_err(|_| CHANGED)?;
        if n == 0 {
            break;
        }
        hash.update(&buf[..n]);
    }
    Ok(hash.finalize().into())
}

fn restore(
    state: &library::Library,
    index: &Path,
    downloads: &Path,
    last: &Migration,
    copy: &str,
) -> Result<String, String> {
    let old = Path::new(&last.original);
    if copy != last.copy || legacy_root(downloads, old).is_none() || digest(old)? != last.digest {
        return Err(
            "The original app is missing or changed. Your Library still uses the copy.".into(),
        );
    }
    state.allow_downloads(std::slice::from_ref(&last.original));
    library::edit_saved(
        state,
        index,
        Some(last.copy.clone()),
        Some(last.original.clone()),
        false,
    )?;
    Ok(last.original.clone())
}

#[tauri::command]
pub async fn restore_saved_app(app: tauri::AppHandle, path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _lock = OPERATION.try_lock().map_err(|_| CHANGED)?;
        let state = app.state::<RecentCopy>();
        let mut recent = state.0.lock().unwrap();
        let old = restore(
            &app.state::<library::Library>(),
            &library::file(&app)?,
            &app.path().download_dir().map_err(|_| UNAVAILABLE)?,
            recent.as_ref().ok_or(CHANGED)?,
            &path,
        )?;
        recent.take();
        Ok(old)
    })
    .await
    .map_err(|_| CHANGED)?
}

#[tauri::command]
pub async fn copy_saved_app(app: tauri::AppHandle, path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _lock = OPERATION.try_lock().map_err(|_| CHANGED)?;
        let index = library::file(&app)?;
        let downloads = app.path().download_dir().map_err(|_| UNAVAILABLE)?;
        if !library::read(&index)?.contains(&path)
            || legacy_root(&downloads, Path::new(&path)).is_none()
        {
            return Err(CHANGED.into());
        }
        let hash = digest(Path::new(&path))?;
        let copy = migrate(
            &app.state::<library::Library>(),
            &index,
            &downloads,
            &apps(&app)?,
            path.clone(),
        )?;
        *app.state::<RecentCopy>().0.lock().unwrap() = Some(Migration {
            original: path,
            copy: copy.clone(),
            digest: hash,
        });
        Ok(copy)
    })
    .await
    .map_err(|_| CHANGED)?
}

fn validate(
    downloads: &Path,
    apps: &Path,
    saved: &[String],
    path: &Path,
    hash: [u8; 32],
) -> Result<(), String> {
    let root = path.parent().ok_or(CHANGED)?;
    if root.parent() != Some(downloads) || !folder(apps.parent().ok_or(CHANGED)?) {
        return Err(CHANGED.into());
    }
    let c = candidate(root, apps, saved).ok_or(CHANGED)?;
    if c.path != path || c.hash != hash {
        return Err(CHANGED.into());
    }
    portable::verified(path, hash)?;
    Ok(())
}

#[tauri::command]
pub async fn clean_download(
    app: tauri::AppHandle,
    path: PathBuf,
    hash: [u8; 32],
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _lock = OPERATION.try_lock().map_err(|_| CHANGED)?;
        let saved = library::read(&library::file(&app)?)?;
        validate(
            &app.path().download_dir().map_err(|_| UNAVAILABLE)?,
            &documents(&app)?.join("Hatch/Apps"),
            &saved,
            &path,
            hash,
        )?;
        let wide: Vec<u16> = path.as_os_str().encode_wide().chain([0, 0]).collect();
        let mut operation = SHFILEOPSTRUCTW {
            wFunc: FO_DELETE,
            pFrom: wide.as_ptr(),
            fFlags: (FOF_ALLOWUNDO | FOF_WANTNUKEWARNING | FOF_FILESONLY) as u16,
            ..Default::default()
        };
        // Windows handles confirmation and warns when the Recycle Bin is unavailable.
        if unsafe { SHFileOperationW(&mut operation) } != 0
            || operation.fAnyOperationsAborted != 0
            || path.exists()
        {
            return Err("Cleanup cancelled or the file is still in use.".into());
        }
        Ok(())
    })
    .await
    .map_err(|_| CHANGED)?
}
