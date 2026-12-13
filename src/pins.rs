use super::{assess, compatible, manifest};
use std::{fs, path::Path};

fn numeric(value: &str) -> Option<Vec<u32>> {
    let parts = value
        .trim_start_matches('v')
        .split('.')
        .map(str::parse)
        .collect::<Result<Vec<_>, _>>()
        .ok()?;
    (1..=3).contains(&parts.len()).then_some(parts)
}

// Probe each stable release boundary and its immediate successor. Unsupported
// pre-release syntax stays a manual check instead of creating a false conflict.
fn partial_conflict(name: &str, pin: &[u32], req: &str) -> bool {
    if name == "rustc" {
        return numeric(req).is_some_and(|v| {
            let n = pin.len().min(v.len());
            pin[..n] < v[..n]
        });
    }
    if name != "Python" || pin.len() >= 3 {
        return false;
    }
    let Ok(specs) = req.parse::<pep440_rs::VersionSpecifiers>() else {
        return false;
    };
    let mut base = pin.to_vec();
    base.resize(3, 0);
    let mut candidates = vec![base.clone()];
    for spec in specs.iter() {
        let version = spec.version();
        let Some(mut parts) = numeric(&version.to_string()) else {
            return false;
        };
        parts.resize(3, 0);
        if !parts.starts_with(pin) {
            continue;
        }
        candidates.push(parts.clone());
        for index in pin.len()..3 {
            let mut next = parts.clone();
            next[index] = next[index].saturating_add(1);
            next[index + 1..].fill(0);
            candidates.push(next);
        }
    }
    !candidates
        .iter()
        .any(|p| compatible(name, &format!("{}.{}.{}", p[0], p[1], p[2]), req) == Some(true))
}

fn alias(root: &Path, name: &str, value: &str, installed: &str) -> Option<Vec<u32>> {
    let lower = value.to_ascii_lowercase();
    match (name, lower.as_str()) {
        ("Python", "system") if crate::runtimes::selected(root, "python").is_none() => {
            numeric(installed)
        }
        ("Node.js", "system") if crate::runtimes::selected(root, "node").is_none() => {
            numeric(installed)
        }
        ("Node.js", v) if v == "lts" || v.starts_with("lts/") || v == "node" || v == "current" => {
            let mut cmd = std::process::Command::new(
                crate::runtimes::selected(root, "node")
                    .map(|d| d.join("node.exe"))
                    .unwrap_or_else(|| "node".into()),
            );
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                cmd.creation_flags(0x08000000);
            }
            let result = cmd
                .current_dir(std::env::temp_dir())
                .env_remove("NODE_OPTIONS")
                .args(["-p", "process.release.lts || ''"])
                .output()
                .ok()?;
            let lts = String::from_utf8(result.stdout)
                .ok()?
                .trim()
                .to_ascii_lowercase();
            if (v == "current" && lts.is_empty())
                || v == "node"
                || (!lts.is_empty() && (v == "lts" || v == "lts/*" || v == format!("lts/{lts}")))
            {
                numeric(installed)
            } else {
                None
            }
        }
        ("rustc", v @ ("stable" | "nightly" | "beta")) => {
            let current = if let Some(dir) = crate::runtimes::selected(root, "rustc") {
                dir.parent()?.file_name()?.to_str()?.to_owned()
            } else {
                let mut cmd = std::process::Command::new("rustup");
                #[cfg(windows)]
                {
                    use std::os::windows::process::CommandExt;
                    cmd.creation_flags(0x08000000);
                }
                let output = cmd
                    .current_dir(std::env::temp_dir())
                    .args(["show", "active-toolchain"])
                    .output()
                    .ok()?;
                String::from_utf8(output.stdout).ok()?
            };
            if current.starts_with(&format!("{v}-")) {
                numeric(installed.split('-').next()?)
            } else {
                None
            }
        }
        _ => None,
    }
}
pub fn assess_project(
    root: &Path,
    name: &str,
    installed: String,
    req: Option<&str>,
) -> (String, bool, String) {
    let files: &[&str] = match name {
        "Node.js" => &[".nvmrc", ".node-version"],
        "Python" => &[".python-version"],
        "rustc" => &["rust-toolchain.toml"],
        _ => &[],
    };
    let mut selected = vec![];
    let mut sources = vec![];
    for file in files.iter().filter(|file| root.join(file).is_file()) {
        let manual = || {
            (
                format!("Review {file}"),
                false,
                format!("Check the version in {file} manually before choosing {name}"),
            )
        };
        let path = root.join(file);
        if !fs::metadata(&path).is_ok_and(|m| m.len() <= 16384) {
            return manual();
        }
        let Ok(input) = fs::read_to_string(path) else {
            return manual();
        };
        let input = input.trim_start_matches('\u{feff}');
        let value = if name == "rustc" {
            manifest(input, file, "toolchain", "channel").ok().flatten()
        } else {
            let lines: Vec<_> = input
                .lines()
                .map(|l| l.split('#').next().unwrap().trim())
                .filter(|l| !l.is_empty())
                .collect();
            if lines.len() != 1 {
                return manual();
            }
            Some(lines[0].to_owned())
        };
        let Some(pin) = value
            .as_deref()
            .and_then(|v| numeric(v).or_else(|| alias(root, name, v, &installed)))
        else {
            return manual();
        };
        sources.push(format!("{file} {}", value.unwrap()));
        if !selected.starts_with(&pin) && !pin.starts_with(&selected) {
            return (
                "Conflicting Node.js versions".into(),
                false,
                format!("Check conflicting versions in {}", sources.join(" and ")),
            );
        }
        if pin.len() > selected.len() {
            selected = pin;
        }
    }
    let (detail, ok, fix) = assess(name, installed.clone(), req);
    if selected.is_empty() {
        return (detail, ok, fix);
    }
    let sources = sources.join(", ");
    let pin_text = selected
        .iter()
        .map(u32::to_string)
        .collect::<Vec<_>>()
        .join(".");
    let disjoint = name == "Node.js"
        && req.is_some_and(|r| {
            match (
                node_semver::Range::parse(r),
                node_semver::Range::parse(&pin_text),
            ) {
                (Ok(range), Ok(pin)) => !range.allows_any(&pin),
                _ => false,
            }
        });
    if disjoint
        || req.is_some_and(|r| partial_conflict(name, &selected, r))
        || selected.len() == 3
            && req.is_some_and(|r| {
                compatible(
                    name,
                    &format!("{}.{}.{}", selected[0], selected[1], selected[2]),
                    r,
                ) == Some(false)
            })
    {
        return (
            format!("Conflict with {sources}"),
            false,
            format!(
                "Check {sources} against the {name} requirement {}",
                req.unwrap()
            ),
        );
    }
    let matches = numeric(installed.split('-').next().unwrap_or_default())
        .is_some_and(|v| v.starts_with(&selected));
    (
        format!("{detail} / {sources}"),
        ok && matches,
        if matches {
            fix
        } else {
            format!("Select a {name} version matching {sources} and the project requirements, then restart Hatch")
        },
    )
}

