import {
  moveMember,
  groupNames,
  readGroups,
  writeGroups,
  itemKey,
} from "./collections.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProjects, record } from "./projects.js";

test("collection membership follows relocated shortcuts without moving projects", () => {
  let value;
  const store = { getItem: () => value, setItem: (_, v) => (value = v) };
  const p = { path: "C:/Demo.exe" },
    a = { ...p, app: true };
  writeGroups([{ name: "Home", items: [itemKey(a), itemKey(p)] }], store);
  moveMember("C:/DEMO.exe", "C:/Other.exe", store);
  assert.deepEqual(groupNames(p, readGroups(store)), ["Home"]);
  assert.deepEqual(groupNames(a, readGroups(store)), []);
  assert.deepEqual(
    groupNames({ ...a, path: "C:/other.exe" }, readGroups(store)),
    ["Home"],
  );
  value = '[{"name":1}]';
  assert.deepEqual(readGroups(store), []);
});
test("imports old recent lists without losing trailing slash entries", () => {
  const entries = loadProjects({
    recent: JSON.stringify(["D:/one", "C:/two/"]),
  });
  assert.deepEqual(
    entries.map((p) => p.name),
    ["one", "two"],
  );
});
test("a rescan keeps pins and discards sensitive report details", () => {
  const projects = record([{ path: "C:/EXAMPLE/", pinned: true }], {
    path: "c:\\example",
    name: "example",
    tags: ["Rust"],
    steps: [{ title: "private" }],
    checks: [{ detail: "private" }],
  });
  assert.equal(projects.length, 1);
  assert.equal(projects[0].pinned, true);
  assert.equal(projects[0].issues, 1);
  assert.ok(!JSON.stringify(projects).includes("private"));
});
test("corrupt storage leaves the library available", () => {
  assert.deepEqual(loadProjects({ projects: "{" }), []);
  assert.deepEqual(
    loadProjects({ projects: '[null,{"path":42,"name":"bad","tags":[]}]' }),
    [],
  );
});

import {
  hint,
  localServer,
  repoSlug,
  suggestedProject,
} from "./diagnostics.js";
test("accept only a local URL and a valid port", () => {
  assert.deepEqual(localServer(["Local: http://localhost:5173/"]), {
    port: 5173,
    https: false,
  });
  assert.deepEqual(localServer(["https://127.0.0.1:8443"]), {
    port: 8443,
    https: true,
  });
  for (const url of [
    "http://localhost.evil:3000",
    "http://localhost:8000@other",
    "http://localhost:99999",
    "http://localhost:0",
    "https://example.org:1234",
  ])
    assert.equal(localServer([url]), null);
});
test("give specific hints about failures", () => {
  assert.match(hint(["Error: EADDRINUSE"]).message, /port/);
  assert.equal(hint(["listening"]), null);
});
test("only preview public repository roots", () => {
  assert.equal(
    repoSlug("https://github.com/expressjs/express.git"),
    "expressjs/express",
  );
  for (const x of [
    "https://a@github.com/org/demo",
    "https://github.com/a/b/tree/main",
    "https://github.com/a/..",
  ])
    assert.equal(repoSlug(x), null);
});

import { nextStep, setupQueue } from "./setup.js";

test("guide checks tools before packages and settings, then offers launch", () => {
  const report = {
    checks: [
      { name: "Node.js", ok: false },
      { name: "Environment", ok: false },
    ],
    steps: [
      { command: "npm install" },
      { runtime: "Node.js" },
      { title: "Add these keys to .env: API_URL" },
    ],
    scripts: [{ name: "dev" }],
  };
  assert.equal(nextStep(report).runtime, "Node.js");
  report.steps.splice(1, 1);
  assert.match(nextStep(report).title, /Node.js/);
  report.checks[0].ok = true;
  assert.equal(nextStep(report).action, "packages");
  report.steps.shift();
  assert.equal(nextStep(report).action, "manual");
  assert.match(nextStep(report).detail, /API_URL/);
  assert.equal(nextStep(report, true).action, "demo");
  report.steps = [];
  report.checks[1].ok = true;
  assert.equal(nextStep(report).action, "launch");
  assert.equal(nextStep(report, true).title, "Practice complete");
});

test("guide avoids promising automatic launch or npm for unsupported workflows", () => {
  assert.match(
    nextStep({ checks: [], steps: [], pythonEnv: false }).text,
    /Python/,
  );
  const manual = nextStep({
    checks: [{ name: "Project packages", ok: false }],
    steps: [{ command: "yarn install" }],
  });
  assert.match(manual.title, /manually/);
  assert.equal(manual.action, undefined);
});

test("queue orders tools before reviewed downloads and settings without changing scan data", () => {
  const report = {
    checks: [],
    packageInstall:
      "pnpm install --ignore-scripts --ignore-pnpmfile --frozen-lockfile",
    steps: [
      { title: "Add to .env" },
      { title: "Packages", command: "pnpm install" },
      { title: "Tool", runtime: "Python" },
    ],
  };
  assert.deepEqual(
    setupQueue(report).map((s) => s.title),
    ["Tool", "Packages", "Add to .env"],
  );
  assert.equal(report.steps[0].title, "Add to .env");
  assert.equal(nextStep(report).runtime, "Python");
  report.steps.pop();
  assert.match(nextStep(report).text, /pnpm/);
});

import { folderHint } from "./setup.js";
test("project hints distinguish services and flag conflicting versions", () => {
  assert.match(folderHint({ name: "apps/web", types: ["Node.js"] }), /browser/);
  assert.match(
    folderHint({ name: "", types: ["Docker Compose"] }),
    /containers/,
  );
  const conflict = nextStep({
    steps: [],
    checks: [
      { name: "Node.js", detail: "Conflicting Node.js versions", ok: false },
    ],
  });
  assert.match(conflict.text, /disagree/);
  assert.equal(conflict.action, undefined);
  assert.match(
    nextStep({ checks: [{ name: "Docker CLI", ok: false }], steps: [] }).text,
    /containers/,
  );
});

