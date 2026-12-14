import { repoSlug } from "./diagnostics.js";
import { releasePlan, fileChoice } from "./releases.js";
export function repository(value) {
  const text = value.trim();
  return repoSlug(text.includes("://") ? text : "https://github.com/" + text);
}
export function report(slug, release, arch) {
  const plan = releasePlan(slug, release, arch);
  const verdict = {
    match: "Windows download identified",
    review: "Users need to choose a file",
    manual: "No clear Windows download",
    source: "Source code only",
    none: "No stable release found",
  }[plan.state];
  const advice = {
    match:
      "Keep the platform and processor in each filename. Test the installer on a clean PC before publishing.",
    review:
      "Use distinct names for installers and portable archives. Include the target processor in each filename.",
    manual:
      "Check the release tag and filenames. Use a simple version tag and label Windows builds with their processor.",
    source:
      "Attach a Windows installer or portable ZIP as a release asset. GitHub’s automatic source archives don’t contain your built app.",
    none: "Publish a stable release with a Windows build, or document the source setup in your README.",
  }[plan.state];
  const link = "https://openhatch.app/open.html#" + slug;
  return {
    verdict,
    advice,
    link,
    plan,
    choice: fileChoice(plan).initial,
    badge:
      "[![Open with Hatch](https://openhatch.app/open-with-hatch.svg)](" +
      link +
      ")",
  };
}
export async function inspect(slug, signal, request = fetch) {
  async function get(suffix, optional = false) {
    const res = await request("https://api.github.com/repos/" + slug + suffix, {
      signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
    });
    if (optional && res.status === 404) return null;
    if (!res.ok)
      throw Error(
        res.status === 404
          ? "No public repository found. Check the owner and name."
          : [403, 429].includes(res.status)
            ? "GitHub limited requests. Try again later."
            : "GitHub is unavailable. Try again later.",
      );
    return res.json();
  }
  const repo = await get("");
  if (
    repo.private !== false ||
    typeof repo.full_name !== "string" ||
    repo.full_name.toLowerCase() !== slug.toLowerCase() ||
    repository(repo.full_name) !== repo.full_name
  )
    throw Error("Check the public repository address.");
  return {
    slug: repo.full_name,
    description: repo.description,
    release: await get("/releases/latest", true),
  };
}
