use crate::workspace::Workspace;
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager,
};

#[derive(Default)]
pub struct Preference(AtomicBool);

#[tauri::command]
pub fn close_to_tray(state: tauri::State<Preference>, enabled: bool) {
    state.0.store(enabled, Ordering::Relaxed);
}

#[tauri::command]
pub fn hide_window(window: tauri::Window) -> Result<(), String> {
    window.hide().map_err(|e| e.to_string())
}

fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}
fn label(n: usize) -> String {
    match n {
        0 => "No projects running".into(),
        1 => "1 project running".into(),
        _ => format!("{n} projects running"),
    }
}
fn menu(app: &AppHandle, runs: &[(u32, String)]) -> tauri::Result<Menu<tauri::Wry>> {
    let menu = Menu::new(app)?;
    let item = |id: String, title: &str| MenuItem::with_id(app, id, title, true, None::<&str>);
    menu.append(&item("show".into(), "Show Hatch")?)?;
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&MenuItem::new(app, label(runs.len()), false, None::<&str>)?)?;
    for (pid, name) in runs {
        let title = if runs.iter().filter(|(_, other)| other == name).count() > 1 {
            format!("{name} ({pid})")
        } else {
            name.clone()
        }
        .replace('&', "&&");
        let sub = Submenu::new(app, title, true)?;
        for (key, title) in [
            ("view", "Show project"),
            ("restart", "Restart..."),
            ("stop", "Stop"),
        ] {
            sub.append(&item(format!("{key}:{pid}"), title)?)?;
        }
        menu.append(&sub)?;
    }
    if runs.len() > 1 {
        menu.append(&item("stop-all".into(), "Stop all projects")?)?
    }
    menu.append(&PredefinedMenuItem::separator(app)?)?;
    menu.append(&item(
        "exit".into(),
        if runs.is_empty() {
            "Quit Hatch"
        } else {
            "Quit Hatch and stop projects"
        },
    )?)?;
    Ok(menu)
}

fn action(app: &AppHandle, id: &str) {
    let workspace = app.state::<Workspace>();
    match id {
        "show" => show(app),
        "stop-all" => workspace.stop_all(),
        "exit" => {
            workspace.stop_all();
            app.exit(0)
        }
        _ => {
            let Some((verb, pid)) = id.split_once(':') else {
                return;
            };
            let Ok(pid) = pid.parse() else { return };
            if let Some(target) = workspace.tray_target(pid, verb == "stop") {
                show(app);
                let _ = app.emit(
                    "tray-project",
                    serde_json::json!({"action":verb,"item":target}),
                );
            }
        }
    }
}

pub fn setup(app: &tauri::App) -> tauri::Result<()> {
    app.manage(Preference::default());
    let window = app.get_webview_window("main").unwrap();
    let w = window.clone();
    window.on_window_event(move |event| {
        if let tauri::WindowEvent::CloseRequested { api, .. } = event {
            if w.state::<Preference>().0.load(Ordering::Relaxed) && w.hide().is_ok() {
                api.prevent_close()
            }
        }
    });
    let handle = app.handle().clone();
    let tray = TrayIconBuilder::new()
        .icon(app.default_window_icon().unwrap().clone())
        .tooltip("Hatch - No projects running")
        .menu(&menu(&handle, &[])?)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) {
                show(tray.app_handle())
            }
        })
        .on_menu_event(|app, event| action(app, event.id.as_ref()))
        .build(app)?;
    std::thread::spawn(move || {
        let mut previous = Vec::new();
        loop {
            std::thread::sleep(std::time::Duration::from_secs(2));
            let current = handle.state::<Workspace>().tray_items();
            if current == previous {
                continue;
            }
            if let Ok(next) = menu(&handle, &current) {
                if tray.set_menu(Some(next)).is_ok() {
                    let _ = tray.set_tooltip(Some(format!("Hatch - {}", label(current.len()))));
                    previous = current;
                }
            }
        }
    });
    Ok(())
}
