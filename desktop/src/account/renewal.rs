use super::*;
use std::time::{SystemTime, UNIX_EPOCH};

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

impl Session {
    pub(super) fn tokens(&mut self, data: &Value) -> Result<(), String> {
        let token = field(data, "access_token")?.to_owned();
        let (refresh, expires) =
            if data.get("expires_in").is_some() || data.get("refresh_token").is_some() {
                let ttl = data["expires_in"]
                    .as_u64()
                    .filter(|n| *n > 0)
                    .ok_or(INVALID)?;
                (
                    field(data, "refresh_token")?.to_owned(),
                    now().saturating_add(ttl),
                )
            } else {
                (String::new(), 0)
            };
        self.token = token;
        self.refresh = refresh;
        self.expires = expires;
        Ok(())
    }
}

async fn exchange(refresh: String) -> Result<Value, String> {
    let response = post(
        &client()?,
        "https://github.com/login/oauth/access_token",
        &[
            ("client_id", client_id()),
            ("grant_type", "refresh_token"),
            ("refresh_token", &refresh),
        ],
    )
    .header("Accept", "application/json")
    .send()
    .await
    .map_err(|_| FAILED)?;
    let status = response.status().as_u16();
    match status {
        200 | 400 => {
            let data: Value = serde_json::from_slice(&response.bytes().await.map_err(|_| FAILED)?)
                .map_err(|_| INVALID)?;
            if status == 400 && data.get("error").is_none() {
                return Err(FAILED.into());
            }
            Ok(data)
        }
        401 => Err(EXPIRED.into()),
        _ => Err(FAILED.into()),
    }
}

impl Account {
    pub(crate) async fn private_access(&self, slug: &str) -> Result<Option<String>, String> {
        let generation = {
            let s = self.0.lock().unwrap();
            if !s.private.contains(&slug.to_ascii_lowercase()) {
                return Ok(None);
            }
            s.generation
        };
        self.access(generation, None).await?;
        let s = self.0.lock().unwrap();
        if s.generation != generation {
            return Err(EXPIRED.into());
        }
        Ok(s.private
            .contains(&slug.to_ascii_lowercase())
            .then(|| s.token.clone()))
    }

    pub(super) async fn access(
        &self,
        generation: u64,
        rejected: Option<&str>,
    ) -> Result<String, String> {
        self.access_with(client_id(), generation, rejected, exchange)
            .await
    }

