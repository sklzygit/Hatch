use crate::{downloads, terminal, workspace};
use reqwest::{redirect::Policy, Client};
use std::{path::Path, time::Duration};
use tauri::{AppHandle, State};
use tauri_plugin_updater::{Update, UpdaterExt};
use winreg::{enums::HKEY_CURRENT_USER, RegKey};

#[derive(Default)]
pub struct Pending(tokio::sync::Mutex<Option<(Update, Vec<u8>)>>);

const FAILED: &str = "Couldn’t download the update. Check your connection and try again.";
const UNVERIFIED: &str = "Hatch couldn’t verify this update. Nothing was installed.";
const NEWER: &str = "Check again for a newer version of Hatch.";

fn installed() -> bool {
    if cfg!(feature = "store") {
        return false;
    }
    let Ok(exe) = std::env::current_exe() else {
        return false;
    };
    let Ok(key) = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\Hatch")
    else {
        return false;
    };
    let Ok(location) = key.get_value::<String, _>("InstallLocation") else {
        return false;
    };
    is_target(&exe, &location)
}
fn is_target(exe: &Path, location: &str) -> bool {
    let expected = Path::new(location.trim_matches('"')).join("hatchdesk-desktop.exe");
    expected.is_absolute() && exe.as_os_str().eq_ignore_ascii_case(expected.as_os_str())
}

fn numbers(version: &str) -> Option<[u32; 3]> {
    let mut parts = version.split('.');
    let mut result = [0; 3];
    for n in &mut result {
        let s = parts.next()?;
        *n = s.parse().ok()?;
        if n.to_string() != s {
            return None;
        }
    }
    parts.next().is_none().then_some(result)
}

fn asset(version: &str, current: &str) -> Result<String, String> {
    if numbers(version).ok_or(NEWER)? <= numbers(current).ok_or(NEWER)? {
        return Err(NEWER.into());
    }
    Ok(format!(
        "https://github.com/sklzygit/Hatch/releases/download/v{version}/Hatch-Setup-x64.exe"
    ))
}

async fn fetch(client: &Client, url: &str, limit: usize) -> Result<Vec<u8>, String> {
    let mut response = client.get(url).send().await.map_err(|_| FAILED)?;
    if !response.status().is_success() {
        return Err(FAILED.into());
    }
    if response.content_length().unwrap_or(0) > limit as u64 {
        return Err(UNVERIFIED.into());
    }
    let mut data = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|_| FAILED)? {
        if chunk.len() > limit - data.len() {
            return Err(UNVERIFIED.into());
        }
        data.extend_from_slice(&chunk);
    }
    Ok(data)
}

// The renderer supplies only a stable version. URLs, key and verified bytes stay native.
#[tauri::command]
pub async fn prepare_hatch_update(
    app: AppHandle,
    pending: State<'_, Pending>,
    version: String,
) -> Result<bool, String> {
    let url = asset(&version, env!("CARGO_PKG_VERSION"))?;
    if !installed() {
        return Ok(false);
    }
    let mut slot = pending
        .0
        .try_lock()
        .map_err(|_| "An update is already downloading.")?;
    if slot.as_ref().is_some_and(|(u, _)| u.version == version) {
        return Ok(true);
    }
    let client = Client::builder()
        .user_agent("Hatch-Updater")
        .https_only(true)
        .timeout(Duration::from_secs(120))
        .redirect(Policy::custom(|a| {
            if a.previous().len() < 5 && downloads::allowed(a.url()) {
                a.follow()
            } else {
                a.stop()
            }
        }))
        .build()
        .map_err(|_| FAILED)?;
    let signature = fetch(&client, &format!("{url}.sig"), 4096).await?;
    let signature = std::str::from_utf8(&signature)
        .map_err(|_| UNVERIFIED)?
        .trim();
    // restore_update requires the version in the signed trusted comment to match.
    let update = app
        .updater_builder()
        .endpoints(vec![url.parse().map_err(|_| UNVERIFIED)?])
        .map_err(|_| UNVERIFIED)?
        .restart_after_install(true)
        .build()
        .map_err(|_| UNVERIFIED)?
        .restore_update(serde_json::json!({"version":version,"url":url,"signature":signature}))
        .map_err(|_| UNVERIFIED)?
        .ok_or(NEWER)?;
    let bytes = fetch(&client, &url, 128 * 1024 * 1024).await?;
    update.verify(&bytes).map_err(|_| UNVERIFIED)?;
    *slot = Some((update, bytes));
    Ok(true)
}

#[tauri::command]
pub async fn install_hatch_update(
    pending: State<'_, Pending>,
    workspace: State<'_, workspace::Workspace>,
    terminal: State<'_, terminal::Terminal>,
    downloads: State<'_, downloads::Downloads>,
    version: String,
) -> Result<(), String> {
    let slot = pending
        .0
        .try_lock()
        .map_err(|_| "Wait for the download to finish.")?;
    let (update, bytes) = slot
        .as_ref()
        .filter(|(u, _)| u.version == version && installed())
        .ok_or(NEWER)?;
    if !workspace.tray_items().is_empty() {
        return Err("Stop your projects in Running before restarting Hatch.".into());
    }
    if terminal.busy() {
        return Err("Close the project terminal before restarting Hatch.".into());
    }
    if crate::storage::busy() {
        return Err("Wait for the storage operation to finish before restarting Hatch.".into());
    }
    if downloads.busy() {
        return Err("Wait for your download to finish before restarting Hatch.".into());
    }
    // install re-verifies the package and starts NSIS in passive update mode.
    update
        .install(bytes)
        .map_err(|_| "Couldn’t start the update. Please try again.".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_newer_stable_hatch_releases() {
        for invalid in [
            "0.6.0",
            "0.5.9",
            "0.7.0-beta",
            "1.0.0/other",
            "v1.0.0",
            "1.2",
            "1.02.3",
            "+1.2.3",
            "1.2.3.4",
        ] {
            assert!(asset(invalid, "0.6.0").is_err());
        }
        assert_eq!(
            asset("0.10.0", "0.9.0").unwrap(),
            "https://github.com/sklzygit/Hatch/releases/download/v0.10.0/Hatch-Setup-x64.exe"
        );
    }
    #[test]
    fn portable_copies_cannot_replace_an_install() {
        assert!(is_target(
            Path::new(r"C:\Hatch\hatchdesk-desktop.exe"),
            r#""c:\Hatch""#
        ));
        assert!(!is_target(Path::new(r"C:\Portable\Hatch.exe"), r"C:\Hatch"));
        assert!(!is_target(
            Path::new(r"C:\Other\hatchdesk-desktop.exe"),
            r"C:\Hatch"
        ));
    }
}
