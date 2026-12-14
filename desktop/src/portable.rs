use sha2::{Digest, Sha256};
use std::{
    fs::{self, File},
    io::{self, Read, Seek},
    os::windows::fs::{MetadataExt, OpenOptionsExt},
    path::{Path, PathBuf},
};
use windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT;
const INVALID: &str = "This ZIP contains unsupported or unsafe entries. No app was added.";
const LIMIT: &str =
    "This ZIP exceeds Hatch's limit of 5,000 entries, 1 GiB per file or 2 GiB total.";
const WRITE: &str =
    "Couldn't extract this ZIP. Check disk space, folder permissions and file names.";
const CHANGED: &str =
    "The download changed or is unavailable. Save a fresh copy and review it again.";

pub fn verified(path: &Path, hash: [u8; 32]) -> Result<File, String> {
    let local = matches!(path.components().next(),Some(std::path::Component::Prefix(x)) if matches!(x.kind(),std::path::Prefix::Disk(_)));
    if !local || !path.is_absolute() || path.to_string_lossy()[2..].contains(':') {
        return Err(CHANGED.into());
    }
    let mut file = File::options()
        .read(true)
        .share_mode(1)
        .open(path)
        .map_err(|_| CHANGED)?;
    let mut h = Sha256::new();
    let mut buffer = [0; 65536];
    loop {
        let n = file.read(&mut buffer).map_err(|_| CHANGED)?;
        if n == 0 {
            break;
        }
        h.update(&buffer[..n]);
    }
    if h.finalize()[..] != hash
        || !fs::read_to_string(format!("{}:Zone.Identifier", path.display()))
            .is_ok_and(|s| s.lines().any(|l| l == "ZoneId=3"))
    {
        return Err(CHANGED.into());
    }
    file.rewind().map_err(|_| CHANGED)?;
    Ok(file)
}

pub(crate) fn safe(name: &str) -> bool {
    let stem = name
        .split('.')
        .next()
        .unwrap_or("")
        .trim_end()
        .to_ascii_uppercase();
    !name.is_empty()
        && !name.ends_with(['.', ' '])
        && !name
            .chars()
            .any(|c| c.is_control() || "<>:\"\\|?*".contains(c))
        && !matches!(
            stem.as_str(),
            "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
        )
        && !["LPT", "COM"].iter().any(|p| {
            stem.strip_prefix(p)
                .is_some_and(|s| s.chars().count() == 1 && "0123456789¹²³".contains(s))
        })
}

pub(crate) fn directory(path: &Path) -> Result<(), String> {
    match fs::create_dir(path) {
        Ok(()) => Ok(()),
        Err(e)
            if e.kind() == io::ErrorKind::AlreadyExists
                && path.symlink_metadata().is_ok_and(|m| {
                    m.is_dir() && m.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT == 0
                }) =>
        {
            Ok(())
        }
        _ => Err(WRITE.into()),
    }
}

pub fn extract(file: File, root: &Path, name: &str) -> Result<(PathBuf, Vec<String>), String> {
    let mut zip = zip::ZipArchive::new(file).map_err(|_| INVALID)?;
    if zip.len() > 5000 {
        return Err(LIMIT.into());
    }
    let dir = tempfile::Builder::new()
        .prefix(&format!("{name}-"))
        .tempdir_in(root)
        .map_err(|_| WRITE)?;
    let mut programs = Vec::new();
    let mut remaining = 2u64 << 30;
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i).map_err(|_| INVALID)?;
        if entry.is_symlink() || entry.enclosed_name().is_none() {
            return Err(INVALID.into());
        }
        let decoded = entry.name().map_err(|_| INVALID)?;
        let name = decoded.strip_suffix('/').unwrap_or(&decoded);
        let mut parts = name.split('/').peekable();
        let mut path = dir.path().to_owned();
        for _ in 0..32 {
            let Some(part) = parts.next() else { break };
            if !safe(part) {
                return Err(INVALID.into());
            }
            path.push(part);
            if parts.peek().is_some() || entry.is_dir() {
                directory(&path)?;
            }
        }
        if parts.next().is_some() {
            return Err(INVALID.into());
        }
        if entry.is_dir() {
            continue;
        }
        let size = entry.size();
        if size > 1 << 30 || size > remaining {
            return Err(LIMIT.into());
        }
        let mut out = File::create_new(&path).map_err(|_| WRITE)?;
        fs::write(
            format!("{}:Zone.Identifier", path.display()),
            b"[ZoneTransfer]\r\nZoneId=3\r\n",
        )
        .map_err(|_| WRITE)?;
        if io::copy(&mut entry.by_ref().take(size + 1), &mut out).map_err(|_| WRITE)? != size {
            return Err(INVALID.into());
        }
        remaining -= size;
        if path
            .extension()
            .is_some_and(|e| e.eq_ignore_ascii_case("exe"))
        {
            programs.push(path.to_str().ok_or(INVALID)?.to_owned());
        }
    }
    programs.sort();
    Ok((dir.keep(), programs))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    fn archive(names: &[&str]) -> File {
        let mut zip = zip::ZipWriter::new(tempfile::tempfile().unwrap());
        for name in names {
            zip.start_file(*name, zip::write::SimpleFileOptions::default())
                .unwrap();
            zip.write_all(b"fixture").unwrap();
        }
        zip.finish().unwrap()
    }
    #[test]
    fn extracted_files_retain_zone_and_folder_structure() {
        let d = tempfile::tempdir().unwrap();
        let (folder, apps) = extract(
            archive(&["demo/App.exe", "demo/config/file.txt"]),
            d.path(),
            "Demo",
        )
        .unwrap();
        assert_eq!(apps.len(), 1);
        assert_eq!(
            fs::read(folder.join("demo/config/file.txt")).unwrap(),
            b"fixture"
        );
        assert!(verified(Path::new(&apps[0]), Sha256::digest(b"fixture").into()).is_ok());
        assert!(verified(Path::new(&apps[0]), [0; 32]).is_err());
    }
    #[test]
    fn rejects_bad_names_and_cleans_partial_extractions() {
        let d = tempfile::tempdir().unwrap();
        for name in [
            "../escape",
            "C:/evil",
            "/root",
            "demo/NUL.txt",
            "evil:stream",
            "COM1.exe",
            "dir./file",
            "DEMO.exe",
        ] {
            assert!(
                extract(archive(&["demo.exe", name]), d.path(), "Demo").is_err(),
                "{name}"
            );
            assert_eq!(fs::read_dir(d.path()).unwrap().count(), 0);
        }
    }
}

#[test]
#[ignore = "requires a local Notepad++ portable release ZIP"]
fn real_portable_archive() {
    let dir = tempfile::tempdir().unwrap();
    let archive = File::open(std::env::var_os("HATCH_TEST_PORTABLE_ZIP").unwrap()).unwrap();
    let (folder, paths) = extract(archive, dir.path(), "Notepad").unwrap();
    assert!(paths
        .iter()
        .any(|p| Path::new(p).ends_with("notepad++.exe")));
    assert!(folder.join("plugins").is_dir());
    println!("{} executable candidates", paths.len());
}
