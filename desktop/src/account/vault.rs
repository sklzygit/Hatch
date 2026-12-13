use super::*;
use windows_sys::Win32::{
    Foundation::{GetLastError, ERROR_NOT_FOUND},
    Security::Credentials::*,
};

fn target(id: &str) -> Vec<u16> {
    format!("Hatch/GitHub/{id}\0").encode_utf16().collect()
}

pub(super) fn save(id: &str, token: &str, profile: &Value) -> Result<(), String> {
    let mut key = target(id);
    let mut bytes = json!([token, profile]).to_string().into_bytes();
    let credential = CREDENTIALW {
        Type: CRED_TYPE_GENERIC,
        TargetName: key.as_mut_ptr(),
        Persist: CRED_PERSIST_LOCAL_MACHINE,
        CredentialBlobSize: bytes.len() as u32,
        CredentialBlob: bytes.as_mut_ptr(),
        ..Default::default()
    };
    // Windows copies the credential synchronously while both buffers are alive.
    if unsafe { CredWriteW(&credential, 0) } == 0 {
        return Err("Windows Credential Manager couldn't save your sign-in. Check Windows settings and try again.".into());
    }
    Ok(())
}

pub(super) fn restore(id: &str) -> Option<Account> {
    let mut ptr = std::ptr::null_mut();
    if unsafe { CredReadW(target(id).as_ptr(), CRED_TYPE_GENERIC, 0, &mut ptr) } == 0 {
        return None;
    }
    // CredReadW returns one allocation including the blob. Decode to owned values before freeing.
    let data = unsafe {
        let c = &*ptr;
        let parsed = if c.CredentialBlob.is_null() {
            None
        } else {
            serde_json::from_slice::<(String, Value)>(std::slice::from_raw_parts(
                c.CredentialBlob,
                c.CredentialBlobSize as usize,
            ))
            .ok()
        };
        CredFree(ptr.cast());
        parsed
    };
    let (token, profile) = data?;
    field(&profile, "login").ok()?;
    if token.is_empty() {
        return None;
    }
    Some(Account(Mutex::new(Session {
        token,
        profile,
        ..Default::default()
    })))
}

pub(super) fn clear(id: &str) -> Result<(), String> {
    if unsafe {
        CredDeleteW(target(id).as_ptr(), CRED_TYPE_GENERIC, 0) == 0
            && GetLastError() != ERROR_NOT_FOUND
    } {
        return Err(
            "Windows couldn't remove your saved sign-in. Please try signing out again.".into(),
        );
    }
    Ok(())
}

#[test]
fn restart_and_sign_out() {
    let id = format!("fixture-{}", std::process::id());
    let profile = json!({"login":"fixture"});
    save(&id, "test-only", &profile).unwrap();
    let account = restore(&id).unwrap();
    assert_eq!(account.0.lock().unwrap().profile, profile);
    assert_eq!(account.0.lock().unwrap().token, "test-only");
    assert!(account.token_for("owner/private").is_none());
    account.sign_out(&id).unwrap();
    assert!(restore(&id).is_none());
    clear(&id).unwrap();
}