import { supportReport } from "./diagnostics.js";
test("specific build failures win over trailing symptoms and keep matching evidence", () => {
  const lines = [
    "start",
    "gyp ERR! find VS could not find Visual Studio",
    "command not found",
  ];
  assert.equal(hint(lines).line, 2);
  assert.match(hint(lines).title, /build tools/);
  assert.match(hint(["x".repeat(220) + " WinError 5"]).evidence, /WinError 5/);
  assert.match(hint(["ERR_PNPM_OUTDATED_LOCKFILE"]).title, /lockfile/);
  assert.match(
    hint(["Could not resolve host: test"]).title,
    /connect to the server/,
  );
  assert.match(
    hint(["error: " + String.fromCharCode(27) + "[31mEPERM"]).title,
    /access/,
  );
});
test("reports contain only fixed categories even when matching lines include sensitive data", () => {
  const privateText =
    "C:/Users/person/private TOKEN=not-for-sharing https://example.org/private?token=123";
  assert.equal(
    supportReport("Setup", ["EPERM " + privateText]),
    supportReport("Setup", ["EPERM"]),
  );
  assert.equal(
    supportReport(privateText, [privateText]),
    supportReport("Other", []),
  );
  assert.doesNotMatch(
    supportReport("Clone", ["Permission denied " + privateText]),
    /person|private|TOKEN|123/,
  );
});

import { loadGroups, commandPreview } from "./projects.js";
test("saved launch groups require every folder and show exact commands", () => {
  const targets = [
    { path: "A", script: "main.py" },
    { path: "B", script: "Rust" },
  ];
  const store = { launchGroups: JSON.stringify([{ name: "Pair", targets }]) };
  assert.equal(loadGroups(targets, store).length, 1);
  assert.deepEqual(loadGroups(targets.slice(1), store), []);
  assert.equal(
    commandPreview({ name: "Rust", body: "cargo run" }),
    "cargo run",
  );
  assert.equal(commandPreview({ name: "Go", body: "go run ." }), "go run .");
  assert.match(
    commandPreview({ name: "dev", body: "vite" }),
    /npm --ignore-scripts run dev\n\nvite/,
  );
});

test("link preview rejects reserved paths and unexpected instructions", () => {
  for (const path of [
    "a/CON",
    "a/aux.txt",
    "a/COM1",
    "a/.git",
    "a/path.git.git",
    "a/b?run=yes",
    "a/b#branch",
    "a/b%22",
  ])
    assert.equal(repoSlug("https://github.com/" + path), null);
  assert.equal(
    repoSlug("https://github.com/owner/repo-name.v2"),
    "owner/repo-name.v2",
  );
});

import {
  approvedTarget,
  quickKey,
  fingerprint,
  projectKind,
  newerRelease,
} from "./projects.js";
test("desktop previews and one-click launch reject changed commands or pending setup", async () => {
  const target = {
    name: "Desktop",
    body: "npm --ignore-scripts run tauri -- dev",
    desktop: true,
  };
  const report = { path: "C:/Test", scripts: [target], steps: [] };
  assert.equal(projectKind(report), "Desktop app");
  assert.equal(commandPreview(target), target.body);
  const digest = await fingerprint(report.path, target);
  const storage = {
    getItem: (key) => (key === quickKey(report.path) ? digest : "Desktop"),
  };
  assert.equal(await approvedTarget(report, storage), target);
  assert.equal(
    await approvedTarget({ ...report, missingPackages: ["react"] }, storage),
    null,
  );
  assert.equal(
    await approvedTarget({ ...report, missingPackages: [] }, storage),
    target,
  );
  assert.equal(await approvedTarget({ ...report, steps: [{}] }, storage), null);
  target.body += " changed";
  assert.equal(await approvedTarget(report, storage), null);
});
test("updates compare stable numeric versions only", () => {
  assert(newerRelease("0.4.0", "v0.10.0"));
  for (const tag of ["0.4.0", "v0.3.9", "0.5.0-beta.1", "invalid"])
    assert(!newerRelease("0.4.0", tag));
});

import { releasePlan, sourceGuide } from "./releases.js";
function fixture(...names) {
  return {
    tag_name: "v1",
    assets: names.map((name) => ({
      name,
      size: 1024,
      state: "uploaded",
      browser_download_url:
        "https://github.com/Owner/app/releases/download/v1/" + name,
    })),
  };
}
test("release preview selects one compatible installer and skips unrelated files", () => {
  const r = fixture(
    "setup-arm64.exe",
    "setup-x64.exe",
    "debug-x64.msi",
    "app-linux-x64.zip",
    "app-win32.msi",
    "source.zip",
  );
  for (const cpu of ["x64", "arm64"]) {
    const plan = releasePlan("owner/app", r, cpu);
    assert.equal(plan.state, "match");
    assert.deepEqual(
      plan.files.map((f) => f.name),
      ["setup-" + cpu + ".exe"],
    );
  }
  assert.equal(releasePlan("owner/app", r, null).state, "review");
});
test("ambiguous or portable downloads need manual review", () => {
  for (const r of [
    fixture("setup-x64.exe", "beta-x64.msi"),
    fixture("app-win-x64.zip"),
    fixture("setup.exe"),
  ])
    assert.equal(releasePlan("owner/app", r, "x64").state, "review");
});
test("invalid URLs, missing releases and lookup failures keep source setup available", () => {
  const plan = (r) => releasePlan("owner/app", r, "x64").state;
  const r = fixture("app-x64.msi");
  assert.equal(plan(undefined), "offline");
  assert.equal(plan(null), "none");
  assert.equal(plan({ ...r, prerelease: true }), "none");
  assert.equal(plan({ ...r, draft: true }), "none");
  assert.equal(plan({ ...r, tag_name: "../x" }), "manual");
  for (const bad of [
    "https://other.test/file.msi",
    r.assets[0].browser_download_url.replace("v1", "V1"),
  ]) {
    assert.equal(
      plan({ ...r, assets: [{ ...r.assets[0], browser_download_url: bad }] }),
      "manual",
    );
  }
});

test("release choices preserve a checksum when available", () => {
  const r = fixture("setup-x64.exe");
  const choice = () => releasePlan("owner/app", r, "x64").files[0];
  assert.equal(choice().digest, null);
  r.assets[0].digest = "sha256:" + "f".repeat(64);
  assert.equal(choice().digest, r.assets[0].digest);
});

