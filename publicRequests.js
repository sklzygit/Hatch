import { invoke } from "@tauri-apps/api/core";

const api = "https://api.github.com/repos/";
const cache = new Map();
const pauses = new Map();
const ttl = 300000;
function store(key, body) {
  if (cache.size >= 64) cache.delete(cache.keys().next().value);
  cache.set(key, { body, expires: Date.now() + ttl });
}
function response({ body, status, headers }) {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers,
  });
}
export function publicRequests(login, call = invoke, network = fetch) {
  const scope = (login || "guest:") + "|";
  return async (url, options = {}) => {
    const { signal } = options;
    signal?.throwIfAborted();
    const key = scope + url;
    const search = url.startsWith(
      "https://api.github.com/search/repositories?",
    );
    const latest = url.endsWith("/releases/latest");
    const project =
      url.startsWith(api) && url.slice(api.length).split("/").length === 2;
    const authenticated = login && (search || latest || project);
    const bucket =
      (authenticated ? scope : "guest:|") + (search ? "search" : "core");
    const hit = cache.get(key);
    if (options.cache !== "reload" && hit && hit.expires > Date.now())
      return response({ status: 200, body: hit.body });
    const until = pauses.get(bucket);
    if (until > Date.now())
      return response({
        status: 429,
        headers: {
          "x-ratelimit-reset": String(until / 1000),
          "x-ratelimit-remaining": "0",
        },
      });
    let res;
    if (authenticated) {
      const result = await call("discover_public", { login, url }).catch((error) => {
        if (String(error) === "Sign in to GitHub again.") return {status:401};
        throw Error("Couldn’t check GitHub. Check your connection and try again.");
      });
      signal?.throwIfAborted();
      if (result.status === 401)
        throw Error(
          "Your GitHub session expired. Sign in again or sign out to continue.",
        );
      if (result.repo && latest)
        store(scope + url.slice(0, -"/releases/latest".length), result.repo);
      res = response(result);
    } else
      res = await network(url, {
        ...options,
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
    const remaining = res.headers.get("x-ratelimit-remaining");
    if (
      remaining === "0" ||
      res.status === 429 ||
      res.headers.has("retry-after")
    ) {
      const retry = Number(res.headers.get("retry-after"));
      const reset = Number(res.headers.get("x-ratelimit-reset")) * 1000;
      const now = Date.now();
      pauses.set(
        bucket,
        retry > 0 ? now + retry * 1000 : reset > now ? reset : now + 60000,
      );
    }
    if (res.status === 200 && (project || latest)) {
      const body = await res.json();
      signal?.throwIfAborted();
      if (JSON.stringify(body).length < 512000) store(key, body);
      return response({ status: 200, body });
    }
    return res;
  };
}
