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
