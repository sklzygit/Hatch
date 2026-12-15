import { sourceFor, saveSource, validVersion } from "./appUpdates.js";
import { suggestedProgram } from "./releases.js";
import { repoSlug } from "./diagnostics.js";

const key = "hatch.pendingInstall.v1";
function recent(storage) {
  try {
    const rows = JSON.parse(storage.getItem(key));
    return Array.isArray(rows)
      ? rows.filter(
          ({ slug, tag, time }) =>
            typeof slug === "string" &&
            repoSlug("https://github.com/" + slug) === slug &&
            validVersion(tag) &&
            Number.isSafeInteger(time) &&
            time <= Date.now() &&
            time > Date.now() - 86400000,
        )
      : [];
  } catch {
    return [];
  }
}
export function rememberInstaller(slug, tag, storage = localStorage) {
  try {
    const rows = recent(storage).filter(
      (r) => r.slug.toLowerCase() !== slug.toLowerCase(),
    );
    storage.setItem(
      key,
      JSON.stringify([{ slug, tag, time: Date.now() }, ...rows].slice(0, 10)),
    );
  } catch {
    /* Direct linking also works without a pending record. */
  }
}
export function pendingSource(path, storage = localStorage) {
  if (!path || sourceFor(path, storage)) return null;
  const matches = recent(storage).filter((r) =>
    suggestedProgram([path], r.slug),
  );
  return matches.length === 1 ? matches[0] : null;
}
export function linkInstaller(path, slug, tag, apps, storage = localStorage) {
  const existing = sourceFor(path, storage);
  if (existing) return existing.slug.toLowerCase() === slug.toLowerCase();
  if (!validVersion(tag) || repoSlug("https://github.com/" + slug) !== slug)
    return false;
  const app = apps.find((a) => a.path.toLowerCase() === path.toLowerCase());
  if (!app || app.ready === false) return false;
  const version = validVersion(app.version) ? app.version : tag;
  saveSource(path, { slug, version, auto: false }, storage);
  try {
    storage.setItem(
      key,
      JSON.stringify(
        recent(storage).filter(
          (r) => r.slug.toLowerCase() !== slug.toLowerCase(),
        ),
      ),
    );
  } catch {}
  return true;
}
