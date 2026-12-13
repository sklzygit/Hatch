//! Read presentation data only. No project-provided paths or commands.
use base64::{engine::general_purpose::STANDARD, Engine};
use serde_json::{json, Value};
use std::{
    fs,
    io::{Cursor, Read},
    path::Path,
    ptr::null_mut,
};
use windows_sys::Win32::{
    Graphics::Gdi::*,
    Storage::FileSystem::*,
    UI::{Shell::ExtractIconExW, WindowsAndMessaging::*},
};

fn text(s: &str, n: usize) -> Option<String> {
    let value: String = s
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .filter(|c| {
            !c.is_control() && !matches!(*c,'\u{202a}'..='\u{202e}'|'\u{2066}'..='\u{2069}')
        })
        .take(n)
        .collect();
    (!value.is_empty()).then_some(value)
}
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain([0]).collect()
}

fn version_data(path: &[u16]) -> Option<Vec<u32>> {
    // SAFETY: path is NUL terminated and the DWORD-aligned buffer holds at least size bytes.
    unsafe {
        let size = GetFileVersionInfoSizeW(path.as_ptr(), null_mut());
        if !(1..=2_097_152).contains(&size) {
            return None;
        }
        let mut data = vec![0u32; (size as usize).div_ceil(4)];
        (GetFileVersionInfoW(path.as_ptr(), 0, size, data.as_mut_ptr().cast()) != 0).then_some(data)
    }
}
fn field(data: &[u32], key: &str, binary: bool) -> Option<Vec<u16>> {
    let mut ptr = null_mut();
    let mut size = 0;
    // SAFETY: data comes from GetFileVersionInfoW. Query results borrow this buffer.
    if unsafe {
        VerQueryValueW(
            data.as_ptr().cast(),
            wide(key).as_ptr(),
            &mut ptr,
            &mut size,
        )
    } == 0
    {
        return None;
    }
    let offset = (ptr as usize).checked_sub(data.as_ptr() as usize)?;
    let bytes = (size as usize).checked_mul(if binary { 1 } else { 2 })?;
    if bytes > 4096 || offset.checked_add(bytes)? > std::mem::size_of_val(data) {
        return None;
    }
    // SAFETY: the range above lies entirely within the initialized allocation.
    let slice =
        unsafe { std::slice::from_raw_parts(data.as_ptr().cast::<u8>().add(offset), bytes) };
    Some(
        slice
            .chunks_exact(2)
            .map(|b| u16::from_le_bytes([b[0], b[1]]))
            .collect(),
    )
}
fn product(data: &[u32]) -> (Option<String>, Option<String>) {
    let translations = field(data, r"\VarFileInfo\Translation", true).unwrap_or_default();
    let mut prefixes: Vec<_> = translations
        .chunks_exact(2)
        .take(8)
        .map(|t| format!("{:04x}{:04x}", t[0], t[1]))
        .collect();
    prefixes.extend(["040904b0".into(), "040904e4".into()]);
    let lookup = |key: &str| {
        prefixes.iter().find_map(|lang| {
            let v = field(data, &format!(r"\StringFileInfo\{lang}\{key}"), false)?;
            text(String::from_utf16_lossy(&v).trim_end_matches('\0'), 80)
        })
    };
    (
        lookup("ProductName").or_else(|| lookup("FileDescription")),
        lookup("ProductVersion").or_else(|| lookup("FileVersion")),
    )
}
fn png_url(pixels: &[u8]) -> Option<String> {
    let mut bytes = Vec::new();
    let mut encoder = png::Encoder::new(&mut bytes, 32, 32);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    encoder.write_header().ok()?.write_image_data(pixels).ok()?;
    Some(format!("data:image/png;base64,{}", STANDARD.encode(bytes)))
}
fn icon(path: &[u16]) -> Option<String> {
    let mut handle = null_mut();
    let mut pixels = [0u8; 4096];
    // SAFETY: extract a single icon from the absolute NUL-terminated filename.
    // The private memory DC owns no selected bitmap when its handles are freed.
    unsafe {
        if ExtractIconExW(path.as_ptr(), 0, &mut handle, null_mut(), 1) != 1 || handle.is_null() {
            return None;
        }
        let dc = CreateCompatibleDC(null_mut());
        if dc.is_null() {
            DestroyIcon(handle);
            return None;
        }
        let info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: 32,
                biHeight: -32,
                biPlanes: 1,
                biBitCount: 32,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut bits = null_mut();
        let bitmap = CreateDIBSection(dc, &info, DIB_RGB_COLORS, &mut bits, null_mut(), 0);
        let mut drawn = false;
        if !bitmap.is_null() {
            let old = SelectObject(dc, bitmap);
            if !old.is_null() {
                std::ptr::write_bytes(bits.cast::<u8>(), 0, pixels.len());
                drawn = DrawIconEx(dc, 0, 0, handle, 32, 32, 0, null_mut(), DI_NORMAL) != 0;
                GdiFlush();
                std::ptr::copy_nonoverlapping(bits.cast::<u8>(), pixels.as_mut_ptr(), pixels.len());
                SelectObject(dc, old);
            }
            DeleteObject(bitmap);
        }
        DeleteDC(dc);
        DestroyIcon(handle);
        if !drawn {
            return None;
        }
    }
    if pixels.chunks_exact(4).all(|p| p[3] == 0) {
        return None;
    }
    for px in pixels.chunks_exact_mut(4) {
        px.swap(0, 2);
        let alpha = px[3] as u16;
        for c in &mut px[..3] {
            *c = (u16::from(*c) * 255)
                .checked_div(alpha)
                .unwrap_or(0)
                .min(255) as u8;
        }
    }
    png_url(&pixels)
}
pub fn app(path: &str, ready: bool) -> Value {
    let mut row = json!({"path":path,"ready":ready});
    if ready {
        let path = wide(path);
        let (name, version) = version_data(&path)
            .as_deref()
            .map(product)
            .unwrap_or_default();
        row["product"] = json!(name);
        row["version"] = json!(version);
        row["icon"] = json!(icon(&path));
    }
    row
}

