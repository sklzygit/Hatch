use std::{
    collections::BTreeSet,
    fs::{File, OpenOptions},
    io::{Read, Write},
    os::windows::{
        fs::{MetadataExt, OpenOptionsExt},
        io::AsRawHandle,
        process::CommandExt,
    },
    path::{Path, PathBuf},
};
use windows_sys::Win32::Storage::FileSystem::{
    GetFileInformationByHandle, BY_HANDLE_FILE_INFORMATION, FILE_ATTRIBUTE_REPARSE_POINT,
    FILE_FLAG_OPEN_REPARSE_POINT,
};

const CHANGED: &str = "The settings changed. Close this window and rescan the project.";
const UNSAFE: &str =
    "Hatch needs regular, unlinked settings files in this folder. Check the files manually.";
const MANUAL: &str = "This settings file needs manual editing. Check the project's instructions.";
const LOCKED: &str =
    "Hatch couldn't open the settings file. Close other editors and check folder permissions.";
const LIMIT: u64 = 256 * 1024;

fn check_git(root: &Path) -> Result<(), String> {
    let unknown="Hatch couldn't confirm that Git ignores .env. Check your Git installation and repository settings.";
    for folder in root.ancestors() {
        match folder.join(".git").symlink_metadata() {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
            Err(_) => return Err(unknown.into()),
            Ok(_) => {}
        }
        let result = crate::github::git_command()?
            .current_dir(root)
            .env_remove("GIT_INDEX_FILE")
            .creation_flags(0x08000000)
            .args(["check-ignore", "--quiet", "--", ".env"])
            .output()
            .map_err(|_| unknown)?;
        return match result.status.code(){
            Some(0)=>Ok(()),
            Some(1)=>Err("Git could include .env in a commit. Add .env to .gitignore and make sure Git isn't already tracking the file, then try again.".into()),
            _=>Err(unknown.into()),
        };
    }
    Ok(())
}

fn verify(file: &File) -> Result<(), String> {
    let meta = file.metadata().map_err(|_| LOCKED)?;
    let mut info = BY_HANDLE_FILE_INFORMATION::default();
    // Read the link count from the locked handle rather than reopening by name.
    if !meta.is_file()
        || meta.len() > LIMIT
        || meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
        || unsafe { GetFileInformationByHandle(file.as_raw_handle(), &mut info) } == 0
        || info.nNumberOfLinks != 1
    {
        return Err(UNSAFE.into());
    }
    Ok(())
}

fn contents(file: &mut File) -> Result<String, String> {
    verify(file)?;
    let mut text = String::new();
    file.read_to_string(&mut text).map_err(|_| MANUAL)?;
    if text.contains('\0') {
        return Err(MANUAL.into());
    }
    for line in text.trim_start_matches('\u{feff}').lines().map(str::trim) {
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let (_, value) = line.split_once('=').ok_or(MANUAL)?;
        let value = value.trim_start();
        if value.ends_with('\\') {
            return Err(MANUAL.into());
        }
        if let Some(quote @ ('\'' | '"' | '`')) = value.chars().next() {
            if !value[1..].contains(quote) || value.contains('\\') {
                return Err(MANUAL.into());
            }
        }
    }
    Ok(text)
}

fn encoded(value: &str) -> Result<String, String> {
    if value.is_empty()
        || value.len() > 4096
        || value
            .chars()
            .any(|c| c.is_control() || matches!(c, '\'' | '"' | '$' | '`' | '\\'))
    {
        return Err("Use single-line values up to 4096 bytes. Add values with quotes, dollar signs, backticks or backslashes manually.".into());
    }
    Ok(
        if value.contains('#') || value.chars().any(char::is_whitespace) {
            format!("\"{value}\"")
        } else {
            value.to_owned()
        },
    )
}

fn settings(
    root: &Path,
    expected: &[String],
    values: Option<Vec<(String, String)>>,
) -> Result<(), String> {
    if !root.is_absolute()
        || !root.is_dir()
        || root
            .symlink_metadata()
            .map_err(|_| LOCKED)?
            .file_attributes()
            & FILE_ATTRIBUTE_REPARSE_POINT
            != 0
    {
        return Err(UNSAFE.into());
    }
    check_git(root)?;
    let mut options = OpenOptions::new();
    options
        .read(true)
        .share_mode(0)
        .custom_flags(FILE_FLAG_OPEN_REPARSE_POINT);
    let mut template = options
        .open(root.join(".env.example"))
        .map_err(|_| LOCKED)?;
    let example = contents(&mut template)?;
    let path = root.join(".env");
    options.append(values.is_some());
    let mut existing = match options.open(&path) {
        Ok(f) => Some(f),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
        Err(_) => return Err(LOCKED.into()),
    };
    let local = if let Some(file) = existing.as_mut() {
        contents(file)?
    } else {
        String::new()
    };
    let missing = hatchdesk::missing_settings(&example, &local);
    if missing.len() > 128 || missing.iter().any(|key| key.len() > 128) {
        return Err(MANUAL.into());
    }
    if missing != expected || missing.is_empty() {
        return Err(CHANGED.into());
    }
    let Some(entries) = values else { return Ok(()) };
    if entries.is_empty() {
        return Err("Enter at least one setting.".into());
    }
    let newline = if local.contains("\r\n") || local.is_empty() {
        "\r\n"
    } else {
        "\n"
    };
    let mut addition = String::new();
    if !local.is_empty() && !local.ends_with('\n') {
        addition.push_str(newline)
    }
    let mut seen = BTreeSet::new();
    for (key, value) in entries {
        if !missing.contains(&key) || !seen.insert(key.clone()) {
            return Err(CHANGED.into());
        }
        addition.push_str(&format!("{key}={}{newline}", encoded(&value)?));
        if local.len() + addition.len() > LIMIT as usize {
            return Err(MANUAL.into());
        }
    }
    let mut file = match existing {
        Some(f) => f,
        None => options.create_new(true).open(&path).map_err(|_| CHANGED)?,
    };
    verify(&file)?;
    file.write_all(addition.as_bytes())
        .and_then(|_| file.sync_data())
        .map_err(|_| {
            "Saving failed. Check .env for partial additions before trying again.".to_owned()
        })
}

