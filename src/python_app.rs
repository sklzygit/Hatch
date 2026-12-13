use std::{fs, io::Read, path::Path};

pub const FILES: [&str; 4] = ["manage.py", "streamlit_app.py", "main.py", "app.py"];

fn source(path: &Path) -> Option<String> {
    let meta = path.symlink_metadata().ok()?;
    if !meta.is_file() {
        return None;
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        if meta.file_attributes() & 0x400 != 0 {
            return None;
        }
    }
    let mut bytes = Vec::new();
    fs::File::open(path)
        .ok()?
        .take(65536)
        .read_to_end(&mut bytes)
        .ok()?;
    Some(String::from_utf8_lossy(&bytes).into_owned())
}

// Only fixed entry points and arguments are eligible. Never import a module during discovery.
pub fn arguments(root: &Path, file: &str) -> Option<Vec<&'static str>> {
    let name = FILES.into_iter().find(|candidate| *candidate == file)?;
    let text = source(&root.join(name))?;
    let imports = |module: &str| {
        text.trim_start_matches('\u{feff}').lines().any(|line| {
            let mut words = line.split_whitespace();
            matches!(words.next(), Some("import" | "from"))
                && words
                    .next()
                    .is_some_and(|word| word.split(['.', ',', '#']).next() == Some(module))
        })
    };
    if name == "manage.py" {
        return (imports("django") && text.contains("execute_from_command_line")).then_some(vec![
            "-u",
            "manage.py",
            "runserver",
            "127.0.0.1:8000",
            "--noreload",
        ]);
    }
    if name == "streamlit_app.py" || imports("streamlit") {
        return Some(vec![
            "-u",
            "-m",
            "streamlit",
            "run",
            name,
            "--server.address=127.0.0.1",
            "--server.headless=true",
            "--browser.gatherUsageStats=false",
        ]);
    }
    Some(vec!["-u", name])
}

pub fn framework(args: &[&str]) -> Option<&'static str> {
    match args {
        ["-u", "manage.py", "runserver", ..] => Some("Django"),
        ["-u", "-m", "streamlit", ..] => Some("Streamlit"),
        _ => None,
    }
}
