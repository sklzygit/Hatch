use super::*;
use sha2::{Digest, Sha256};

#[test]
fn migration_preserves_data_originals_and_library_order() {
    let temp = tempfile::tempdir().unwrap();
    let base = temp.path();
    let downloads = base.join("Downloads");
    let apps = ensure(base, "Apps").unwrap();
    let dir = downloads.join("Hatch-AbCd12").join("Hatch-App-XyZ987");
    let source = dir.join("bin").join("Editor.exe");
    fs::create_dir_all(source.parent().unwrap()).unwrap();
    fs::write(&source, b"program").unwrap();
    fs::write(dir.join("prefs.txt"), b"my prefs").unwrap();
    fs::write(downloads.join("Hatch-AbCd12/source.zip"), b"archive").unwrap();
    let path = source.to_str().unwrap().to_string();
    let index = base.join("apps.json");
    let original = vec!["C:\\Other.exe".to_owned(), path.clone()];
    fs::write(&index, serde_json::to_vec(&original).unwrap()).unwrap();
    let initial = report(base, &downloads, &original);
    assert_eq!(initial["migrate"][0]["files"], 2);
    assert_eq!(initial["migrate"][0]["bytes"], 15);
    let library = library::Library::default();
    let new = migrate(&library, &index, &downloads, &apps, path.clone()).unwrap();
    let target = Path::new(&new);
    assert!(target.starts_with(&apps));
    assert_eq!(
        fs::read(target.parent().unwrap().parent().unwrap().join("prefs.txt")).unwrap(),
        b"my prefs"
    );
    assert_eq!(fs::read(&source).unwrap(), b"program");
    assert!(portable::verified(target, Sha256::digest(b"program").into()).is_ok());
    let saved = library::read(&index).unwrap();
    assert_eq!(saved, vec![original[0].clone(), new.clone()]);
    assert!(migrate(&library, &index, &downloads, &apps, path.clone()).is_err());
    let after = report(base, &downloads, &saved);
    assert_eq!(after["apps"]["bytes"], 15);
    assert_eq!(after["migrate"], json!([]));
    assert_eq!(after["clean"], json!([]));
    let last = Migration {
        original: path,
        copy: new.clone(),
        digest: digest(&source).unwrap(),
    };
    fs::write(&source, b"changed").unwrap();
    assert!(restore(&library, &index, &downloads, &last, &new).is_err());
    assert_eq!(library::read(&index).unwrap(), saved);
    fs::write(&source, b"program").unwrap();
    restore(&library, &index, &downloads, &last, &new).unwrap();
    assert_eq!(library::read(&index).unwrap(), original);
    assert!(target.exists());
}

#[test]
fn cleanup_requires_unchanged_original_and_independent_saved_copy() {
    let temp = tempfile::tempdir().unwrap();
    let base = temp.path();
    let downloads = base.join("Downloads");
    let apps = ensure(base, "Apps").unwrap();
    let dir = downloads.join("Hatch-AbCd12");
    let file = dir.join("Original.zip");
    let copy = apps.join("Editor-abc123");
    let program = copy.join("Editor.exe");
    fs::create_dir_all(&copy).unwrap();
    fs::create_dir_all(&dir).unwrap();
    fs::write(&program, b"app").unwrap();
    fs::write(&file, b"zip").unwrap();
    fs::write(
        format!("{}:Zone.Identifier", file.display()),
        b"[ZoneTransfer]\r\nZoneId=3\r\n",
    )
    .unwrap();
    let saved = vec![program.to_str().unwrap().to_owned()];
    let hash = Sha256::digest(b"zip").into();
    let check = || validate(&downloads, &apps, &saved, &file, hash);
    assert!(check().is_err());
    record_copy(&file, &copy, hash);
    assert!(check().is_ok());
    assert_eq!(report(base, &downloads, &saved)["clean"][0]["bytes"], 3);
    assert!(validate(&downloads, &apps, &[], &file, hash).is_err());
    assert!(validate(&downloads, &apps, &saved, &file, [0; 32]).is_err());
    let mut linked = saved.clone();
    linked.push(file.display().to_string());
    assert!(validate(&downloads, &apps, &linked, &file, hash).is_err());
    linked.pop();
    linked.push(file.display().to_string().to_uppercase());
    assert!(validate(&downloads, &apps, &linked, &file, hash).is_err());
    fs::write(&file, b"bad").unwrap();
    assert!(check().is_err());
    fs::write(&file, b"zip").unwrap();
    fs::remove_file(&program).unwrap();
    assert!(check().is_err());
    assert!(file.exists());
}

#[test]
fn unrelated_downloads_and_oversized_copies_are_left_alone() {
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path();
    let src = root.join("Hatch-personal");
    fs::create_dir(&src).unwrap();
    let path = src.join("app.exe");
    fs::write(&path, b"abcd").unwrap();
    assert!(legacy_root(root, &path).is_none());
    let dst = tempfile::tempdir().unwrap();
    assert!(copy_tree(&src, dst.path(), 0, &mut 3, &mut 0).is_err());
    assert!(fs::read_dir(dst.path()).unwrap().next().is_none());
    assert!(path.exists());
    assert!(!one_name("../payload"));
    assert!(!one_name(r"..\payload"));
}
#[test]
fn biggest_folders_are_sorted_and_restricted_to_hatch() {
    let dir = tempfile::tempdir().unwrap();
    let root = ensure(dir.path(), "Projects").unwrap();
    for i in 1..=7 {
        let folder = root.join(format!("Project{i}"));
        fs::create_dir(&folder).unwrap();
        fs::write(folder.join("data"), vec![0; i]).unwrap();
    }
    let info = breakdown(&root);
    assert_eq!(info["bytes"], 28);
    assert_eq!(info["largest"].as_array().unwrap().len(), 5);
    assert_eq!(info["largest"][0], json!([7, "Project7"]));
    assert!(folder_to_open(dir.path(), true, "Project7").is_ok());
    for name in [
        ".",
        "..",
        "../Projects",
        "Project1\\..",
        "C:\\Windows",
        "missing",
    ] {
        assert!(folder_to_open(dir.path(), true, name).is_err());
    }
}
