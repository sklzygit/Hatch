import { test } from "node:test";
import assert from "node:assert/strict";
import { loadProjects, record } from "./projects.js";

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

import { hint, localServer, repoSlug } from "./diagnostics.js";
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
  assert.match(hint(["Could not resolve host: test"]).title, /network/);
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
