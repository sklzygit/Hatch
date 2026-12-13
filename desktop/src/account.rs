mod vault;
use reqwest::{redirect::Policy, Client};
use serde_json::{json, Value};
use std::{
    collections::HashSet,
    sync::Mutex,
    time::{Duration, Instant},
};
use tauri::State;

#[derive(Default)]
pub struct Account(Mutex<Session>);
#[derive(Default)]
struct Session {
    generation: u64,
    profile: Value,
    token: String,
    private: HashSet<String>,
}
impl Session {
    fn remember(&mut self, repos: &[Value]) {
        for repo in repos {
            if let Some(slug) = repo["slug"].as_str() {
                let key = slug.to_ascii_lowercase();
                if repo["private"] == true {
                    self.private.insert(key);
                } else {
                    self.private.remove(&key);
                }
            }
        }
    }
}
impl Account {
    pub fn restore() -> Self {
        vault::restore(client_id()).unwrap_or_default()
    }
    fn sign_out(&self, id: &str) -> Result<(), String> {
        let mut s = self.0.lock().unwrap();
        vault::clear(id)?;
        *s = Session {
            generation: s.generation + 1,
            ..Default::default()
        };
        Ok(())
    }

    pub(crate) fn token_for(&self, slug: &str) -> Option<String> {
        let s = self.0.lock().unwrap();
        (!s.token.is_empty() && s.private.contains(&slug.to_ascii_lowercase()))
            .then(|| s.token.clone())
    }
}

#[test]
fn private_access_is_session_bound_and_survives_pagination() {
    let account = Account::default();
    let page = json!({"slug":"Owner/First","private":true});
    assert!(account.token_for("owner/first").is_none());
    {
        let mut s = account.0.lock().unwrap();
        s.token = "fixture".into();
        s.remember(&[page]);
        s.remember(&[json!({"slug":"owner/other","private":true})]);
    }
    assert!(account.token_for("owner/first").is_some());
    assert!(account.token_for("owner/first-other").is_none());
    account
        .0
        .lock()
        .unwrap()
        .remember(&[json!({"slug":"owner/first","private":false})]);
    assert!(account.token_for("owner/first").is_none());
    account.sign_out("test-private-access").unwrap();
    assert!(account.token_for("owner/other").is_none());
}
const EXPIRED: &str = "Sign in to GitHub again.";
const FAILED: &str = "Couldn’t reach GitHub. Please try again.";
const INVALID: &str = "GitHub returned an unexpected response.";
fn client() -> Result<Client, String> {
    Client::builder()
        .https_only(true)
        .redirect(Policy::none())
        .timeout(Duration::from_secs(20))
        .user_agent("Hatch-Desktop")
        .build()
        .map_err(|_| FAILED.into())
}
async fn request(req: reqwest::RequestBuilder) -> Result<Value, String> {
    let response = req
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|_| FAILED)?;
    match response.status().as_u16() {
        200 => serde_json::from_slice(&response.bytes().await.map_err(|_| FAILED)?)
            .map_err(|_| INVALID.into()),
        401 => Err(EXPIRED.into()),
        403 | 429 => Err("Check Hatch’s GitHub permissions or try again later.".into()),
        _ => Err(FAILED.into()),
    }
}
fn field<'a>(v: &'a Value, key: &str) -> Result<&'a str, String> {
    v[key]
        .as_str()
        .filter(|s| !s.is_empty())
        .ok_or_else(|| INVALID.into())
}
fn post(c: &Client, url: &str, params: &[(&str, &str)]) -> reqwest::RequestBuilder {
    let mut body = reqwest::Url::parse("https://github.com").unwrap();
    body.query_pairs_mut().extend_pairs(params.iter().copied());
    c.post(url)
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(body.query().unwrap().to_owned())
}
#[tauri::command]
pub fn github_logout(account: State<Account>) -> Result<(), String> {
    account.sign_out(client_id())
}
#[tauri::command]
pub fn github_profile(account: State<Account>) -> Value {
    account.0.lock().unwrap().profile.clone()
}
#[tauri::command]
pub fn github_device_page() -> Result<(), String> {
    crate::open_project_page("https://github.com/login/device")
}
// Public GitHub App identifier. Forks can override it at build time.
fn client_id() -> &'static str {
    option_env!("HATCH_GITHUB_CLIENT_ID")
        .filter(|id| !id.is_empty())
        .unwrap_or("Iv23liqqlmnw64XlAlvr")
}
async fn device_request(c: &Client, id: &str) -> Result<Value, String> {
    request(post(
        c,
        "https://github.com/login/device/code",
        &[("client_id", id)],
    ))
    .await
}
async fn poll(c: &Client, id: &str, secret: &str) -> Result<Value, String> {
    request(post(
        c,
        "https://github.com/login/oauth/access_token",
        &[
            ("client_id", id),
            ("device_code", secret),
            ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
        ],
    ))
    .await
}
#[test]
#[ignore = "contacts GitHub and requests a temporary device code"]
fn live_device_handshake() {
    tauri::async_runtime::block_on(async {
        let c = client().unwrap();
        let device = device_request(&c, client_id()).await.unwrap();
        assert!(field(&device, "user_code").is_ok());
        let secret = field(&device, "device_code").unwrap();
        tokio::time::sleep(Duration::from_secs(
            device["interval"].as_u64().unwrap_or(5).max(5),
        ))
        .await;
        let response = poll(&c, client_id(), secret).await.unwrap();
        assert_eq!(response["error"], "authorization_pending");
    });
}