import {
  compareVersions,
  validVersion,
  sourceFor,
  saveSource,
  relocateSource,
  checkRelease,
} from "./appUpdates.js";
test("app versions compare numeric components and avoid guessing custom tags", () => {
  assert.equal(compareVersions("v1.9.2", "1.10.0"), "Update available");
  assert.equal(compareVersions("1.2", "v1.2.0.0"), "Up to date");
  assert.equal(compareVersions("3.0.1", "2.9.9"), "Installed version is newer");
  for (const tag of [
    "nightly",
    "1.2-rc1",
    "release_2025",
    "9007199254740992.1",
  ])
    assert.equal(compareVersions("1.2", tag), "Compare manually");
  assert.ok(!validVersion(" ") && validVersion("v1.4.0"));
});
test("tracking follows a moved app and is cleared on removal", () => {
  const data = new Map(),
    store = {
      getItem: (k) => data.get(k),
      setItem: (k, v) => data.set(k, v),
      removeItem: (k) => data.delete(k),
    };
  const source = {
    slug: "owner/app",
    version: "v1.0",
    latest: "v2.0",
    auto: true,
  };
  saveSource("A.exe", source, store);
  assert.deepEqual(sourceFor("a.exe", store), source);
  relocateSource("A.exe", "b.exe", store);
  assert.equal(sourceFor("A.exe", store), null);
  assert.deepEqual(sourceFor("B.exe", store), source);
  relocateSource("b.exe", null, store);
  assert.equal(data.size, 0);
});
test("app update checks request only release metadata and reject untrusted links", async () => {
  const request = async (url, opts) => {
    assert.equal(url, "https://api.github.com/repos/owner/app/releases/latest");
    assert.equal(opts.credentials, "omit");
    return {
      ok: true,
      json: async () => ({ ...fixture("setup-x64.exe"), body: "Changes" }),
    };
  };
  const checked = await checkRelease("owner/app", "x64", request);
  assert.equal(checked.notes, "Changes");
  assert.equal(checked.plan.state, "match");
  await assert.rejects(checkRelease("../app", "x64", request), /address/);
  for (const status of [403, 404, 429, 500])
    await assert.rejects(
      checkRelease("owner/app", "x64", async () => ({ status })),
    );
});

test("source archives aren't Windows packages or incompatible release assets", () => {
  const project = "owner/app";
  assert.equal(releasePlan(project, fixture(), "x64").state, "source");
  assert.equal(
    releasePlan(project, fixture("linux-x64.zip"), "x64").state,
    "manual",
  );
  assert.equal(
    releasePlan(project, fixture("setup-arm64.exe"), "x64").state,
    "manual",
  );
  assert.equal(releasePlan(project, fixture(), "x64").tag, "v1");
});
test("use project introductions and known setup headings for source-only guidance", () => {
  const hint = sourceGuide(
    "",
    "An MCP server + CLI for agents.\n## Demos\nExamples\n## Quick Start\n",
  );
  assert.equal(hint.kind, "A command-line tool for AI assistants");
  assert.equal(hint.anchor, "quick-start");
  assert.equal(sourceGuide("Desktop app with CLI", "").kind, null);
  assert.equal(sourceGuide("", "## Usage\nTry the CLI").kind, null);
  assert.equal(sourceGuide("", "## Installation\n").anchor, "installation");
  assert.equal(sourceGuide("", "## [Run](somewhere)").anchor, "readme");
});

import { setupEstimate } from "./releases.js";
test("setup guidance prioritizes downloads and treats missing tools as source-only clues", () => {
  const assess = (
    state,
    kind = null,
    tools = [
      ["Git", true],
      ["Node.js", false],
    ],
  ) => setupEstimate({ state }, { kind }, tools);
  assert.equal(assess("match").label, "Direct download");
  assert.equal(assess("review").label, "Choose carefully");
  assert.equal(assess("source", "CLI").label, "Follow the guide");
  assert.match(assess("none").next, /Node.js/);
  assert.equal(assess("none", null, []).label, "Setup unclear");
  assert.equal(assess("offline", "CLI").label, "Check unavailable");
});

test("release choices explain Windows variants without guessing which one to run", () => {
  const names = [
    "ToolUserSetup-x64.exe",
    "Tool-Setup-x64.exe",
    "Tool-CLI-x64.exe",
    "Tool-portable-x64.zip",
    "Tool-x64.msi",
    "Tool-x64.exe",
  ];
  const plan = releasePlan("owner/app", fixture(...names), "x64");
  assert.equal(plan.state, "review");
  const files = names.map((n) => plan.files.find((f) => f.name === n));
  assert.deepEqual(
    files.map((f) => f.label),
    [
      "Installer for your account",
      "Installer (EXE)",
      "Command-line tool (EXE)",
      "Portable ZIP",
      "Installer (MSI)",
      "Windows program (EXE)",
    ],
  );
  assert.match(files[2].hint, /terminal/);
  assert.match(files[3].hint, /Extract/);
});

import { fileChoice } from "./releases.js";
test("single files still need review and ambiguous choices stay blank", () => {
  const choice = (arch, ...names) =>
    fileChoice(releasePlan("owner/app", fixture(...names), arch));
  const zip = choice("x64", "tool-windows-x64.zip");
  assert.equal(zip.initial, "tool-windows-x64.zip");
  assert.ok(zip.warning);
  assert.match(choice("x64", "tool.exe").warning, /processor/);
  assert.match(choice(null, "setup-arm64.exe").warning, /arm64/);
  const pair = choice("x64", "app-setup-x64.exe", "app-UserSetup-x64.exe");
  assert.equal(pair.initial, "");
  assert.match(pair.warning, /account/);
  assert.equal(choice("x64", "setup-arm64.exe").initial, "");
});

import { projectGuide } from "./releases.js";
test("source project hints prefer desktop over its bundled web server", () => {
  const vite = { scripts: { dev: "vite" } };
  const files = [{ name: "package.json" }];
  assert.match(projectGuide({}, files, vite).kind, /web app/);
  assert.match(
    projectGuide({}, [...files, { name: "src-tauri" }], vite).kind,
    /desktop/,
  );
  assert.match(
    projectGuide({}, files, { scripts: { start: "electron ." } }).kind,
    /desktop/,
  );
  assert.match(
    projectGuide({}, files, { ...vite, main: "index.js", exports: "." }).kind,
    /library/,
  );
  assert.match(
    projectGuide({}, files, { bin: { demo: "cli.js" } }).kind,
    /command-line/,
  );
  assert.deepEqual(projectGuide({}, files, null), {});
  assert.deepEqual(
    projectGuide({}, files, { scripts: { start: "node server.js" } }),
    {},
  );
});