#[test]
fn version_files() {
    let dir = std::env::temp_dir().join(format!("hatch-pins-{}", std::process::id()));
    fs::create_dir(&dir).unwrap();
    fs::write(dir.join(".nvmrc"), "v22 # current").unwrap();
    assert!(
        assess_project(&dir, "Node.js", "22.2.1".into(), Some(">=24"))
            .0
            .contains("Conflict")
    );
    fs::write(dir.join(".node-version"), "22.2.1").unwrap();
    let node = |req| assess_project(&dir, "Node.js", "22.2.1".into(), Some(req));
    assert!(node(">=20").1);
    assert!(node("<20").0.contains("Conflict"));
    fs::write(dir.join(".nvmrc"), "18").unwrap();
    assert!(node(">=18").0.contains("Conflicting"));
    fs::write(dir.join(".python-version"), "3.12").unwrap();
    assert!(!assess_project(&dir, "Python", "3.11.9".into(), None).1);
    fs::write(
        dir.join("rust-toolchain.toml"),
        "[toolchain]\nchannel='1.83.0'",
    )
    .unwrap();
    assert!(assess_project(&dir, "rustc", "1.83.0".into(), Some("1.80")).1);
    fs::write(dir.join(".python-version"), "dynamic-alias").unwrap();
    assert!(!assess_project(&dir, "Python", "3.12.0".into(), None).1);
    fs::remove_dir_all(dir).unwrap();
}

#[test]
fn partial_ranges() {
    assert!(partial_conflict("Python", &[3, 11], ">=3.12"));
    assert!(!partial_conflict(
        "Python",
        &[3, 11],
        ">3.11.7,!=3.11.8,<3.12"
    ));
    assert!(partial_conflict("Python", &[3, 11], "!=3.11.*"));
    assert!(partial_conflict("rustc", &[1, 79], "1.80"));
    assert!(!partial_conflict("rustc", &[1, 80], "1.80.2"));
    assert_eq!(
        alias(Path::new("."), "Python", "system", "3.10.8"),
        Some(vec![3, 10, 8])
    );
}