fn local(root: &Path, file: &str, limit: u64) -> Option<Vec<u8>> {
    use std::os::windows::fs::MetadataExt;
    let mut path = root.to_path_buf();
    for part in file.split('/') {
        path.push(part);
        if path.symlink_metadata().ok()?.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
            return None;
        }
    }
    let meta = fs::metadata(&path).ok()?;
    if !meta.is_file() || meta.len() > limit {
        return None;
    }
    let mut out = Vec::new();
    fs::File::open(path)
        .ok()?
        .take(limit + 1)
        .read_to_end(&mut out)
        .ok()?;
    (out.len() <= limit as usize).then_some(out)
}

fn thumbnail(data: Vec<u8>) -> Option<String> {
    let mut decoder = png::Decoder::new(Cursor::new(data));
    decoder.set_transformations(png::Transformations::normalize_to_color8());
    let mut reader = decoder.read_info().ok()?;
    let (w, h) = reader.info().size();
    if w != h || !(16..=1024).contains(&w) || reader.info().animation_control.is_some() {
        return None;
    }
    let mut buf = vec![0; reader.output_buffer_size()?];
    let info = reader.next_frame(&mut buf).ok()?;
    let channels = match info.color_type {
        png::ColorType::Rgba => 4,
        png::ColorType::Rgb => 3,
        _ => return None,
    };
    let mut pixels = [255; 4096];
    for (i, p) in pixels.chunks_exact_mut(4).enumerate() {
        let x = (i % 32) * w as usize / 32;
        let y = (i / 32) * h as usize / 32;
        let start = (y * w as usize + x) * channels;
        p[..channels].copy_from_slice(buf.get(start..start + channels)?);
    }
    png_url(&pixels)
}