test("setup suggests local tools first and explains pinned versions", () => {
  const report = {
    checks: [{ name: "Node.js", ok: false, detail: "20.0.0 / needs >=22" }],
    steps: [{ title: "Select Node" }],
    runtimes: [
      {
        label: "Node.js",
        tool: "node",
        choices: [{ source: "PATH", path: "C:/node" }],
      },
    ],
  };
  assert.match(nextStep(report).text, /20.0.0/);
  assert.match(nextStep(report).text, />=22/);
  assert.equal(nextStep(report).picker, undefined);
  report.runtimes[0].choices.push({ source: "nvm", path: "C:/other" });
  assert.equal(nextStep(report).picker, "node");
  assert.equal(nextStep(report).runtime, undefined);
  report.checks[0].detail = "Missing";
  report.steps[0].runtime = "Node.js";
  assert.equal(nextStep(report).runtime, "Node.js");
  assert.equal(nextStep(report).picker, "node");
  report.checks[0].detail = "Conflict: incompatible versions";
  assert.equal(nextStep(report).picker, undefined);
});

import { afterSetup } from "./setup.js";
test("guided setup only offers another review after a successful rescan", () => {
  const report = {
    steps: [],
    checks: [{ name: "Node.js", ok: false }],
    scripts: [{ name: "dev" }],
  };
  const next = (previous) => afterSetup(report, nextStep(report), previous);
  assert.equal(next("Node.js").action, undefined);
  assert.match(next("Node.js").message, /Restart Hatch/);
  assert.equal(next("venv").action, undefined);
  report.checks[0].ok = true;
  report.packageInstall = "npm ci";
  report.steps = [{ title: "Get packages" }];
  assert.equal(next("Node.js").action, "packages");
  report.checks.push({ name: "Project packages", ok: false });
  assert.equal(next("packages").action, undefined);
  report.steps = [];
  report.packageInstall = null;
  report.checks[1].ok = true;
  assert.equal(next("packages").action, "launch");
});

import { previewGuide, terminalDownload } from "./releases.js";

test("import previews follow a single declared workspace command without running it", async () => {
  const files = [{ name: "package.json" }, { name: "whiteboard", type: "dir" }];
  for (const start of [
    "pnpm --dir whiteboard start",
    "npm --prefix whiteboard run start",
    "yarn --cwd whiteboard start",
  ]) {
    const requests = [];
    const result = await previewGuide(
      {},
      files,
      { files: [], state: "source" },
      async (path) => {
        requests.push(path);
        const scripts =
          requests.length === 1
            ? { start }
            : { start: "pnpm install && vite", dev: "electron ." };
        return {
          encoding: "base64",
          content: Buffer.from(JSON.stringify({ scripts })).toString("base64"),
        };
      },
    );
    assert.deepEqual(requests, [
      "/contents/package.json",
      "/contents/whiteboard/package.json",
    ]);
    assert.equal(result.kind, "Likely a web app");
    assert.match(result.reason, /whiteboard/);
  }
});

test("workspace preview falls back on invalid paths, inaccessible manifests and unrecognized scripts", async () => {
  const files = [{ name: "package.json" }, { name: "app", type: "dir" }];
  for (const start of [
    "pnpm --dir ../app start",
    "pnpm --dir missing start",
    "pnpm --dir app start && vite",
    "pnpm --dir app start",
  ]) {
    const requests = [];
    const result = await previewGuide(
      {},
      files,
      { files: [] },
      async (path) => {
        requests.push(path);
        if (requests.length > 1) throw Error("unavailable");
        return {
          encoding: "base64",
          content: Buffer.from(JSON.stringify({ scripts: { start } })).toString(
            "base64",
          ),
        };
      },
    );
    assert.deepEqual(result, {});
    assert.equal(requests.length, start === "pnpm --dir app start" ? 2 : 1);
  }
  for (const plan of [{ files: [{}] }, { files: [], state: "offline" }]) {
    let count = 0;
    await previewGuide({}, files, plan, () => count++);
    assert.equal(count, 0);
  }
});
test("desktop scripts and terminal downloads explain what opens", () => {
  assert.match(
    projectGuide({}, [], {
      scripts: { "electron:dev": "electron-forge start", dev: "vite" },
    }).kind,
    /desktop/,
  );
  assert.equal(
    terminalDownload(sourceGuide("GitHub’s official command line tool", ""), {
      label: "Installer (MSI)",
    }),
    true,
  );
  assert.equal(
    terminalDownload({}, { label: "Command-line tool (ZIP)" }),
    true,
  );
  assert.equal(terminalDownload({}, { label: "Installer (MSI)" }), false);
});

import { launchGuide, preferredLaunch, webCommand } from "./projects.js";

test("launch review remembers a valid choice and falls back to desktop when it disappears", () => {
  const web = { name: "dev", body: "vite" },
    desktop = { name: "Desktop", body: "npm run tauri -- dev" };
  const options = [web, desktop];
  assert.equal(preferredLaunch(options, null), desktop);
  assert.equal(preferredLaunch(options, "dev"), web);
  assert.equal(preferredLaunch(options, "gone"), desktop);
  assert.equal(preferredLaunch([web], "Desktop"), web);
  assert.equal(preferredLaunch([], null), undefined);
  assert.match(launchGuide(desktop).hint, /separate window/);
  assert.match(launchGuide(web).hint, /Open in browser/);
});
test("import and launch agree about browsers and avoid guessing from script names", () => {
  for (const body of [
    "vite",
    "vite preview --host",
    "next start",
    "npm install && vite",
    "react-scripts start",
    "webpack serve",
  ]) {
    assert.equal(webCommand(body), true);
    assert.match(
      projectGuide({}, [], { scripts: { start: body } }).kind,
      /web app/,
    );
    assert.match(launchGuide({ name: "start", body }).label, /Browser/);
  }
  for (const body of [
    "vite build",
    "vite --version && exit",
    "next build",
    "node server.js",
    "vite-node app.js",
    "echo vite",
    null,
  ]) {
    assert.equal(webCommand(body), false);
    assert.equal(launchGuide({ name: "dev", body }).label, "dev");
  }
});

