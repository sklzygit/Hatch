import { repoSlug } from "./diagnostics.js";

export function queueAction(job, queue, request) {
  if (!job || !request.file) return "start";
  const matches = (item) =>
    item.slug.toLowerCase() === request.slug.toLowerCase() &&
    item.tag === request.tag &&
    item.file.name === request.file.name;
  if (matches(job)) return "current";
  if (queue.some(matches)) return "queued";
  return queue.length >= 19 ? "full" : "add";
}

export function recentDownloads(items) {
  const result = [],
    seen = new Set();
  if (!Array.isArray(items)) return result;
  for (const item of items) {
    const { slug, status, time } = item ?? {};
    if (
      typeof slug !== "string" ||
      !slug ||
      repoSlug("https://github.com/" + slug) !== slug ||
      ![
        "File check failed",
        "Downloaded",
        "Stopped",
        "Interrupted",
        "Never started",
      ].includes(status) ||
      !Number.isSafeInteger(time) ||
      time <= 0 ||
      time > Date.now() ||
      seen.has(slug.toLowerCase())
    )
      continue;
    seen.add(slug.toLowerCase());
    result.push({ slug, status, time });
    if (result.length === 20) break;
  }
  return result;
}

export function activity(job, queue, history, inspection) {
  if (!job) return history;
  const time = Date.now();
  return recentDownloads([
    {
      slug: job.slug,
      time,
      status:
        inspection === "blocked"
          ? "File check failed"
          : job.path
            ? "Downloaded"
            : job.error
              ? "Stopped"
              : "Interrupted",
    },
    ...queue.map(({ slug }) => ({ slug, time, status: "Never started" })),
    ...history,
  ]);
}
