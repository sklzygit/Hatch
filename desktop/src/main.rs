#![windows_subsystem = "windows"]
mod github;
mod install;
#[tauri::command]
async fn scan(path: String) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || hatchdesk::scan(std::path::Path::new(&path)))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn choose() -> Result<String, String> {
    use std::os::windows::process::CommandExt;
    let out=std::process::Command::new("powershell.exe").creation_flags(0x08000000).args(["-NoProfile","-STA","-Command",r#"[Console]::OutputEncoding=[Text.Encoding]::UTF8; $f=(New-Object -ComObject Shell.Application).BrowseForFolder(0,'Choose a folder',81,0); if($f){$f.Self.Path}"#]).output().map_err(|e|e.to_string())?;
    if !out.status.success() {
        return Err("Paste the folder path instead.".into());
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().into())
}
#[tauri::command]
fn open_feedback() -> Result<(), String> {
    let windows = std::env::var_os("SystemRoot").ok_or("Windows folder unavailable")?;
    std::process::Command::new(std::path::PathBuf::from(windows).join("explorer.exe"))
        .arg("https://github.com/sklzygit/Hatch/issues/new/choose")
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            github::clone_github,
            github::start_project,
            scan,
            choose,
            open_feedback,
            install::install,
            install::cancel_install
        ])
        .run(tauri::generate_context!())
        .expect("Hatch failed to start")
}