import { canReviewRetry } from "./setup.js";
test("recovery distinguishes temporary failures, cancellation and changed commands", () => {
  for (const message of ["npm ERR! EAI_AGAIN", "ECONNRESET", "EBUSY"])
    assert.equal(hint([message]).recovery, "retry");
  for (const message of [
    "Operation cancelled",
    "EACCES",
    "ENOSPC",
    "ERESOLVE",
    "ERR_PNPM_OUTDATED_LOCKFILE",
  ])
    assert.notEqual(hint(["ECONNRESET", message]).recovery, "retry");
  for (const message of [
    "Setup requirements changed",
    "Python environment changed. Rescan.",
    "Project requirements or script changed.",
    "MODULE_NOT_FOUND",
  ])
    assert.equal(hint([message]).recovery, "rescan");
});
test("a retry review requires the same missing packages and working tools", () => {
  const report = {
    steps: [{ title: "Install packages", command: "npm ci" }],
    checks: [
      { name: "Node.js", ok: true },
      { name: "npm", ok: true },
      { name: "Project packages", ok: false },
    ],
    packageInstall: "npm ci",
  };
  assert.equal(canReviewRetry(report, "npm ci"), true);
  assert.equal(canReviewRetry(report, "npm install"), false);
  assert.equal(
    canReviewRetry({ ...report, packageInstall: null }, "npm ci"),
    false,
  );
  for (const check of report.checks) {
    const checks = report.checks.map((c) =>
      c === check ? { ...c, ok: !c.ok } : c,
    );
    assert.equal(canReviewRetry({ ...report, checks }, "npm ci"), false);
  }
});

import { appRows, libraryRows, runningSession } from "./projects.js";
test("library search combines status, favourite, project kind and tools", () => {
  const p = {
    name: "Orbit",
    tags: ["Vite"],
    kind: "Desktop app",
    path: "C:/Orbit",
    issues: 2,
    scanned: 1,
    pinned: true,
  };
  const sessions = [
    { path: "c:/orbit", status: "Exited 0" },
    { path: "c:\\Orbit\\", status: "Running" },
  ];
  assert.equal(runningSession(p, sessions), sessions[1]);
  assert.equal(
    libraryRows(
      [p],
      sessions,
      " orbit   favourite desktop vite running ",
      "recent",
    ).length,
    1,
  );
  assert.equal(libraryRows([p], [], "running", "name").length, 0);
  assert.equal(
    libraryRows([p], [], "setup", "recent")[0].status,
    "2 setup steps",
  );
});
test("library sorts without changing persisted project order", () => {
  const rows = ["Beta", "App 10", "App 2"].map((name, i) => ({
    name,
    path: name,
    tags: [],
    scanned: i + 1,
    pinned: i === 0,
  }));
  const first = (sort) =>
    libraryRows(rows, [{ path: "App 10", status: "Running" }], "", sort)[0].p
      .name;
  assert.equal(first("pinned"), "Beta");
  assert.equal(first("name"), "App 2");
  assert.equal(first("recent"), "App 2");
  assert.equal(first("running"), "App 10");
  assert.equal(rows[0].name, "Beta");
});

import { doctorResult } from "./projects.js";
test("Doctor distinguishes failed checks, partial installs and missing launch targets", () => {
  const data = { steps: [], checks: [] };
  assert.match(doctorResult(data).message, /No launch/);
  assert.equal(doctorResult({ ...data, missingPackages: ["react"] }).ok, false);
  assert.equal(
    doctorResult({ ...data, checks: [{ name: "Python", ok: false }] }).ok,
    false,
  );
  assert.equal(doctorResult({ ...data, steps: [{}] }).ok, false);
});
test("scans refresh searchable project metadata without losing favourites", () => {
  const icon = "data:image/png;base64,abc";
  const row = record([{ path: "C:/demo", pinned: true }], {
    path: "C:/demo",
    name: "Sketch",
    tags: [],
    steps: [],
    description: "Drawing tool",
    version: "1.2",
    icon,
  })[0];
  assert.equal(row.icon, icon);
  assert.equal(row.pinned, true);
  assert.equal(libraryRows([row], [], "drawing 1.2", "name").length, 1);
});

test("Rescanning clears a partial installation warning", () => {
  const data = { path: "C:/demo", tags: [], steps: [], scripts: [] };
  const rows = record([], { ...data, missingPackages: ["react"] });
  const status = (p) => libraryRows(p, [], "", "recent")[0].status;
  assert.equal(status(rows), "Check packages");
  assert.equal(status(record(rows, data)), "All checks passed");
});

test("Partial packages need a supported repair before launch", () => {
  const report = {
    checks: [],
    steps: [],
    missingPackages: ["react"],
    scripts: [{ name: "dev" }],
  };
  assert.equal(nextStep(report).action, undefined);
  assert.equal(
    nextStep({ ...report, packageInstall: "npm install --ignore-scripts" })
      .action,
    "packages",
  );
});

import { updateSummary } from "./appUpdates.js";
test("Batch updates distinguish newer releases from unresolved checks", () => {
  assert.equal(
    updateSummary([
      "available",
      "Update available",
      "current",
      undefined,
      "Compare manually",
      "diverged",
      "ahead",
    ]),
    "Checks finished. 2 items have updates. 3 to review.",
  );
  assert.equal(
    updateSummary(["Up to date", "available"]),
    "Checks finished. 1 item has updates.",
  );
});

test("Python web apps use Python previews and browser guidance", () => {
  for (const [name, body, framework] of [
    [
      "manage.py",
      "python -u manage.py runserver 127.0.0.1:8000 --noreload",
      "Django",
    ],
    [
      "streamlit_app.py",
      ".venv/Scripts/python.exe -u -m streamlit run streamlit_app.py --server.address=127.0.0.1",
      "Streamlit",
    ],
  ]) {
    const script = { name, body };
    assert.equal(commandPreview(script), body);
    assert.equal(launchGuide(script).label, framework + " website");
    assert.match(launchGuide(script).hint, /Open in browser/);
    assert.equal(projectKind({ tags: [framework] }), "Web interface");
    assert.match(projectGuide({}, [{ name }], null).kind, /Python web app/);
  }
});