    async fn access_with<F: std::future::Future<Output = Result<Value, String>>>(
        &self,
        id: &str,
        generation: u64,
        rejected: Option<&str>,
        send: impl FnOnce(String) -> F,
    ) -> Result<String, String> {
        // GitHub rotates both tokens. Only one caller can spend the current refresh token.
        let _guard = self.1.lock().await;
        let refresh = {
            let mut s = self.0.lock().unwrap();
            if s.generation != generation || s.token.is_empty() {
                return Err(EXPIRED.into());
            }
            if s.dirty {
                vault::save(id, &s)?;
                s.dirty = false;
            }
            let due = s.expires != 0 && s.expires <= now() + 300;
            if !due && rejected != Some(s.token.as_str()) {
                return Ok(s.token.clone());
            }
            s.refresh.clone()
        };
        let result = if refresh.is_empty() {
            Err(EXPIRED.to_owned())
        } else {
            send(refresh).await
        };
        let mut s = self.0.lock().unwrap();
        if s.generation != generation {
            return Err(EXPIRED.into());
        }
        let revoked = match &result {
            Err(e) => e == EXPIRED,
            Ok(data) => matches!(
                data["error"].as_str(),
                Some("bad_refresh_token" | "invalid_grant" | "expired_token")
            ),
        };
        if revoked {
            vault::clear(id)?;
            *s = Session {
                generation: generation + 1,
                ..Default::default()
            };
            return Err(EXPIRED.into());
        }
        let data = result?;
        if data.get("error").is_some() {
            return Err(FAILED.into());
        }
        s.tokens(&data)?;
        // Keep the rotated pair in memory if Windows temporarily refuses the write.
        s.dirty = true;
        vault::save(id, &s)?;
        s.dirty = false;
        Ok(s.token.clone())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    fn fixture(name: &str) -> (String, Account) {
        let id = format!("renewal-test-{}-{name}", std::process::id());
        let account = Account::default();
        {
            let mut s = account.0.lock().unwrap();
            s.profile = json!({"login":"demo"});
            s.tokens(&json!({"access_token":"old","refresh_token":"first","expires_in":30}))
                .unwrap();
            s.remember(&[json!({"slug":"demo/private","private":true})]);
            vault::save(&id, &s).unwrap();
        }
        (id, account)
    }

    fn rotated() -> Value {
        json!({"access_token":"new","refresh_token":"second","expires_in":28800})
    }

    #[tokio::test]
    async fn parallel_calls_rotate_once_and_survive_restart() {
        let (id, account) = fixture("parallel");
        let calls = AtomicUsize::new(0);
        let calls = &calls;
        let exchange = |token: String| async move {
            assert_eq!(token, "first");
            calls.fetch_add(1, Ordering::SeqCst);
            tokio::task::yield_now().await;
            Ok(rotated())
        };
        let (a, b) = tokio::join!(
            account.access_with(&id, 0, None, exchange),
            account.access_with(&id, 0, Some("old"), exchange)
        );
        assert_eq!(a.unwrap(), "new");
        assert_eq!(b.unwrap(), "new");
        assert_eq!(calls.load(Ordering::SeqCst), 1);
        assert_eq!(
            account
                .private_access("demo/private")
                .await
                .unwrap()
                .as_deref(),
            Some("new")
        );
        let restored = vault::restore(&id).unwrap();
        assert_eq!(restored.0.lock().unwrap().refresh, "second");
        assert!(restored
            .private_access("demo/private")
            .await
            .unwrap()
            .is_none());
        assert_eq!(
            restored.access_with(&id, 0, None, exchange).await.unwrap(),
            "new"
        );
        assert_eq!(calls.load(Ordering::SeqCst), 1);
        restored.sign_out(&id).unwrap();
    }

    #[tokio::test]
    async fn logout_during_refresh_cannot_restore_session() {
        let (id, account) = fixture("logout");
        let result = account
            .access_with(&id, 0, None, |_| async {
                account.sign_out(&id).unwrap();
                Ok(rotated())
            })
            .await;
        assert_eq!(result.unwrap_err(), EXPIRED);
        assert!(vault::restore(&id).is_none());
        assert!(account.0.lock().unwrap().token.is_empty());
    }

    #[tokio::test]
    async fn transient_failures_preserve_credentials_but_revocation_clears_them() {
        let (id, account) = fixture("failures");
        for reply in [
            Err(FAILED.to_owned()),
            Ok(json!({"error":"temporarily_unavailable"})),
            Ok(json!({"access_token":"incomplete","expires_in":1000})),
        ] {
            assert!(account
                .access_with(&id, 0, None, |_| async { reply })
                .await
                .is_err());
            assert_eq!(
                vault::restore(&id).unwrap().0.lock().unwrap().refresh,
                "first"
            );
            assert_eq!(account.0.lock().unwrap().token, "old");
        }
        let result = account
            .access_with(&id, 0, None, |_| async {
                Ok(json!({"error":"bad_refresh_token"}))
            })
            .await;
        assert_eq!(result.unwrap_err(), EXPIRED);
        assert!(vault::restore(&id).is_none());
    }

    #[tokio::test]
    async fn early_rejection_renews_even_before_deadline() {
        let (id, account) = fixture("early");
        account.0.lock().unwrap().expires = now() + 7200;
        let result = account
            .access_with(&id, 0, Some("old"), |_| async { Ok(rotated()) })
            .await;
        assert_eq!(result.unwrap(), "new");
        account.sign_out(&id).unwrap();
    }

    #[tokio::test]
    async fn older_sessions_are_usable_until_rejected() {
        let id = format!("legacy-test-{}", std::process::id());
        let account = Account::default();
        account
            .0
            .lock()
            .unwrap()
            .tokens(&json!({"access_token":"old"}))
            .unwrap();
        let no_exchange = |_| async { panic!("no refresh token available") };
        assert_eq!(
            account
                .access_with(&id, 0, None, no_exchange)
                .await
                .unwrap(),
            "old"
        );
        assert_eq!(
            account
                .access_with(&id, 0, Some("old"), no_exchange)
                .await
                .unwrap_err(),
            EXPIRED
        );
    }
}
