import { repoSlug } from "./diagnostics.js";

import { webCommand } from "./projects.js";

function describeDownload(name, kind, ext) {
  const cli = /(?:^|[-_.])(?:cli|commandline)(?:[-_.]|$)/i.test(name);
  const portable = /portable/i.test(name);
  const format = ext.toUpperCase();
  if (cli)
    return {
      label: "Command-line tool (" + format + ")",
      hint: "Designed for a terminal. It may have no app window.",
    };
  if (portable && ext === "zip")
    return {
      label: "Portable ZIP",
      hint: "Extract the whole folder before opening the program.",
    };
  if (/\.(7z|zip|rar)\.exe$/i.test(name))
    return {
      label: "Self-extracting archive",
      hint: "This file unpacks other files. Follow the project instructions to find the app inside.",
    };
  if (portable && ext === "exe")
    return {
      label: "Portable EXE",
      hint: "This may unpack files into a folder instead of installing the app.",
    };
  if (ext === "exe" && /user[-_.]?setup/i.test(name))
    return {
      label: "Installer for your account",
      hint: "This appears to install for your Windows account only.",
    };
  if (ext === "zip")
    return {
      label: kind,
      hint: "Extract the ZIP first. Check the instructions for which file to open.",
    };
  if (kind === "Windows installer")
    return {
      label: "Installer (" + format + ")",
      hint: "This opens a Windows setup wizard. Review its prompts before installing.",
    };
  if (ext === "exe")
    return {
      label: "Windows program (EXE)",
      hint: "This file may open the app or start an installer.",
    };
  return {
    label: kind,
    hint: "Windows may need App Installer to open this package.",
  };
}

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
    /(^|[._-])(i[3-6]86|386|x86(?![-_]64)|win32|ia32|armv7|32[-_]?bit)([._-]|$)/i.test(
      name,
    )
  )
    return;
  const cpu = ARM ? "arm64" : x64 ? "x64" : null;
  if (cpu && arch && cpu !== arch) return;
  if (ext === "zip" && !/win(?:dows|64)?[._-]|portable/i.test(name)) return;
  const setup =
    ext === "exe" &&
    !/\.(7z|zip|rar)\.exe$/i.test(name) &&
    /setup|installer/i.test(name);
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
    ...describeDownload(name, kind, ext),
    url,
    cpu,
    size: asset.size,
    digest: asset.digest ?? null,
    score,
  };
}

export function fileChoice(plan) {
  const { state, files } = plan;
  const first = files[0];
  if (!first) return { initial: "" };
  if (state === "match") return { initial: first.name };
  if (files.length === 1)
    return {
      initial: first.name,
      warning: !first.cpu
        ? "The publisher didn't specify a processor in the filename. Check the requirements before downloading."
        : !plan.arch
          ? "Hatch couldn't identify your processor. Check that it supports " +
            first.cpu +
            " files."
          : "Check the project's instructions before using this file.",
    };
  let warning = "Check the author's instructions before choosing a file.";
  if (files.some((f) => /user[-_.]?setup/i.test(f.name)))
    warning = "Choose the account installer if only you need the app.";
  else if (
    files.some((f) => f.kind === "Windows installer") &&
    files.some((f) => f.kind === "ZIP archive")
  )
    warning =
      "Choose an installer for guided setup or a ZIP to unpack the files.";
  else if (files.some((f) => /(?:^|[-_.])cli[-_.]/i.test(f.name)))
    warning = "Choose a command-line file only if you want to use a terminal.";
  return { initial: "", warning };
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
  // Same installer in two packaging formats. Keep the MSI as an alternative.
  const second = files[1];
  const pairedInstaller =
    best?.kind === "Windows installer" &&
    /\.exe$/i.test(best.name) &&
    second?.name.toLowerCase() ===
      best.name.slice(0, -4).toLowerCase() + ".msi" &&
    best.score !== files[2]?.score;
  const state = !best
    ? "manual"
    : arch &&
        best.cpu === arch &&
        best.score >= 14 &&
        (best.score !== second?.score || pairedInstaller)
      ? "match"
      : "review";
  return { tag, files, state, arch };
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
    library: /\b(?:python|javascript|typescript|rust|java|go) library\b/i.test(
      String(description || ""),
    ),
  };
}