test("Python setup reviews packages separately before offering a launch", () => {
  const report = {
    checks: [{ name: "Python", ok: true }],
    steps: [],
    pythonEnv: false,
    pythonPackages: { packages: ["django"] },
    scripts: [{ name: "manage.py" }],
  };
  assert.equal(nextStep(report).action, undefined);
  report.pythonEnv = true;
  report.pythonPackages.command = "reviewed pip command";
  assert.equal(afterSetup(report, nextStep(report), "venv").action, "pip");
  assert.equal(afterSetup(report, nextStep(report), "pip").action, "launch");
  report.pythonPackages = { manual: "Manual setup" };
  assert.equal(afterSetup(report, nextStep(report), "venv").action, undefined);
});

import { processRecovery } from "./diagnostics.js";
test("Only failed sessions with loaded output offer recovery", () => {
  const lines = ["ModuleNotFoundError: No module named 'private-name'"];
  for (const status of ["Running", "Stopped", "Finished", "Exited 0"])
    assert.equal(processRecovery({ status, lines }), null);
  assert.equal(processRecovery({ status: "Exited 1", lines: null }), null);
  assert.equal(processRecovery({ status: "Exited -1", lines }).area, "python");
  assert.equal(
    processRecovery({ status: "Exited 1", lines: [] }).area,
    "general",
  );
  assert.doesNotMatch(supportReport("Process", lines), /private-name/);
});
test("Failure guidance follows the scan without using logs as package names", () => {
  for (const [line, area] of [
    ["ModuleNotFoundError: No module named 'unknown'", "python"],
    ["Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'unknown'", "packages"],
    ["Missing environment variable API_KEY", "settings"],
    ["EBADENGINE", "runtime"],
  ]) {
    const failure = processRecovery({ status: "Exited 1", lines: [line] });
    assert.equal(failure.area, area);
    const report = {
      checks: [],
      steps: [],
      scripts: [{ name: "dev" }],
      launchIssue: failure.area,
    };
    const guide = nextStep(report);
    assert.match(guide.title, /launch failed/);
    assert.doesNotMatch(guide.text, /unknown|API_KEY/);
    assert.equal(
      nextStep({ ...report, packageInstall: "npm ci" }).action,
      "packages",
    );
  }
});
test("pip, dependency conflicts and busy Windows ports give specific help", () => {
  assert.match(hint(["No module named pip"]).title, /pip/);
  assert.match(
    hint(["No matching distribution found for some-library"]).title,
    /Python download/,
  );
  assert.match(hint(["ResolutionImpossible"]).title, /versions/);
  assert.match(hint(["WinError 10048"]).title, /port/);
  assert.equal(
    hint(["Python entry point changed. Rescan."]).recovery,
    "rescan",
  );
});

test("Settings review uses structured missing names and keeps values out of the library", () => {
  const report = {
    path: "C:/Demo",
    name: "Demo",
    checks: [{ name: "Environment", ok: false }],
    steps: [{ title: "Add these keys to .env: TOKEN" }],
    missingSettings: ["TOKEN"],
  };
  assert.equal(nextStep(report).action, "settings");
  assert.equal(nextStep(report, true).action, "demo");
  assert.equal(
    nextStep({ ...report, missingSettings: undefined }).action,
    "manual",
  );
  assert.doesNotMatch(JSON.stringify(record([], report)), /TOKEN/);
});

import { firstRunGuide } from "./setup.js";
test("First run follows the new scan and never invents a start command", () => {
  const ready = {
    steps: [],
    checks: [],
    scripts: [{ name: "dev", body: "vite" }],
  };
  assert.equal(firstRunGuide(ready).action, "launch");
  assert.equal(firstRunGuide({ ...ready, scripts: [] }).action, "instructions");
  const settings = {
    ...ready,
    steps: [{ title: "Add .env" }],
    checks: [{ name: "Environment", ok: false }],
    missingSettings: ["TOKEN"],
  };
  assert.equal(
    firstRunGuide({ ...settings, packageInstall: "npm ci" }).action,
    "packages",
  );
  assert.equal(firstRunGuide(settings).action, "settings");
  assert.notEqual(
    firstRunGuide({ ...ready, missingPackages: ["react"] }).action,
    "launch",
  );
});
test("First run keeps Python environment and package approvals separate", () => {
  const report = {
    steps: [],
    checks: [],
    scripts: [{ name: "app.py" }],
    pythonEnv: false,
    pythonPackages: { packages: ["requests"] },
  };
  assert.equal(firstRunGuide(report).action, "venv");
  report.pythonEnv = true;
  report.pythonPackages.command = "review";
  assert.equal(firstRunGuide(report).action, "pip");
  assert.equal(firstRunGuide(report, true).action, "launch");
});
test("First run survives rescans without storing the scanned commands", () => {
  const report = {
    path: "C:/Example",
    name: "Example",
    tags: [],
    steps: [],
    scripts: [{ name: "dev", body: "private command" }],
  };
  const saved = record([], { ...report, firstRun: "owner/example" });
  const again = record(saved, report);
  assert.equal(again[0].firstRun, "owner/example");
  assert.equal(libraryRows(again, [], "", "recent")[0].status, "First run");
  assert(!JSON.stringify(again).includes("private command"));
  assert.equal(
    record(again, { ...report, firstRun: false })[0].firstRun,
    false,
  );
});

import { downloadAction, installedCandidates } from "./releases.js";
test("download actions keep ambiguous executables and unsupported packages manual", () => {
  assert.equal(
    downloadAction({ name: "setup.exe", kind: "Windows installer" }),
    "setup",
  );
  assert.equal(downloadAction({ name: "app.MSI" }), "setup");
  assert.equal(downloadAction({ name: "app.zip" }), "extract");
  assert.equal(
    downloadAction({ name: "app.exe", label: "Portable EXE" }),
    "portable",
  );
  for (const name of ["app.exe", "package.msix", "setup.exe.txt"])
    assert.equal(downloadAction({ name }), null);
});
test("installer detection only suggests plausible programs for review", () => {
  const files = [
    "Hatch.exe",
    "HatchHelper.exe",
    "unins-Hatch.exe",
    "Other.exe",
  ];
  assert.deepEqual(installedCandidates([files[1]], files, "owner/Hatch"), [
    "Hatch.exe",
  ]);
});

import {
  initialProgram,
  suggestedProgram,
  newInstallation,
} from "./releases.js";

