use reqwest::{redirect::Policy, Client, Url};
use sha2::{Digest, Sha256};
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::{ipc::Channel, Manager, State};
use tokio::sync::watch;

#[derive(Default)]
pub struct Downloads {
    active: Mutex<Option<watch::Sender<bool>>>,
    folder: Mutex<Option<PathBuf>>,
    latest: Mutex<Option<(PathBuf, [u8; 32])>>,
}

#[tauri::command]
pub fn cancel_download(state: State<Downloads>) {
    if let Some(sender) = state.active.lock().unwrap().as_ref() {
        let _ = sender.send(true);
    }
}

#[tauri::command]
pub fn show_download(state: State<Downloads>) -> Result<(), String> {
    let folder = state
        .folder
        .lock()
        .unwrap()
        .clone()
        .filter(|p| p.is_dir())
        .ok_or("Download folder unavailable.")?;
    let windows = std::env::var_os("SystemRoot").ok_or("Windows folder unavailable")?;
    std::process::Command::new(PathBuf::from(windows).join("explorer.exe"))
        .arg(folder)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

pub(crate) fn allowed(url: &Url) -> bool {
    url.scheme() == "https"
        && url.port().is_none()
        && matches!(
            url.host_str(),
            Some(
                "github.com"
                    | "release-assets.githubusercontent.com"
                    | "objects.githubusercontent.com"
            )
        )
}

impl Downloads {
    pub fn busy(&self) -> bool {
        self.active.lock().unwrap().is_some()
    }
}

fn checksum(digest: Option<&str>) -> Result<Option<String>, String> {
    digest
        .map(|s| {
            s.strip_prefix("sha256:")
                .filter(|hex| hex.len() == 64 && hex.bytes().all(|b| b.is_ascii_hexdigit()))
                .map(str::to_ascii_lowercase)
                .ok_or_else(|| "Unsupported GitHub checksum. Check the release page.".into())
        })
        .transpose()
}

fn disk(e: std::io::Error) -> String {
    format!("Could not save in Downloads. {e}")
}
struct Pending {
    out: fs::File,
    directory: tempfile::TempDir,
    hash: Sha256,
    received: u64,
    expected: u64,
}

impl Pending {
    fn new(root: &Path, expected: u64) -> Result<Self, String> {
        let directory = tempfile::Builder::new()
            .prefix("Hatch-")
            .tempdir_in(root)
            .map_err(disk)?;
        let out = fs::File::create_new(directory.path().join("download.part")).map_err(disk)?;
        Ok(Self {
            out,
            directory,
            hash: Sha256::new(),
            received: 0,
            expected,
        })
    }
    fn push(&mut self, data: &[u8]) -> Result<(), String> {
        if data.len() as u64 > self.expected - self.received {
            return Err("File exceeds the size GitHub reported.".into());
        }
        self.out.write_all(data).map_err(disk)?;
        self.hash.update(data);
        self.received += data.len() as u64;
        Ok(())
    }
    fn finish(self, file: &str, digest: Option<String>) -> Result<(PathBuf, [u8; 32]), String> {
        if self.received != self.expected {
            return Err("Download incomplete. Please retry.".into());
        }
        let hash: [u8; 32] = self.hash.finalize().into();
        if let Some(expected) = digest {
            let mut actual = String::new();
            for byte in hash {
                use std::fmt::Write;
                write!(actual, "{byte:02x}").unwrap();
            }
            if expected != actual {
                return Err("GitHub checksum mismatch. The download was discarded.".into());
            }
        }
        self.out.sync_all().map_err(disk)?;
        drop(self.out);
        let path = self.directory.path();
        // Keep Windows' Internet zone protections, including for unsigned installers.
        fs::write(
            path.join("download.part:Zone.Identifier"),
            b"[ZoneTransfer]\r\nZoneId=3\r\n",
        )
        .map_err(disk)?;
        fs::rename(path.join("download.part"), path.join(file)).map_err(disk)?;
        Ok((self.directory.keep(), hash))
    }
}

async fn transfer(
    root: PathBuf,
    url: String,
    file: &str,
    size: u64,
    digest: Option<String>,
    progress: Channel<u64>,
) -> Result<(PathBuf, [u8; 32]), String> {
    let client = Client::builder()
        .https_only(true)
        .user_agent("Hatch-Desktop")
        .connect_timeout(Duration::from_secs(15))
        .read_timeout(Duration::from_secs(30))
        .redirect(Policy::custom(|a| {
            if a.previous().len() < 5 && allowed(a.url()) {
                a.follow()
            } else {
                a.stop()
            }
        }))
        .build()
        .map_err(|_| "Could not initialize downloads.")?;
    let mut response = client
        .get(url)
        .send()
        .await
        .map_err(|_| "Could not reach GitHub. Check your connection and try again.")?;
    if response.status() != reqwest::StatusCode::OK
        || response.content_length().is_some_and(|n| n != size)
    {
        return Err("The release file is unavailable or changed. Refresh the preview.".into());
    }
    let mut pending = Pending::new(&root, size)?;
    let mut last = Instant::now();
    while let Some(data) = response
        .chunk()
        .await
        .map_err(|_| "Download interrupted. Please retry.")?
    {
        pending.push(&data)?;
        if last.elapsed() >= Duration::from_millis(100) || pending.received == size {
            progress
                .send(pending.received)
                .map_err(|_| "Download window closed.")?;
            last = Instant::now();
        }
    }
    pending.finish(file, digest)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn save_release(
    app: tauri::AppHandle,
    state: State<'_, Downloads>,
    slug: String,
    tag: String,
    file: String,
    size: u64,
    digest: Option<String>,
    progress: Channel<u64>,
) -> Result<String, String> {
    let url = super::release_url(&slug, &tag, &file)?;
    if size == 0 || size > 4 * 1024 * 1024 * 1024 {
        return Err("Choose a file up to 4 GiB or download in your browser.".into());
    }
    let hash = checksum(digest.as_deref())?;
    let root = app
        .path()
        .download_dir()
        .map_err(|_| "Downloads folder unavailable.")?;
    let (tx, mut rx) = watch::channel(false);
    {
        let mut active = state.active.lock().unwrap();
        if active.is_some() {
            return Err("A download is already running.".into());
        }
        *active = Some(tx);
    }
    let result = tokio::select! {
    biased;
    _=rx.changed()=>Err("Download cancelled.".into()),
    r=transfer(root,url,&file,size,hash,progress)=>r,
    };
    state.active.lock().unwrap().take();
    let (folder, hash) = result?;
    *state.latest.lock().unwrap() = Some((folder.join(&file), hash));
    let path = folder.join(file).display().to_string();
    *state.folder.lock().unwrap() = Some(folder);
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn verified_file_keeps_zone_and_contents() {
        let root = tempfile::tempdir().unwrap();
        let mut p = Pending::new(root.path(), 3).unwrap();
        p.push(b"a").unwrap();
        p.push(b"bc").unwrap();
        let hash = checksum(Some(
            "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        ))
        .unwrap();
        let (folder, _) = p.finish("sample.zip", hash).unwrap();
        assert_eq!(fs::read(folder.join("sample.zip")).unwrap(), b"abc");
        assert!(
            fs::read_to_string(folder.join("sample.zip:Zone.Identifier"))
                .unwrap()
                .contains("ZoneId=3")
        );
    }
    #[test]
    fn failed_or_cancelled_transfers_leave_no_files() {
        let root = tempfile::tempdir().unwrap();
        let pending = || Pending::new(root.path(), 3).unwrap();
        let mut p = pending();
        p.push(b"x").unwrap();
        drop(p);
        assert!(pending().push(b"1234").is_err());
        assert!(pending().finish("sample.zip", None).is_err());
        let mut p = pending();
        p.push(b"abc").unwrap();
        assert!(p.finish("sample.zip", Some("0".repeat(64))).is_err());
        assert_eq!(fs::read_dir(root.path()).unwrap().count(), 0);
    }
    #[test]
    fn restrict_redirects_and_hashes() {
        for url in [
            "https://github.com.evil.test/file",
            "http://github.com/file",
            "https://example.org/",
        ] {
            assert!(!allowed(&url.parse().unwrap()));
        }
        assert!(allowed(
            &"https://release-assets.githubusercontent.com/file"
                .parse()
                .unwrap()
        ));
        assert!(checksum(Some("sha256:123")).is_err());
        assert_eq!(checksum(None).unwrap(), None);
    }
}

fn latest(state: &Downloads, path: &str) -> Result<(PathBuf, [u8; 32]), String> {
    state
        .latest
        .lock()
        .unwrap()
        .clone()
        .filter(|(p, _)| p.to_str() == Some(path))
        .ok_or_else(|| "Save this file again to continue.".into())
}

#[tauri::command]
pub async fn download_publisher(
    state: State<'_, Downloads>,
    path: String,
) -> Result<Option<String>, String> {
    let (saved, hash) = latest(&state, &path)?;
    tauri::async_runtime::spawn_blocking(move || {
        let file = crate::portable::verified(&saved, hash)?;
        crate::publisher::check(&saved, &file)
    })
    .await
    .map_err(|_| "Could not check this file.")?
}

#[tauri::command]
pub async fn prepare_download(
    app: tauri::AppHandle,
    slug: String,
    state: State<'_, Downloads>,
    library: State<'_, crate::apps::Library>,
    path: String,
    action: String,
) -> Result<serde_json::Value, String> {
    let (saved, hash) = latest(&state, &path)?;
    let copied = matches!(action.as_str(), "extract" | "portable");
    let original = saved.clone();
    let (folder, programs) = tauri::async_runtime::spawn_blocking(move || {
        let file = crate::portable::verified(&saved, hash)?;
        let ext = saved
            .extension()
            .and_then(|x| x.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if matches!(ext.as_str(), "exe" | "msi") {
            crate::publisher::check(&saved, &file)?;
        }
        let root = saved.parent().ok_or("Download folder unavailable.")?;
        let url = format!("https://github.com/{slug}");
        let (_, name) = crate::github::repository(&url)?;
        match (action.as_str(), ext.as_str()) {
            ("extract", "zip") => {
                crate::portable::extract(file, &crate::storage::apps(&app)?, name)
            }
            ("setup", "exe" | "msi") => {
                crate::apps::shell_open(&path)?;
                Ok((root.to_owned(), vec![]))
            }
            ("portable", "exe") => {
                crate::storage::copy_program(file, &saved, &crate::storage::apps(&app)?, name, hash)
            }
            _ => Err("Unsupported download action.".into()),
        }
    })
    .await
    .map_err(|_| "Unable to prepare this download.")??;
    library.allow_downloads(&programs);
    if copied {
        crate::storage::record_copy(&original, &folder, hash);
    }
    Ok(serde_json::json!({"folder":folder,"programs":programs}))
}
