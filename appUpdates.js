import { repoSlug } from "./diagnostics.js";
import { releasePlan } from "./releases.js";

export function compareVersions(installed, latest) {
  const parse = (v) =>
    /^v?\d+(?:\.\d+){1,3}$/i.test(v)
      ? v.replace(/^v/i, "").split(".").map(Number)
      : null;
  if (!installed || !latest) return "Compare manually";
  if (installed === latest) return "Up to date";
  const a = parse(installed),
    b = parse(latest);
  if (!a || !b || ![...a, ...b].every(Number.isSafeInteger))
    return "Compare manually";
  for (let i = 0; i < 4; i++) {
    const delta = (b[i] ?? 0) - (a[i] ?? 0);
    if (delta)
      return delta > 0 ? "Update available" : "Installed version is newer";
  }
  return "Up to date";
}
export function validVersion(v) {
  return typeof v === "string" && /^[a-z0-9][a-z0-9._+-]{0,99}$/i.test(v);
}
export function sourceFor(path, storage = localStorage) {
  try {
    const link = JSON.parse(storage.getItem("appSource:" + path.toLowerCase()));
    if (
      typeof link?.slug === "string" &&
      repoSlug("https://github.com/" + link.slug) === link.slug &&
      validVersion(link.version)
    )
      return link;
  } catch {}
  return null;
}
export function saveSource(path, link, storage = localStorage) {
  const key = "appSource:" + path.toLowerCase();
  if (link) storage.setItem(key, JSON.stringify(link));
  else storage.removeItem(key);
}
export function relocateSource(old, path, storage = localStorage) {
  if (!old || old.toLowerCase() === path?.toLowerCase()) return;
  const link = sourceFor(old, storage);
  if (path) saveSource(path, link, storage);
  saveSource(old, null, storage);
}
export async function checkRelease(slug, arch, request = fetch) {
  if (!slug || repoSlug("https://github.com/" + slug) !== slug)
    throw Error("Check the GitHub address.");
  const res = await request(
    "https://api.github.com/repos/" + slug + "/releases/latest",
    {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    },
  );
  if (res.status === 404)
    throw Error("No public stable release found. Check the repository link.");
  if (res.status === 403 || res.status === 429)
    throw Error("GitHub limited this check. Try again later.");
  if (!res.ok) throw Error("GitHub is unavailable. Try again later.");
  const data = await res.json();
  const plan = releasePlan(slug, data, arch);
  if (
    plan.state === "none" ||
    typeof data?.tag_name !== "string" ||
    !data.tag_name
  )
    throw Error("No stable version to compare.");
  return {
    tag: data.tag_name.slice(0, 150),
    published: Date.parse(data.published_at) || null,
    notes: typeof data.body === "string" ? data.body.slice(0, 6000) : "",
    plan,
  };
}

export function updateSummary(results) {
  const available = results.filter(
    (s) => s === "available" || s === "Update available",
  ).length;
  const attention = results.filter(
    (s) => !s || s === "diverged" || s === "Compare manually",
  ).length;
  return (
    "Checks finished. " +
    available +
    " " +
    (available === 1 ? "item has" : "items have") +
    " updates." +
    (attention ? " " + attention + " to review." : "")
  );
}

export function updateGroup(status) {
  switch (status) {
    case "available":
    case "Update available":
      return "Updates available";
    case "updated":
    case "current":
    case "Up to date":
      return "Up to date";
    case "unlinked":
      return "Set up checks";
    case "unchecked":
      return "Not checked yet";
    default:
      return "Needs attention";
  }
}
