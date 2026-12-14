use super::{client, Account, EXPIRED, FAILED, INVALID};
use reqwest::{Client, Url};
use serde_json::{json, Value};
use tauri::State;

// Only fixed public discovery endpoints can use the saved GitHub session.
enum Route {
    Search(Url),
    Project(String, bool),
}

fn route(input: &str) -> Result<Route, String> {
    let invalid = || INVALID.to_owned();
    if let Some(query) = input.strip_prefix("https://api.github.com/search/repositories?") {
        let mut url = Url::parse("https://api.github.com/search/repositories").unwrap();
        let parsed = Url::parse(input).map_err(|_| invalid())?;
        if query.len() > 2048 || parsed.fragment().is_some() {
            return Err(invalid());
        }
        let mut term = false;
        for (k, v) in parsed.query_pairs() {
            match k.as_ref() {
                "q" if !term && v.len() <= 512 && v.contains(" is:public ") => term = true,
                "per_page" if v == "12" => {}
                "page" if v.parse::<u8>().is_ok_and(|n| (1..=84).contains(&n)) => {}
                "sort" if v == "stars" || v == "updated" => {}
                _ => return Err(invalid()),
            }
            url.query_pairs_mut().append_pair(&k, &v);
        }
        if !term {
            return Err(invalid());
        }
        return Ok(Route::Search(url));
    }
    let rest = input
        .strip_prefix("https://api.github.com/repos/")
        .ok_or_else(invalid)?;
    let slug = rest.strip_suffix("/releases/latest").unwrap_or(rest);
    let full = format!("https://github.com/{slug}");
    let (owner, name) = crate::github::repository(&full)?;
    if format!("{owner}/{name}") != slug {
        return Err(invalid());
    }
    Ok(Route::Project(slug.into(), slug != rest))
}

fn project(data: &Value) -> Option<Value> {
    if data["private"] != false || data["visibility"] != "public" {
        return None;
    }
    let mut output = json!({});
    for field in [
        "full_name",
        "private",
        "description",
        "stargazers_count",
        "forks_count",
        "language",
        "license",
        "archived",
        "disabled",
        "fork",
        "pushed_at",
    ] {
        output[field] = data[field].clone();
    }
    Some(output)
}
fn results(data: &Value) -> Result<Value, String> {
    let items = data["items"]
        .as_array()
        .ok_or(INVALID)?
        .iter()
        .filter_map(project)
        .collect::<Vec<_>>();
    Ok(
        json!({"items":items,"total_count":data["total_count"],"incomplete_results":data["incomplete_results"]}),
    )
}
async fn get(c: &Client, url: Url, token: &str) -> Result<Value, String> {
    let mut r = c
        .get(url)
        .bearer_auth(token)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|_| FAILED)?;
    let mut result = json!({"status":r.status().as_u16()});
    for name in ["x-ratelimit-reset", "x-ratelimit-remaining", "retry-after"] {
        if let Some(value) = r.headers().get(name).and_then(|v| v.to_str().ok()) {
            result["headers"][name] = json!(value);
        }
    }
    if r.status().as_u16() == 200 {
        let mut bytes = Vec::new();
        while let Some(chunk) = r.chunk().await.map_err(|_| FAILED)? {
            if bytes.len() + chunk.len() > 4 * 1024 * 1024 {
                return Err(INVALID.into());
            }
            bytes.extend_from_slice(&chunk);
        }
        result["body"] = serde_json::from_slice(&bytes).map_err(|_| INVALID)?;
    }
    Ok(result)
}
#[tauri::command]
pub async fn discover_public(
    account: State<'_, Account>,
    login: String,
    url: String,
) -> Result<Value, String> {
    let route = route(&url)?;
    let generation = {
        let s = account.0.lock().unwrap();
        if s.token.is_empty() || s.profile["login"] != login {
            return Err(EXPIRED.into());
        }
        s.generation
    };
    let c = client()?;
    let account = &*account;
    let c = &c;
    let fetch = |url: Url| async move {
        let token = account.access(generation, None).await?;
        let result = get(c, url.clone(), &token).await?;
        if result["status"] != 401 {
            return Ok::<_, String>(result);
        }
        let renewed = account.access(generation, Some(&token)).await?;
        get(c, url, &renewed).await
    };
    let answer = match route {
        Route::Search(url) => {
            let mut res = fetch(url).await?;
            if res["status"] == 200 {
                res["body"] = results(&res["body"])?;
            }
            res
        }
        Route::Project(slug, release) => {
            let base = format!("https://api.github.com/repos/{slug}");
            let mut res = fetch(Url::parse(&base).map_err(|_| INVALID)?).await?;
            if res["status"] == 200 {
                let Some(repo) = project(&res["body"]) else {
                    return Ok(json!({"status":404}));
                };
                if !repo["full_name"]
                    .as_str()
                    .is_some_and(|s| s.eq_ignore_ascii_case(&slug))
                {
                    return Err(INVALID.into());
                }
                if release {
                    if account.0.lock().unwrap().generation != generation {
                        return Err(EXPIRED.into());
                    }
                    res =
                        fetch(Url::parse(&format!("{base}/releases/latest")).map_err(|_| INVALID)?)
                            .await?;
                    res["repo"] = repo;
                } else {
                    res["body"] = repo;
                }
            }
            res
        }
    };
    if account.0.lock().unwrap().generation != generation {
        return Err(EXPIRED.into());
    }
    Ok(answer)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn fixed_public_routes_only() {
        let base = "https://api.github.com/repos/demo/app";
        assert!(matches!(route(base), Ok(Route::Project(_, false))));
        assert!(matches!(
            route(&format!("{base}/releases/latest")),
            Ok(Route::Project(_, true))
        ));
        for bad in [
            "https://example.org/repos/demo/app",
            "https://api.github.com/user",
            "https://api.github.com/repos/demo/../private",
            "https://api.github.com/repos/demo/app?x=1",
            "https://api.github.com/search/repositories?q=is:private",
            "https://api.github.com/repos/demo/app/contents",
        ] {
            assert!(route(bad).is_err())
        }
        assert!(matches!(route("https://api.github.com/search/repositories?q=notes+is%3Apublic+archived%3Afalse&per_page=12&page=1"),Ok(Route::Search(_))))
    }
    #[test]
    fn public_metadata_only() {
        let response=results(&json!({"items":[{"private":true,"visibility":"private"},{"private":false,"visibility":"internal"},{"private":false,"visibility":"public","full_name":"demo/app","permissions":{"admin":true}}]})).unwrap();
        let items = response["items"].as_array().unwrap();
        assert_eq!(items.len(), 1);
        assert!(items[0].get("permissions").is_none());
        assert_eq!(items[0]["full_name"], "demo/app");
    }
}
