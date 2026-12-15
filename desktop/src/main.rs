#![windows_subsystem = "windows"]
mod account;
mod apps;
mod discovery;
mod downloads;
mod environment;
mod git_updates;
mod github;
mod install;
mod links;
mod metadata;
mod portable;
mod publisher;
mod python_packages;
mod self_update;
mod storage;
mod terminal;
mod workspace;
#[tauri::command]
async fn select_runtime(
    path: std::path::PathBuf,
    tool: String,
    dir: Option<std::path::PathBuf>,
) -> Result<(), String> {
    hatchdesk::runtimes::choose(&path, &tool, dir)
}
#[tauri::command]
async fn scan(path: String) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = std::path::Path::new(&path);
        let mut report = install::setup_report(root)?;
        metadata::project(root, &mut report);
        report["pythonPackages"] = python_packages::describe(root);
        report["runtimes"] = serde_json::Value::Array(hatchdesk::runtimes::options(
            root,
            report["checks"].as_array().unwrap(),
        ));
        Ok(report)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn choose() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(choose_folder)
        .await
        .map_err(|e| e.to_string())?
}
fn choose_folder() -> Result<String, String> {
    use std::os::windows::process::CommandExt;
    let out=std::process::Command::new("powershell.exe").creation_flags(0x08000000).args(["-NoProfile","-STA","-Command",r#"[Console]::OutputEncoding=[Text.Encoding]::UTF8; $f=(New-Object -ComObject Shell.Application).BrowseForFolder(0,'Choose a folder',81,0); if($f){$f.Self.Path}"#]).output().map_err(|e|e.to_string())?;
    if !out.status.success() {
        return Err("Paste the folder path instead.".into());
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().into())
}
#[tauri::command]
fn open_feedback() -> Result<(), String> {
    open_project_page("https://github.com/sklzygit/Hatch/issues/new/choose")
}
#[tauri::command]
fn open_releases() -> Result<(), String> {
    open_project_page("https://github.com/sklzygit/Hatch/releases/latest")
}
#[tauri::command]
fn project_help(slug: String, releases: bool) -> Result<(), String> {
    let url = format!("https://github.com/{slug}");
    let (owner, name) = github::repository(&url)?;
    if slug != format!("{owner}/{name}") {
        return Err("Check the repository address.".into());
    }
    open_project_page(&format!(
        "{url}{}",
        if releases { "/releases" } else { "#readme" }
    ))
}

#[tauri::command]
fn host_arch() -> &'static str {
    let arch = std::env::var("PROCESSOR_ARCHITEW6432")
        .or_else(|_| std::env::var("PROCESSOR_ARCHITECTURE"))
        .unwrap_or_default();
    match arch.to_ascii_lowercase().as_str() {
        "amd64" => "x64",
        "arm64" => "arm64",
        _ => "unknown",
    }
}

fn part(s: &str, max: usize) -> bool {
    s.len() <= max
        && s.as_bytes().first().is_some_and(u8::is_ascii_alphanumeric)
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
}

fn source_url(slug: &str, tag: Option<&str>, anchor: &str) -> Result<String, String> {
    let base = format!("https://github.com/{slug}");
    let (owner, name) = github::repository(&base)?;
    if slug != format!("{owner}/{name}") {
        return Err("Check the repository address.".into());
    }
    match tag {
        Some(t) if part(t, 100) => Ok(format!("{base}/archive/refs/tags/{t}.zip")),
        None if matches!(
            anchor,
            "quick-start"
                | "quickstart"
                | "installation"
                | "install"
                | "setup"
                | "getting-started"
                | "readme"
        ) =>
        {
            Ok(format!("{base}#{anchor}"))
        }
        _ => Err("Check the source on GitHub.".into()),
    }
}
#[tauri::command]
fn source_page(slug: String, tag: Option<String>, anchor: String) -> Result<(), String> {
    open_project_page(&source_url(&slug, tag.as_deref(), &anchor)?)
}
#[test]
fn source_links_stay_on_github() {
    assert_eq!(
        source_url("owner/app", Some("v0.2.1"), "").unwrap(),
        "https://github.com/owner/app/archive/refs/tags/v0.2.1.zip"
    );
    assert_eq!(
        source_url("owner/app", None, "quick-start").unwrap(),
        "https://github.com/owner/app#quick-start"
    );
    assert!(source_url("owner/app", Some("../other"), "").is_err());
    assert!(source_url("owner/app", None, "https://other.test").is_err());
}
fn release_url(slug: &str, tag: &str, file: &str) -> Result<String, String> {
    let base = format!("https://github.com/{slug}");
    let (owner, name) = github::repository(&base)?;
    let extension = file
        .rsplit_once('.')
        .map(|(_, ext)| ext.to_ascii_lowercase());
    if slug != format!("{owner}/{name}")
        || !part(tag, 100)
        || !part(file, 200)
        || !matches!(
            extension.as_deref(),
            Some("exe" | "msi" | "msix" | "msixbundle" | "zip")
        )
    {
        return Err("Check the file on GitHub Releases.".into());
    }
    Ok(format!("{base}/releases/download/{tag}/{file}"))
}

#[tauri::command]
fn download_release(slug: String, tag: String, file: String) -> Result<(), String> {
    open_project_page(&release_url(&slug, &tag, &file)?)
}

#[test]
fn downloads_are_limited_to_github_release_files() {
    assert_eq!(
        release_url("owner/app", "v1", "setup-x64.exe").unwrap(),
        "https://github.com/owner/app/releases/download/v1/setup-x64.exe"
    );
    for (slug, tag, file) in [
        ("owner/app/other", "v1", "a.exe"),
        ("owner/app", "../x", "a.msi"),
        ("owner/app", "v1", "a?x.exe"),
        ("owner/app", "v1", "a.bat"),
        ("owner/app", "v1", "exe"),
    ] {
        assert!(release_url(slug, tag, file).is_err());
    }
}

fn open_project_page(url: &str) -> Result<(), String> {
    let windows = std::env::var_os("SystemRoot").ok_or("Windows folder unavailable")?;
    std::process::Command::new(std::path::PathBuf::from(windows).join("explorer.exe"))
        .arg(url)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn git_download_page() -> Result<(), String> {
    open_project_page("https://git-scm.com/install/windows")
}

#[tauri::command]
async fn preview_tools(files: Vec<String>) -> Result<Vec<(&'static str, bool)>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut tools = hatchdesk::preview_tools(files);
        if let Some((_, found)) = tools.iter_mut().find(|(name, _)| *name == "Git") {
            *found = github::git_available();
        }
        tools
    })
    .await
    .map_err(|e| e.to_string())
}
mod tray;
fn main() {
    let args = std::env::args().collect::<Vec<_>>();
    let incoming = links::parse(&args);
    if args
        .get(1)
        .is_some_and(|s| s == "--open-repo" || s == "--open-folder")
        && incoming.is_none()
    {
        return;
    }
    tauri::Builder::default()
        .manage(links::Inbox(std::sync::Mutex::new(incoming)))
        .plugin(tauri_plugin_single_instance::init(links::forward))
        .plugin(
            tauri_plugin_updater::Builder::new()
                .pubkey(include_str!("../update.pub").trim())
                .build(),
        )
        .manage(self_update::Pending::default())
        .manage(terminal::Terminal::default())
        .manage(apps::Library::default())
        .manage(storage::RecentCopy::default())
        .manage(account::Account::restore())
        .manage(downloads::Downloads::default())
        .manage(workspace::Workspace::default())
        .setup(|app| {
            // Register once the primary instance owns this session.
            // A registration error must not block normal folder imports.
            tauri::Manager::manage(app, links::LinkStatus(links::ensure_links()));
            tray::setup(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            tray::close_to_tray,
            tray::hide_window,
            terminal::terminal_open,
            terminal::terminal_control,
            links::pending_repository,
            links::link_status,
            github::clone_github,
            account::github_login,
            account::github_profile,
            account::github_logout,
            account::github_device_page,
            account::github_repos,
            account::discover::discover_public,
            account::clone_private,
            git_updates::project_update,
            workspace::start_project,
            workspace::start_group,
            workspace::stop_group,
            workspace::processes,
            workspace::control,
            workspace::open_local,
            discovery::find_projects,
            environment::environment_settings,
            select_runtime,
            scan,
            choose,
            project_help,
            source_page,
            apps::removal::review_removal,
            apps::removal::installed_apps,
            apps::saved_apps,
            apps::check_shortcuts,
            apps::find_apps,
            apps::pick_app,
            apps::pick_app_folder,
            apps::edit_app,
            apps::add_apps,
            apps::launch_app,
            download_release,
            downloads::save_release,
            downloads::cancel_download,
            downloads::show_download,
            downloads::download_publisher,
            downloads::prepare_download,
            storage::project_folder,
            storage::open_hatch_folder,
            storage::storage_report,
            storage::inspect_folder,
            storage::copy_saved_app,
            storage::restore_saved_app,
            storage::clean_download,
            host_arch,
            preview_tools,
            github::git_available,
            git_download_page,
            install::install_git,
            open_releases,
            self_update::prepare_hatch_update,
            self_update::install_hatch_update,
            open_feedback,
            install::install,
            install::cancel_install
        ])
        .run(tauri::generate_context!())
        .expect("Hatch failed to start")
}