export function sourcePreview(plan, guide, tools) {
  if (plan.files.length || plan.state === "offline") return null;
  const missing = tools.filter(([, found]) => !found).map(([name]) => name);
  const app = guide.target === "desktop" || guide.target === "browser";
  const python = guide.target === "python";
  const needsGit = missing.includes("Git");
  const canScan = app || python;
  const requirements = needsGit
    ? "Hatch needs Git to save this project."
    : canScan && missing.length
      ? "Hatch couldn’t find " + missing.join(", ") + " on this PC."
      : "";
  const text =
    guide.target === "desktop"
      ? "This project needs to be built first. If setup succeeds, it should open in its own window."
      : guide.target === "browser"
        ? "After setup, this should run in your browser on this PC."
        : python
          ? "Hatch can check the Python files. The project may run in a terminal without opening a window."
          : guide.kind?.startsWith("A command-line tool")
            ? "This runs in a terminal. Check the instructions for the command to use."
            : guide.kind === "A tool for AI assistants"
              ? "This connects to an AI assistant. Follow the project’s instructions to configure it."
              : guide.next ||
                "Hatch can’t tell how to start this project yet. Check the author’s instructions first.";
  return {
    canScan,
    needsGit,
    title: guide.kind || "Check the project instructions",
    text,
    requirements,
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
  if (guide.reason)
    return { label: "Source setup", reason: guide.reason, next: guide.next };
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

// Follow only an explicit workspace start script, never arbitrary script text.
// Fetch at most one additional manifest and never run the commands here.
export async function previewGuide(guide, files, plan, get) {
  const fallback = projectGuide(guide, files, null);
  if (
    plan.files.length ||
    plan.state === "offline" ||
    !files.some((f) => f.name === "package.json")
  )
    return fallback;
  async function manifest(path) {
    try {
      const data = await get("/contents/" + path);
      if (
        data.encoding !== "base64" ||
        typeof data.content !== "string" ||
        data.content.length >= 350000
      )
        return null;
      return JSON.parse(
        new TextDecoder().decode(
          Uint8Array.from(atob(data.content), (c) => c.charCodeAt(0)),
        ),
      );
    } catch {
      return null;
    }
  }
  const pkg = await manifest("package.json");
  const root = projectGuide(guide, files, pkg);
  if (root.kind) return root;
  for (const command of [pkg?.scripts?.dev, pkg?.scripts?.start]) {
    if (typeof command !== "string") continue;
    const match =
      /^(?:pnpm (?:--dir|-C)|npm --prefix|yarn --cwd) ([a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,99}) (?:run )?(dev|start)$/.exec(
        command.trim(),
      );
    if (!match) continue;
    const [, folder, key] = match;
    if (!files.some((f) => f.type === "dir" && f.name === folder)) continue;
    const child = await manifest(folder + "/package.json");
    const script = child?.scripts?.[key];
    if (typeof script !== "string") return root;
    const nested = projectGuide(guide, [], { scripts: { [key]: script } });
    if (!nested.kind) return root;
    return {
      ...nested,
      reason:
        "The project starts " +
        folder +
        " from its main folder. " +
        nested.reason,
    };
  }
  return root;
}

export function terminalDownload(guide, file) {
  return Boolean(
    file &&
    (guide?.kind?.startsWith("A command-line tool") ||
      file.label?.startsWith("Command-line tool")),
  );
}

export function projectGuide(guide, files, pkg) {
  const names = new Set(files.map((f) => f.name));
  const scripts = [
    pkg?.scripts?.dev,
    pkg?.scripts?.start,
    pkg?.scripts?.desktop,
    pkg?.scripts?.["electron:dev"],
    pkg?.scripts?.["electron:start"],
    pkg?.scripts?.["desktop:dev"],
  ].filter((s) => typeof s === "string");
  const has = (key) =>
    typeof pkg?.dependencies?.[key] === "string" ||
    typeof pkg?.devDependencies?.[key] === "string";
  const hint = (kind, next, reason, target) => ({
    ...guide,
    kind,
    next,
    reason,
    target,
  });
  if (
    names.has("tauri.conf.json") ||
    (names.has("src-tauri") &&
      (has("@tauri-apps/cli") || names.has("package.json"))) ||
    scripts.some((s) =>
      /^(electron \.|electron-vite dev|electron-forge start|tauri dev)(?:\s|$)/i.test(
        s.trim(),
      ),
    )
  ) {
    return hint(
      "Likely a desktop app",
      "Expect a separate window after setup. Building it may take a few minutes.",
      "Hatch found a desktop launch command or Tauri project files.",
      "desktop",
    );
  }
  if (guide.kind) return guide;
  if (names.has("streamlit_app.py") || names.has("manage.py"))
    return hint(
      "Likely a Python web app",
      "Follow the project’s Python setup instructions, then open the local address in Running.",
      "Hatch will check the Python entry point after import.",
      "browser",
    );
  if (
    typeof pkg?.bin === "string" ||
    Object.values(pkg?.bin ?? {}).some((v) => typeof v === "string")
  ) {
    return hint(
      "A command-line tool",
      "Expect to use this in a terminal. Check the guide for the command.",
      "The package lists a terminal command.",
    );
  }
  if (!pkg?.private && pkg?.exports && (pkg.types || pkg.main || pkg.module)) {
    return hint(
      "Likely a developer library",
      "Other projects use this code. It may have no app window to open.",
      "The package exports code for other programs to import.",
    );
  }
  if (scripts.some(webCommand)) {
    return hint(
      "Likely a web app",
      "After setup, start the project and choose Open in browser in Running.",
      "A start command in package.json launches a local web server.",
      "browser",
    );
  }
  if (guide.library)
    return hint(
      "Likely a developer library",
      "Other projects use this code. It may have no app window to open.",
      "The project describes itself as a library.",
    );
  if (names.has("app.py") || names.has("main.py"))
    return hint(
      "Likely a Python program",
      "Check Python setup before starting.",
      "Hatch found a common Python entry point.",
      "python",
    );
  return guide;
}

export function downloadAction(file) {
  if (/\.zip$/i.test(file.name)) return "extract";
  if (
    /\.msi$/i.test(file.name) ||
    (/\.exe$/i.test(file.name) && file.kind === "Windows installer")
  )
    return "setup";
  return /\.exe$/i.test(file.name) && file.label === "Portable EXE"
    ? "portable"
    : null;
}
export function installedCandidates(before, after, slug) {
  const simple = (s) =>
    s
      .toLowerCase()
      .replaceAll("+", "plus")
      .replace(/[^a-z0-9]/g, "");
  const key = simple(slug.split("/").pop());
  const old = new Set(before.map((s) => s.toLowerCase()));
  return after.filter((path) => {
    const name = simple(
      path
        .split("\\")
        .pop()
        .replace(/\.exe$/i, ""),
    );
    return (
      !!key &&
      !/^(unins|setup|update|crash)|(?:uninstall|installer|setup|updater?|helper|crashreporter)$/.test(
        name,
      ) &&
      (name === key ||
        (!old.has(path.toLowerCase()) && key.length >= 3 && name.includes(key)))
    );
  });
}

export function suggestedProgram(programs, slug) {
  const exact = installedCandidates(programs, programs, slug);
  return exact.length === 1 ? exact[0] : null;
}

export function initialProgram(programs, slug, action) {
  if (programs.length !== 1) return "";
  return action === "portable" ? programs[0] : suggestedProgram(programs, slug) || "";
}

// Automatic discovery is stricter than the manual list. Never suggest an
// existing installation, partial name or ambiguous result on window focus.
export function newInstallation(before, after, slug) {
  const matches = installedCandidates(before, after, slug);
  const app = initialProgram(matches, slug, "setup");
  if (!app || before.some((path) => path.toLowerCase() === app.toLowerCase()))
    return "";
  return app;
}