pub fn project(root: &Path, report: &mut Value) {
    let mut title = None;
    let mut description = None;
    let mut version = None;
    for file in ["package.json", "pyproject.toml", "Cargo.toml"] {
        let Some(bytes) = local(root, file, 512 * 1024) else {
            continue;
        };
        let Ok(raw) = std::str::from_utf8(&bytes) else {
            continue;
        };
        let raw = raw.trim_start_matches('\u{feff}');
        let data = if file == "package.json" {
            serde_json::from_str::<Value>(raw).ok()
        } else {
            toml::from_str::<toml::Value>(raw)
                .ok()
                .and_then(|v| serde_json::to_value(v).ok())
                .and_then(|v| {
                    v.get("project")
                        .or_else(|| v.get("package"))
                        .or_else(|| v.pointer("/tool/poetry"))
                        .cloned()
                })
        };
        let Some(data) = data else { continue };
        title = title.or_else(|| {
            data["productName"]
                .as_str()
                .or_else(|| data["name"].as_str())
                .and_then(|x| text(x, 80))
        });
        description =
            description.or_else(|| data["description"].as_str().and_then(|x| text(x, 160)));
        version = version.or_else(|| data["version"].as_str().and_then(|x| text(x, 32)));
    }
    if let Some(title) = title {
        if root.file_name().and_then(|f| f.to_str()) == report["name"].as_str() {
            report["name"] = json!(title);
        }
    }
    report["description"] = json!(description);
    report["version"] = json!(version);
    report["icon"] = json!([
        "src-tauri/icons/32x32.png",
        "src-tauri/icons/icon.png",
        "desktop/icons/icon.png",
        "public/favicon.png",
        "public/icon.png",
        "favicon.png",
        "icon.png",
        "assets/icon.png"
    ]
    .iter()
    .find_map(|f| local(root, f, 524288).and_then(thumbnail)));
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reads_windows_metadata_without_launching() {
        let path = std::path::PathBuf::from(std::env::var_os("SystemRoot").unwrap())
            .join("System32")
            .join("notepad.exe");
        let row = app(path.to_str().unwrap(), true);
        assert!(row["product"].as_str().is_some());
        assert!(row["version"].as_str().is_some());
        assert!(row["icon"]
            .as_str()
            .is_some_and(|s| s.starts_with("data:image/png;base64,")));
        assert!(app("missing", false)["icon"].is_null());
    }
    #[test]
    fn handles_missing_metadata_and_untrusted_icons() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        let mut row = json!({"name":root.file_name().unwrap().to_str().unwrap()});
        fs::write(root.join("package.json"),r#"{"productName":"Garden Notes","version":"1.2","description":"hello\nworld","icon":"../unrelated.png"}"#).unwrap();
        fs::write(root.join("icon.png"), b"not an image").unwrap();
        project(root, &mut row);
        assert_eq!(row["name"], "Garden Notes");
        assert_eq!(row["description"], "hello world");
        assert!(row["icon"].is_null());
        fs::write(
            root.join("icon.png"),
            include_bytes!("../../extension/icons/48.png"),
        )
        .unwrap();
        fs::write(root.join("package.json"), b"{}").unwrap();
        fs::write(
            root.join("pyproject.toml"),
            "[project]\nname='other'\nversion='1.0'",
        )
        .unwrap();
        project(root, &mut row);
        assert_eq!(row["name"], "Garden Notes");
        assert_eq!(row["version"], "1.0");
        assert!(row["icon"]
            .as_str()
            .unwrap()
            .starts_with("data:image/png;base64,"));
        assert!(row["description"].is_null());
    }
}

// A targeted check for interrupted installs. A missing manifest is a clue,
// not a reason to run the package manager or change a lockfile.
pub fn missing_packages(root: &Path) -> Vec<String> {
    let mut missing = Vec::new();
    if !root.join("node_modules").is_dir()
        || [".pnp.cjs", ".pnp.js", "pnpm-workspace.yaml"]
            .iter()
            .any(|f| root.join(f).exists())
    {
        return missing;
    }
    let Some(data) = local(root, "package.json", 512 * 1024) else {
        return missing;
    };
    let Ok(pkg) = serde_json::from_slice::<Value>(&data) else {
        return missing;
    };
    if pkg.get("workspaces").is_some() {
        return missing;
    }
    let Some(deps) = pkg["dependencies"].as_object() else {
        return missing;
    };
    for name in deps.keys().take(256) {
        let valid = |s: &str| {
            !s.is_empty()
                && s.len() <= 214
                && !s.starts_with('.')
                && !s.ends_with('.')
                && s.bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
        };
        let safe = match name.split_once('/') {
            Some((scope, package)) => scope.strip_prefix('@').is_some_and(valid) && valid(package),
            None => valid(name),
        };
        if !safe || pkg["optionalDependencies"].get(name).is_some() {
            continue;
        }
        let manifest = Path::new("node_modules").join(name).join("package.json");
        if root
            .ancestors()
            .all(|dir| matches!(dir.join(&manifest).try_exists(), Ok(false)))
        {
            missing.push(name.clone());
            if missing.len() == 5 {
                break;
            }
        }
    }
    missing
}

#[test]
fn partial_packages_ignore_optional_and_invalid_names() {
    let tmp = tempfile::tempdir().unwrap();
    let root = tmp.path();
    fs::create_dir_all(root.join("node_modules/good")).unwrap();
    fs::write(root.join("node_modules/good/package.json"), "{}").unwrap();
    fs::write(root.join("package.json"),r#"{"dependencies":{"good":"1","@scope/missing":"2","../bad":"3","optional":"4"},"optionalDependencies":{"optional":"4"}}"#).unwrap();
    assert_eq!(missing_packages(root), ["@scope/missing"]);
    fs::write(root.join(".pnp.cjs"), "").unwrap();
    assert!(missing_packages(root).is_empty());
}