test("returning from setup suggests only one new exact match", () => {
  const slug = "notepad-plus-plus/notepad-plus-plus";
  const app = "C:\\Apps\\Notepad++.exe";
  const other = "D:\\Notepad++.exe";
  const helper = "D:\\Notepad++Helper.exe";
  assert.equal(newInstallation([], [app, helper], slug), app);
  assert.equal(newInstallation([app.toUpperCase()], [app], slug), "");
  assert.equal(newInstallation([], [app, other], slug), "");
  assert.equal(newInstallation([other], [app, other], slug), "");
  assert.equal(newInstallation([], ["D:\\Notepad++Pro.exe"], slug), "");
  assert.equal(newInstallation([], [helper], slug), "");
  assert.equal(newInstallation([], [], slug), "");
});
test("Portable suggestions require a unique name match", () => {
  const app = "C:\\Apps\\notepad++.exe",
    slug = "notepad-plus-plus/notepad-plus-plus";
  assert.equal(suggestedProgram(["updater.exe", app], slug), app);
  assert.equal(suggestedProgram([app, "x64\\notepad++.exe"], slug), null);
  assert.equal(suggestedProgram(["installer.exe"], slug), null);
});

test("Windows app favourites, versions and missing shortcuts are searchable in Library", () => {
  const apps = appRows(
    [
      {
        path: "C:/Notes.exe",
        product: "Apple Notes",
        version: "2.5",
        ready: true,
      },
      { path: "C:/Gone.exe", ready: false },
    ],
    { "c:/notes.exe": { starred: true } },
  );
  const [match] = libraryRows(
    apps,
    [{ path: "C:/Notes.exe", status: "Running" }],
    "notes 2.5",
    "name",
  );
  assert.equal(match.p.pinned, true);
  assert.equal(match.status, "Ready");
  assert.equal(match.session, null);
  assert.deepEqual(
    libraryRows(apps, [], "missing file", "name").map((row) => row.p.name),
    ["Gone"],
  );
});
test("rescanning a project preserves its place among recently launched apps", () => {
  const path = "C:/Project";
  const projects = record([{ path, scanned: 1, lastLaunch: 5 }], {
    path,
    name: "Project",
    tags: [],
    steps: [],
  });
  assert.equal(projects[0].added, 1);
  assert.equal(projects[0].lastLaunch, 5);
  const apps = appRows([{ path: "C:/Notes.exe", ready: true }], {
    "c:/notes.exe": { lastLaunch: 6 },
  });
  assert.equal(
    libraryRows([...projects, ...apps], [], "", "recent")[0].p.name,
    "Notes",
  );
});

test("matching EXE and MSI installers suggest setup without guessing between editions", () => {
  const stem = "npp.8.9.9.1.Installer.x64";
  const plan = (...other) =>
    releasePlan(
      "owner/app",
      fixture(stem + ".msi", stem + ".exe", "npp.portable.x64.zip", ...other),
      "x64",
    );
  assert.equal(plan().state, "match");
  assert.equal(fileChoice(plan()).initial, stem + ".exe");
  assert.equal(plan().files.length, 3);
  assert.equal(plan("other-setup-x64.exe").state, "review");
  assert.equal(
    releasePlan("owner/app", fixture("setup.exe", "setup.msi"), null).state,
    "review",
  );
});

test("new helper processes and installers cannot replace the main app suggestion", () => {
  const files = [
    "HatchHelper.exe",
    "HatchSetup.exe",
    "HatchUpdater.exe",
    "HatchCrashReporter.exe",
    "HatchInstaller.exe",
    "Hatch.exe",
  ];
  assert.deepEqual(installedCandidates([], files, "owner/Hatch"), [
    "Hatch.exe",
  ]);
});

test("first run distinguishes repair from a fresh download and checks tools first", () => {
  const report = {
    steps: [{ title: "Download", command: "npm ci" }],
    checks: [],
    packageInstall: "npm ci",
    missingPackages: ["react"],
  };
  assert.match(firstRunGuide(report).title, /missing/);
  assert.equal(firstRunGuide(report).action, "packages");
  report.steps.unshift({ title: "Install Node", runtime: "Node.js" });
  assert.equal(firstRunGuide(report).runtime, "Node.js");
  report.steps.shift();
  report.missingPackages = [];
  assert.doesNotMatch(firstRunGuide(report).title, /missing/);
});
test("first run keeps unsupported Python requirements and unresolved checks out of launch", () => {
  const report = { steps: [], checks: [], scripts: [{ name: "app.py" }] };
  const manual = firstRunGuide({
    ...report,
    pythonPackages: { manual: "Read project instructions" },
  });
  assert.equal(manual.action, "manual");
  assert.match(manual.text, /instructions/);
  const pending = firstRunGuide({
    ...report,
    checks: [{ name: "Another tool", ok: false }],
  });
  assert.notEqual(pending.action, "launch");
});

test("Git for Windows self-extractors cannot be saved as portable apps", () => {
  for (const name of [
    "PortableGit-2.56.1.2-64-bit.7z.exe",
    "setup-x64.zip.exe",
  ]) {
    const plan = releasePlan("owner/app", fixture(name), "x64");
    assert.equal(plan.state, "review");
    assert.equal(plan.files[0].label, "Self-extracting archive");
    assert.equal(downloadAction(plan.files[0]), null);
  }
});
test("exclude 386 assets without excluding x86-64 builds", () => {
  const plan = releasePlan(
    "owner/app",
    fixture(
      "gh_windows_386.msi",
      "gh_windows_386.zip",
      "LocalSend-windows-x86-64.exe",
    ),
    "x64",
  );
  assert.deepEqual(
    plan.files.map((f) => f.name),
    ["LocalSend-windows-x86-64.exe"],
  );
});

