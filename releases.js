import { repoSlug } from "./diagnostics.js";

// No arbitrary asset URLs. The desktop boundary independently builds this address.
function assetFor(slug, tag, asset, arch) {
  const name = asset?.name;
  if (
    typeof name !== "string" ||
    !/^[a-z0-9][a-z0-9_.-]{0,199}$/i.test(name) ||
    asset.state !== "uploaded" ||
    !Number.isSafeInteger(asset.size) ||
    asset.size <= 0
  )
    return;
  const url =
    "https://github.com/" + slug + "/releases/download/" + tag + "/" + name;
  const actual = asset.browser_download_url;
  const base = "https://github.com/" + slug;
  if (
    typeof actual !== "string" ||
    actual.slice(0, base.length).toLowerCase() !== base.toLowerCase() ||
    actual.slice(base.length) !== url.slice(base.length)
  )
    return;
  const ext = name.split(".").pop().toLowerCase();
  const formats = {
    msi: "Windows installer",
    msix: "Windows app package",
    msixbundle: "Windows app bundle",
    exe: "Windows executable",
    zip: "ZIP archive",
  };
  if (!name.includes(".") || !Object.hasOwn(formats, ext)) return;
  if (
    /linux|darwin|macos|android|freebsd|wasm|symbols|debug|pdb|preinstallkit|source|checksums?|dependencies|portableapps|uninstall|updater|webview2|(?:^|[._-])(sdk|src|test|tests|delta|policy|cli-tools)(?:[._-]|$)/i.test(
      name,
    )
  )
    return;
  const ARM = /(?:arm[-_]?64|aarch64)/i.test(name);
  const x64 = /x86[-_]64|x64|amd64|win64|64[-_]?bit/i.test(name);
  if (
    (ARM && x64) ||
    /(^|[._-])(i[3-6]86|x86(?![-_]64)|win32|ia32|armv7|32[-_]?bit)([._-]|$)/i.test(
      name,
    )
  )
    return;
  const cpu = ARM ? "arm64" : x64 ? "x64" : null;
  if (cpu && arch && cpu !== arch) return;
  if (ext === "zip" && !/win(?:dows|64)?[._-]|portable/i.test(name)) return;
  const setup = ext === "exe" && /setup|installer/i.test(name);
  const kind = setup ? "Windows installer" : formats[ext];
  const score =
    (cpu && arch ? 10 : 0) +
    (setup || ext === "msi"
      ? 5
      : ext.startsWith("msix")
        ? 4
        : ext === "exe"
          ? 3
          : 1);
  return {
    name,
    kind,
    url,
    cpu,
    size: asset.size,
    digest: asset.digest ?? null,
    score,
  };
}

export function releasePlan(slug, release, arch) {
  if (!["x64", "arm64"].includes(arch)) arch = null;
  if (release === undefined) return { state: "offline", files: [] };
  if (
    !release ||
    release.draft ||
    release.prerelease ||
    !Array.isArray(release.assets)
  )
    return { state: "none", files: [] };
  const tag = release.tag_name;
  if (
    !slug ||
    repoSlug("https://github.com/" + slug) !== slug ||
    typeof tag !== "string" ||
    !/^[a-z0-9][a-z0-9_.-]{0,99}$/i.test(tag)
  )
    return { state: "manual", files: [] };
  if (!release.assets.length) return { state: "source", tag, files: [] };
  const files = release.assets
    .map((a) => assetFor(slug, tag, a, arch))
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const best = files[0];
  const state = !best
    ? "manual"
    : arch &&
        best.cpu === arch &&
        best.score >= 14 &&
        best.score !== files[1]?.score
      ? "match"
      : "review";
  return { tag, files, state };
}

// Use the introduction for type hints, not arbitrary examples later in the README.
export function sourceGuide(description, readme) {
  const intro = (
    String(description || "") +
    " " +
    readme.split(/^##\s/m)[0].slice(0, 1800)
  ).replace(/!?\[[^\]]*\]\([^)]*\)/g, " ");
  const mcp = /\bMCP server\b/i.test(intro);
  const cli =
    /\b(?:CLI|command[- ]line (?:tool|utility|interface|app))\b/i.test(intro);
  const desktop = /\b(?:desktop app(?:lication)?|GUI)\b/i.test(intro);
  const section = readme
    .replace(/^```[^]*?^```/gm, "")
    .match(
      /^#{1,4}[ \t]+(quick start|quickstart|getting started|installation|install|setup)[ \t]*\r?$/im,
    )?.[1];
  const kind = desktop
    ? null
    : mcp && cli
      ? "A command-line tool for AI assistants"
      : mcp
        ? "A tool for AI assistants"
        : cli
          ? "A command-line tool"
          : null;
  return {
    kind,
    anchor: section?.toLowerCase().replaceAll(" ", "-") || "readme",
    section,
  };
}

export function setupEstimate(plan, guide, tools) {
  const missing = tools.filter(([, found]) => !found).map(([name]) => name);
  const summary = missing.length
    ? "Hatch couldn't find " + missing.join(", ") + " on this PC."
    : "";
  if (plan.state === "offline")
    return {
      label: "Check unavailable",
      reason: "Hatch could not reach GitHub Releases. Try again later.",
    };
  if (plan.state === "match")
    return {
      label: "Direct download",
      reason:
        "The filename matches your Windows processor. No source setup is needed to download it.",
    };
  if (plan.state === "review")
    return {
      label: "Choose carefully",
      reason:
        "The release files do not point to one clear installer for this PC.",
    };
  if (guide.kind)
    return {
      label: "Follow the guide",
      reason:
        "The project description or README describes a tool with its own setup steps.",
    };
  if (tools.length > 1)
    return {
      label: "Project setup",
      reason:
        "Hatch found project files it can scan. Tool versions and extra requirements are checked after import.",
      next: summary || "Save and scan to check what this project needs.",
    };
  return {
    label: "Setup unclear",
    reason:
      "Hatch could not identify a supported project in the main folder. Check the author's instructions before importing.",
  };
}