#[tauri::command]
pub async fn environment_settings(
    path: PathBuf,
    missing: Vec<String>,
    values: Option<Vec<(String, String)>>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || settings(&path, &missing, values))
        .await
        .map_err(|_| "Hatch couldn't check project settings.")?
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    fn fixture() -> tempfile::TempDir {
        let tmp = tempfile::tempdir().unwrap();
        fs::write(
            tmp.path().join(".env.example"),
            "\u{feff}URL=https://example.org\nexport TOKEN=\n",
        )
        .unwrap();
        tmp
    }
    fn save(p: &Path) -> Result<(), String> {
        settings(
            p,
            &["TOKEN".into(), "URL".into()],
            Some(vec![("TOKEN".into(), "private=value".into())]),
        )
    }
    #[test]
    fn creates_then_appends_only_missing_values() {
        let d = fixture();
        let p = d.path();
        save(p).unwrap();
        let file = p.join(".env");
        assert_eq!(
            fs::read_to_string(&file).unwrap(),
            "TOKEN=private=value\r\n"
        );
        assert!(save(p).is_err());
        fs::write(&file, "# keep\nTOKEN=private=value").unwrap();
        settings(
            p,
            &["URL".into()],
            Some(vec![("URL".into(), "data #1".into())]),
        )
        .unwrap();
        assert_eq!(
            fs::read_to_string(&file).unwrap(),
            "# keep\nTOKEN=private=value\nURL=\"data #1\"\n"
        );
    }
    #[test]
    fn rejects_unreviewed_keys_multiline_values_and_hardlinks() {
        let d = fixture();
        let p = d.path();
        for (name, val) in [
            ("PATH", "private"),
            ("URL", "private\nBAD=1"),
            ("TOKEN", "private$secret"),
        ] {
            let error = settings(
                p,
                &["TOKEN".into(), "URL".into()],
                Some(vec![(name.into(), val.into())]),
            )
            .unwrap_err();
            assert!(!error.contains("private"));
            assert!(!p.join(".env").exists());
        }
        fs::write(p.join("other"), "").unwrap();
        fs::hard_link(p.join("other"), p.join(".env")).unwrap();
        assert!(save(p).is_err());
        assert_eq!(fs::read_to_string(p.join("other")).unwrap(), "");
    }
    #[test]
    fn existing_entries_and_comments_stay_local() {
        let d = fixture();
        let p = d.path();
        fs::write(p.join("main.py"), "pass").unwrap();
        fs::write(
            p.join(".env"),
            "# private comment\r\nexport TOKEN=private-value\r\n",
        )
        .unwrap();
        let report = hatchdesk::scan(p).unwrap();
        assert_eq!(report["missingSettings"], serde_json::json!(["URL"]));
        assert!(!report.to_string().contains("private"));
        assert!(settings(
            p,
            &["URL".into()],
            Some(vec![("TOKEN".into(), "replacement".into())])
        )
        .is_err());
        assert!(fs::read_to_string(p.join(".env"))
            .unwrap()
            .contains("private-value"));
        fs::write(p.join(".env"), "TOKEN=\"unfinished").unwrap();
        assert_eq!(settings(p, &["URL".into()], None).unwrap_err(), MANUAL);
    }

    #[test]
    fn git_requires_ignored_untracked_file() {
        let d = fixture();
        let p = d.path();
        let git = |args: &[&str]| {
            assert!(crate::github::git_command()
                .unwrap()
                .current_dir(p)
                .args(args)
                .output()
                .unwrap()
                .status
                .success())
        };
        git(&["init"]);
        assert!(save(p).is_err());
        fs::write(p.join(".gitignore"), ".env\n").unwrap();
        save(p).unwrap();
        git(&["add", "-f", ".env"]);
        assert!(check_git(p).is_err());
    }
}