import { sourcePreview } from "./releases.js";
test("source previews distinguish setup from instructions and flag missing Git", () => {
  const plan = { files: [], state: "source" };
  const guide = projectGuide({}, [{ name: "package.json" }], {
    scripts: { dev: "vite" },
  });
  const web = sourcePreview(plan, guide, [
    ["Git", true],
    ["Node.js", false],
  ]);
  assert.equal(web.canScan, true);
  assert.match(web.text, /browser/);
  assert.match(web.requirements, /Node.js/);
  const blocked = sourcePreview(plan, guide, [["Git", false]]);
  assert.equal(blocked.needsGit, true);
  assert.match(blocked.requirements, /Git/);
  assert.equal(sourcePreview({ ...plan, state: "offline" }, guide, []), null);
  assert.equal(sourcePreview({ ...plan, files: [{}] }, guide, []), null);
  for (const g of [
    sourceGuide("A CLI", ""),
    projectGuide(sourceGuide("A Python library", ""), [], null),
    {},
  ]) {
    assert.equal(sourcePreview(plan, g, []).canScan, false);
  }
  assert.match(
    projectGuide(sourceGuide("A Python library", ""), [], null).kind,
    /library/,
  );
  assert.equal(projectGuide({}, [{ name: "main.py" }], null).target, "python");
});

test("suggest the project without importing a specific release or forwarding URL parameters", () => {
  const base = "https://github.com/owner/project";
  for (const suffix of [
    "/releases/tag/v1",
    "/blob/main/README.md",
    "/issues/42",
    "/tree/dev",
    "#readme",
    "?tab=readme",
  ]) {
    assert.equal(suggestedProject(base + suffix), "owner/project");
    assert.equal(repoSlug(base + suffix), null);
  }
  for (const url of [
    base,
    base + "/random",
    base + "/releasesFake",
    "https://github.com.example/a/b/issues",
    "https://github.com/a/../blob/main",
    "https://user@github.com/a/b/tree/main",
  ]) {
    assert.equal(suggestedProject(url), null);
  }
});

test("Only preselect a single matching app or the reviewed portable executable", () => {
  const slug = "owner/Editor";
  assert.equal(initialProgram([], slug, "extract"), "");
  assert.equal(initialProgram(["Editor.exe"], slug, "extract"), "Editor.exe");
  assert.equal(
    initialProgram(["Editor.exe", "helper.exe"], slug, "extract"),
    "",
  );
  assert.equal(initialProgram(["EditorInstaller.exe"], slug, "setup"), "");
  assert.equal(initialProgram(["Other.exe"], slug, "extract"), "");
  assert.equal(
    initialProgram(["Editor-x64.exe"], slug, "portable"),
    "Editor-x64.exe",
  );
});

import { setupOutcome } from "./projects.js";
test("Setup describes the preferred launch and avoids guessing from tags", () => {
  const report = {
    scripts: [
      { name: "dev", body: "vite" },
      { name: "Desktop", body: "tauri dev" },
    ],
  };
  assert.match(setupOutcome(report), /separate window/);
  assert.match(setupOutcome(report, "dev"), /Open in browser/);
  assert.match(setupOutcome(report, "removed"), /Desktop app/);
  assert.match(
    setupOutcome({ scripts: [{ name: "main.py", body: "python main.py" }] }),
    /may not open/,
  );
  assert.match(
    setupOutcome({
      scripts: [
        { name: "manage.py", body: "python -u manage.py runserver 8000" },
      ],
    }),
    /Website/,
  );
  assert.equal(setupOutcome({ tags: ["React"], scripts: [] }), null);
});

import { downloadRecovery } from "./diagnostics.js";
test("Download recovery checks changed files again instead of retrying stale metadata", () => {
  for (const reason of [
    "GitHub checksum mismatch.",
    "File exceeds the size GitHub reported.",
    "The release file is unavailable or changed.",
    "Unsupported GitHub checksum.",
    "Choose a file up to 4 GiB",
  ]) {
    assert.equal(downloadRecovery(reason).action, "review");
  }
  for (const reason of [
    "Download interrupted.",
    "Download cancelled.",
    "Could not reach GitHub.",
  ]) {
    assert.equal(downloadRecovery(reason).action, "retry");
  }
  const disk = downloadRecovery(
    "Could not save in Downloads. private/path (os error 112)",
  );
  assert.match(disk.title, /space/);
  assert.doesNotMatch(JSON.stringify(disk), /private/);
});
test("A missing or occupied destination calls for another folder", () => {
  for (const message of [
    "Destination exists. Choose another parent or open the existing project.",
    "Choose an existing parent folder.",
  ]) {
    assert.equal(hint([message]).recovery, "folder");
    assert.equal(hint(["Error: " + message]).recovery, "folder");
  }
});

test("Unavailable WinGet points to App Installer without a command", () => {
  const issue = hint([
    "WinGet is unavailable. Install Microsoft App Installer or set up the runtime manually.",
  ]);
  assert.match(issue.message, /Microsoft Store/);
  assert.equal(issue.recovery, "rescan");
});

import { updateGroup } from "./appUpdates.js";
test("Updates groups projects and apps by the next user action", () => {
  for (const state of ["available", "Update available"])
    assert.equal(updateGroup(state), "Updates available");
  for (const state of ["current", "updated", "Up to date"])
    assert.equal(updateGroup(state), "Up to date");
  for (const state of [
    "paused",
    "failed",
    "missing",
    "setup",
    "diverged",
    "Compare manually",
    undefined,
  ])
    assert.equal(updateGroup(state), "Needs attention");
  assert.equal(updateGroup("unlinked"), "Set up checks");
  assert.equal(updateGroup("unchecked"), "Not checked yet");
});
import { watchReleases, retryAt } from "./updateSchedule.js";

test("Hatch checks at startup, on reconnect and every five minutes, then stops on opt-out", () => {
  const events = new EventTarget();
  let tick,
    cancelled = false,
    calls = 0;
  events.setInterval = (callback, interval) => {
    assert.equal(interval, 300000);
    tick = callback;
    return 42;
  };
  events.clearInterval = (id) => {
    cancelled = id === 42;
  };
  const stop = watchReleases(() => calls++, events);
  events.dispatchEvent(new Event("focus"));
  assert.equal(calls, 1);
  tick();
  events.dispatchEvent(new Event("online"));
  assert.equal(calls, 3);
  stop();
  events.dispatchEvent(new Event("online"));
  assert.equal(calls, 3);
  assert(cancelled);
});

test("Hatch respects GitHub retry and reset times", () => {
  assert.equal(retryAt(new Headers({ "retry-after": "100" }), 1), 100001);
  assert.equal(
    retryAt(
      new Headers({ "x-ratelimit-remaining": "0", "x-ratelimit-reset": "600" }),
      1,
    ),
    600000,
  );
});