#[tauri::command]
pub async fn github_login(
    account: State<'_, Account>,
    code: tauri::ipc::Channel<String>,
) -> Result<Value, String> {
    let id = client_id();
    let generation = {
        let mut s = account.0.lock().unwrap();
        s.generation += 1;
        s.generation
    };
    let current = || account.0.lock().unwrap().generation == generation;
    let c = client()?;
    let device = device_request(&c, id).await?;
    if !current() {
        return Err(EXPIRED.into());
    }
    let secret = field(&device, "device_code")?;
    code.send(field(&device, "user_code")?.to_owned())
        .map_err(|_| FAILED)?;
    let mut interval = device["interval"].as_u64().unwrap_or(5).max(5);
    let until =
        Instant::now() + Duration::from_secs(device["expires_in"].as_u64().unwrap_or(900).min(900));
    loop {
        if interval > 900 {
            return Err(EXPIRED.into());
        }
        tokio::time::sleep(Duration::from_secs(interval)).await;
        if !current() || Instant::now() >= until {
            return Err("Sign-in expired. Please start again.".into());
        }
        let response = poll(&c, id, secret).await?;
        match response["error"].as_str() {
            Some("authorization_pending") => continue,
            Some("slow_down") => {
                interval += 5;
                continue;
            }
            Some(_) => return Err("GitHub didn’t approve sign-in. Please start again.".into()),
            None => {}
        }
        let token = field(&response, "access_token")?;
        let user = request(c.get("https://api.github.com/user").bearer_auth(token)).await?;
        let profile = json!({"login":field(&user,"login")?, "avatar":user["avatar_url"].as_str()});
        let mut s = account.0.lock().unwrap();
        if s.generation != generation {
            return Err(EXPIRED.into());
        }
        vault::save(id, token, &profile)?;
        *s = Session {
            generation,
            profile: profile.clone(),
            token: token.to_owned(),
            private: HashSet::new(),
        };
        return Ok(profile);
    }
}
fn entry(repo: &Value) -> Option<Value> {
    let slug = repo["full_name"].as_str()?;
    let url = format!("https://github.com/{slug}");
    let (owner, name) = crate::github::repository(&url).ok()?;
    if format!("{owner}/{name}") != slug {
        return None;
    }
    Some(json!({"slug":slug,"private":repo["private"].as_bool()?}))
}
#[tauri::command]
pub async fn github_repos(
    account: State<'_, Account>,
    starred: bool,
    page: u32,
) -> Result<Value, String> {
    let (token, generation) = {
        let s = account.0.lock().unwrap();
        if s.token.is_empty() {
            return Err(EXPIRED.into());
        }
        (s.token.clone(), s.generation)
    };
    let endpoint = if starred {
        "starred?sort=created"
    } else {
        "repos?sort=updated"
    };
    let result = request(
        client()?
            .get(format!(
                "https://api.github.com/user/{endpoint}&per_page=30&page={}",
                page.max(1)
            ))
            .bearer_auth(token),
    )
    .await;
    if matches!(&result, Err(message) if message == EXPIRED) {
        let mut s = account.0.lock().unwrap();
        if s.generation == generation {
            vault::clear(client_id())?;
            *s = Session {
                generation: generation + 1,
                ..Default::default()
            };
        }
    }
    let result = result?;
    let rows = result.as_array().ok_or(INVALID)?;
    let repos: Vec<_> = rows.iter().filter_map(entry).collect();
    let mut s = account.0.lock().unwrap();
    if s.generation != generation {
        return Err(EXPIRED.into());
    }
    s.remember(&repos);
    Ok(json!({"repos":repos,"more":rows.len()==30}))
}
#[tauri::command]
pub async fn clone_private(
    account: State<'_, Account>,
    slug: String,
    parent: std::path::PathBuf,
) -> Result<std::path::PathBuf, String> {
    let token = account
        .token_for(&slug)
        .ok_or("Choose this repository again from your GitHub account.")?;
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = crate::install::Job::begin()?;
        crate::github::clone_with_auth(
            &format!("https://github.com/{slug}"),
            &parent,
            |_| {},
            Some(&token),
        )
    })
    .await
    .map_err(|_| FAILED)?
}

#[test]
fn validates_private_list_entries() {
    assert_eq!(
        entry(&json!({"full_name":"owner/demo","private":true,"url":"ignored"})),
        Some(json!({"slug":"owner/demo","private":true}))
    );
    for bad in [
        "owner/../demo",
        "owner/repo?token",
        "owner/repo.git",
        "owner/repo/",
    ] {
        assert!(entry(&json!({"full_name":bad,"private":true})).is_none())
    }
    assert!(entry(&json!({"full_name":"owner/repo"})).is_none());
}
