import test from "node:test";
import assert from "node:assert/strict";
import {
  includesApp,
  defaults,
  qualifiers,
  activeFilters,
  taskTerm,
} from "./discoveryFilters.js";
import { catalogue, matchesApp } from "./discover.js";
import { searchUrl, findPublic } from "./githubSearch.js";
const app = {
  slug: "Demo/Editor",
  plan: {
    arch: "x64",
    files: [
      { kind: "Windows installer", cpu: null },
      { kind: "ZIP archive", cpu: "x64" },
    ],
  },
};
function matches(filters, saved = [], linked = new Map()) {
  return includesApp(app, { ...defaults, ...filters }, saved, linked);
}
test("Format and processor must match the same file", () => {
  assert.ok(matches({ format: "installer" }));
  assert.ok(!matches({ format: "installer", processor: true }));
  assert.ok(matches({ format: "zip", processor: true }));
  assert.ok(!matches({ format: "exe" }));
  assert.ok(!matches({ format: "msix" }));
  assert.ok(
    !includesApp(
      { slug: "a/b" },
      { ...defaults, processor: true },
      [],
      new Map(),
    ),
  );
});
test("Filter by saved and linked status independently of casing", () => {
  const saved = [{ slug: "demo/editor" }];
  const linked = new Map([["demo/editor", {}]]);
  assert.ok(matches({ savedOnly: true }, saved, linked));
  assert.ok(!matches({ savedOnly: true, hideLibrary: true }, saved, linked));
  assert.ok(!matches({ savedOnly: true }));
  assert.equal(
    activeFilters({ ...defaults, format: "zip", stars: 100 }).length,
    2,
  );
});
test("GitHub applies star and activity filters across pages", () => {
  assert.equal(
    qualifiers({ days: 30, stars: 100 }, Date.UTC(2026, 11, 1)),
    " stars:>=100 pushed:>=2026-11-01",
  );
  const p = new URL(
    searchUrl("editor", 2, "updated", { stars: 1000, days: 365 }),
  ).searchParams;
  assert.equal(p.get("sort"), "updated");
  assert.equal(p.get("page"), "2");
  assert.match(p.get("q"), /stars:>=1000 pushed:>=/);
  assert.equal(qualifiers({ stars: "100 fork:true", days: -50 }), "");
});
test("Common tasks and spaced names find relevant apps locally", () => {
  const names = (q) =>
    catalogue.filter((a) => matchesApp(a, q)).map((a) => a.name);
  assert.ok(names("record my screen").includes("OBS Studio"));
  assert.ok(names("local send").includes("LocalSend"));
  assert.ok(names("power-toys").includes("PowerToys"));
  assert.ok(names("I want to share files").includes("LocalSend"));
  assert.equal(taskTerm("play videos"), "video player");
  assert.equal(taskTerm("https://github.com/a/b"), "https://github.com/a/b");
});
test("Submitted task queries use the same filters for Windows supplements", async () => {
  const urls = [];
  await findPublic(
    "record my screen",
    1,
    "best",
    new AbortController().signal,
    async (url) => {
      urls.push(new URL(url).searchParams.get("q"));
      return Response.json({ items: [], total_count: 0 });
    },
    { stars: 100 },
  );
  assert.equal(urls.length, 2);
  assert.ok(
    urls.every(
      (q) => q.startsWith("screen recorder") && q.endsWith("stars:>=100"),
    ),
  );
});
