use super::{file, read, ready, valid};
use serde_json::{json, Value};
use std::path::Path;
use winreg::{enums::*, RegKey};

fn normalized(raw: &str) -> String {
    raw.trim()
        .trim_matches('"')
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_lowercase()
}

// An icon can point at the program itself or at a shared resource.
// Never infer ownership from a filename or from an uninstall command.
fn evidence(path: &str, icon: &str, location: &str) -> Option<&'static str> {
    let icon = icon
        .rsplit_once(',')
        .filter(|(_, index)| index.trim().parse::<i32>().is_ok())
        .map(|(file, _)| file)
        .unwrap_or(icon);
    if normalized(icon) == normalized(path) {
        return Some("executable");
    }
    let parent = Path::new(path).parent()?;
    if parent.parent().is_some()
        && !location.trim().is_empty()
        && normalized(location) == normalized(parent.to_str()?)
    {
        return Some("folder");
    }
    None
}

fn matches(path: &str) -> Vec<Value> {
    let mut found = Vec::new();
    for hive in [HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE] {
        for view in [KEY_WOW64_64KEY, KEY_WOW64_32KEY] {
            let Ok(root) = RegKey::predef(hive).open_subkey_with_flags(
                r"Software\Microsoft\Windows\CurrentVersion\Uninstall",
                KEY_READ | view,
            ) else {
                continue;
            };
            for id in root.enum_keys().flatten() {
                let Ok(key) = root.open_subkey_with_flags(id, KEY_READ | view) else {
                    continue;
                };
                if ["SystemComponent", "NoRemove"]
                    .iter()
                    .any(|flag| key.get_value::<u32, _>(flag).unwrap_or(0) != 0)
                {
                    continue;
                }
                let field = |name: &str| key.get_value::<String, _>(name).unwrap_or_default();
                let Some(by) = evidence(path, &field("DisplayIcon"), &field("InstallLocation"))
                else {
                    continue;
                };
                let name = field("DisplayName");
                if name.trim().is_empty() {
                    continue;
                }
                let item = json!({"name":name,"publisher":field("Publisher"),"version":field("DisplayVersion"),"by":by});
                if !found.contains(&item) {
                    found.push(item)
                }
            }
        }
    }
    found.sort_by_key(|item| item["by"] != "executable");
    found
}

#[tauri::command]
pub async fn review_removal(app: tauri::AppHandle, path: String) -> Result<Value, String> {
    let library = file(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        if !valid(&path) || !read(&library)?.contains(&path) {
            return Err("Refresh Apps and choose a saved program.".into());
        }
        Ok(json!({"present":ready(&path),"matches":matches(&path)}))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn installed_apps() -> Result<(), String> {
    super::super::open_project_page("ms-settings:appsfeatures")
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_specific_paths_are_candidates() {
        let path = r"C:\My Apps\Editor\edit.exe";
        assert_eq!(
            evidence(path, r#""c:\My Apps\editor\Edit.EXE",0"#, ""),
            Some("executable")
        );
        assert_eq!(evidence(path, "", r"C:\My Apps\editor\"), Some("folder"));
        assert_eq!(evidence(path, r"D:\Other\edit.exe", r"C:\My Apps"), None);
        assert_eq!(
            evidence(path, r"C:\My Apps\Editor\edit.exe /remove", ""),
            None
        );
        assert_eq!(evidence(r"C:\edit.exe", "", r"C:\"), None);
    }
    #[test]
    fn lookup_does_not_match_by_filename() {
        assert!(matches(r"Z:\Hatch-absent-fixture\app.exe").is_empty());
    }
}
