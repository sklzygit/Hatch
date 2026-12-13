use std::{
    fs::File,
    os::windows::{ffi::OsStrExt, io::AsRawHandle},
    path::Path,
    ptr,
};
use windows_sys::Win32::{
    Foundation::*,
    Security::{Cryptography::*, WinTrust::*},
};

fn verdict(status: i32) -> Result<bool, String> {
    match status {
        0 => Ok(true),
        TRUST_E_BAD_DIGEST | CERT_E_REVOKED | TRUST_E_EXPLICIT_DISTRUST => {
            Err("Windows rejected the file signature. Hatch won’t open this download.".into())
        }
        _ => Ok(false),
    }
}

// The caller keeps the verified download open without write or delete sharing.
pub fn check(path: &Path, file: &File) -> Result<Option<String>, String> {
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain(Some(0)).collect();
    let mut info = WINTRUST_FILE_INFO {
        cbStruct: size_of::<WINTRUST_FILE_INFO>() as u32,
        pcwszFilePath: wide.as_ptr(),
        hFile: file.as_raw_handle(),
        ..Default::default()
    };
    let mut data = WINTRUST_DATA {
        cbStruct: size_of::<WINTRUST_DATA>() as u32,
        dwUIChoice: WTD_UI_NONE,
        dwUnionChoice: WTD_CHOICE_FILE,
        Anonymous: WINTRUST_DATA_0 { pFile: &mut info },
        dwStateAction: WTD_STATEACTION_VERIFY,
        dwProvFlags: WTD_CACHE_ONLY_URL_RETRIEVAL,
        ..Default::default()
    };
    let mut action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
    // All input buffers live through CLOSE. Copy the signer before releasing the provider.
    unsafe {
        let status = WinVerifyTrust(
            INVALID_HANDLE_VALUE,
            &mut action,
            ptr::from_mut(&mut data).cast(),
        );
        let result = verdict(status).map(|trusted| {
            if trusted {
                signer(data.hWVTStateData)
            } else {
                None
            }
        });
        data.dwStateAction = WTD_STATEACTION_CLOSE;
        WinVerifyTrust(
            INVALID_HANDLE_VALUE,
            &mut action,
            ptr::from_mut(&mut data).cast(),
        );
        result
    }
}

// Only read the primary signer of the verified chain, never the timestamp authority.
unsafe fn signer(state: HANDLE) -> Option<String> {
    if state.is_null() {
        return None;
    }
    let provider = WTHelperProvDataFromStateData(state);
    if provider.is_null() {
        return None;
    }
    let signer = WTHelperGetProvSignerFromChain(provider, 0, 0, 0);
    if signer.is_null() {
        return None;
    }
    let cert = WTHelperGetProvCertFromChain(signer, 0).as_ref()?.pCert;
    if cert.is_null() {
        return None;
    }
    let mut buffer = [0u16; 512];
    let length = CertGetNameStringW(
        cert,
        CERT_NAME_SIMPLE_DISPLAY_TYPE,
        0,
        ptr::null(),
        buffer.as_mut_ptr(),
        buffer.len() as u32,
    ) as usize;
    if length <= 1 || length >= buffer.len() {
        return None;
    }
    let name = String::from_utf16(&buffer[..length - 1]).ok()?;
    (!name.trim().is_empty() && !name.chars().any(char::is_control)).then_some(name)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_success_can_identify_a_publisher() {
        assert_eq!(verdict(0), Ok(true));
        for code in [TRUST_E_NOSIGNATURE, CERT_E_UNTRUSTEDROOT, 1] {
            assert_eq!(verdict(code), Ok(false));
        }
        for code in [
            TRUST_E_BAD_DIGEST,
            CERT_E_REVOKED,
            TRUST_E_EXPLICIT_DISTRUST,
        ] {
            assert!(verdict(code).is_err());
        }
    }
    #[test]
    fn unsigned_file_has_no_publisher() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("demo.exe");
        std::fs::write(&path, b"no signature").unwrap();
        assert_eq!(check(&path, &File::open(&path).unwrap()), Ok(None));
    }
    #[test]
    #[ignore = "requires a trusted signed Windows executable"]
    fn signed_file() {
        let path = std::path::PathBuf::from(std::env::var_os("HATCH_SIGNED_FIXTURE").unwrap());
        use sha2::{Digest, Sha256};
        let dir = tempfile::tempdir().unwrap();
        let saved = dir
            .path()
            .join("example")
            .with_extension(path.extension().unwrap());
        std::fs::copy(path, &saved).unwrap();
        std::fs::write(
            format!("{}:Zone.Identifier", saved.display()),
            "[ZoneTransfer]\r\nZoneId=3\r\n",
        )
        .unwrap();
        let hash = Sha256::digest(std::fs::read(&saved).unwrap()).into();
        let locked = crate::portable::verified(&saved, hash).unwrap();
        let name = check(&saved, &locked)
            .unwrap()
            .expect("expected embedded Microsoft signature");
        assert!(name.contains("Microsoft"));
    }
}
