import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { repoSlug } from "./diagnostics.js";

const source = readFileSync("extension/repository.js", "utf8");
const repository = runInNewContext(source + "\nhatchRepository", { URL });
test("Hatch extension uses the public root on a branch, file or issue URL", () => {
  for (const path of [
    "",
    "/",
    "/tree/dev",
    "/blob/dev/README.md?plain=1#L1",
    "/issues/4",
  ]) {
    const result = repository(
      "https://github.com/Example/App" + path,
      "example/App",
      "true",
    );
    assert.equal(result.link, "hatchdesk://open/example/App");
    assert.equal(repoSlug(result.url), result.name);
  }
});
test("Hatch extension never hands off private, unknown, stale or off-site repositories", () => {
  for (const visibility of [null, "false", undefined, "", true])
    assert.equal(repository("https://github.com/a/b", "a/b", visibility), null);
  for (const address of [
    "https://github.com/a/c",
    "https://github.com/a/bb",
    "http://github.com/a/b",
    "https://github.com.example.org/a/b",
    "https://u:p@github.com/a/b",
    "https://github.com/a",
    "bad",
  ])
    assert.equal(repository(address, "a/b", "true"), null);
  for (const slug of [
    "a/b.git",
    "a/CON",
    "a/..",
    "a/b?run=1",
    "a/b#branch",
    "a/b/c",
    "a/b%20x",
    "a/b\n",
    "abc-/b",
    "a/.git",
    "a/aux.txt",
    "a/b&run",
    "a/" + "x".repeat(101),
  ])
    assert.equal(repository("https://github.com/" + slug, slug, "true"), null);
});
test("Hatch only injects on GitHub and needs no optional browser permissions", () => {
  const m = JSON.parse(readFileSync("extension/manifest.json", "utf8"));
  assert.equal(m.manifest_version, 3);
  assert.deepEqual(
    m.content_scripts.flatMap((x) => x.matches),
    ["https://github.com/*"],
  );
  for (const key of [
    "permissions",
    "optional_permissions",
    "host_permissions",
    "externally_connectable",
    "background",
  ])
    assert.equal(m[key], undefined);
  for (const path of [
    ...Object.values(m.icons),
    m.action.default_popup,
    ...m.content_scripts[0].js,
    ...m.content_scripts[0].css,
  ]) {
    assert(existsSync("extension/" + path), path);
  }
});

test("GitHub header verifies public repositories when head tags are stale or missing", () => {
  const inspect = runInNewContext(source + "\nhatchPage", { URL });
  const page = "https://github.com/owner/app";
  for (const name of ["other/repo", undefined, "owner/app"]) {
    assert.equal(
      inspect(page, name, undefined, "/owner/app", " Public ").repo.name,
      "owner/app",
    );
  }
  assert.equal(
    inspect(page, "owner/app", "false", "/owner/app", "Public").reason,
    "private",
  );
  assert.equal(
    inspect(page, "owner/app", "true", "/owner/app", "Internal").reason,
    "private",
  );
  assert.equal(
    inspect(page, undefined, undefined, "/other/project", "Public").reason,
    "unmatched",
  );
  assert.equal(
    inspect(page, undefined, undefined, "/owner/app", "").reason,
    "unknown",
  );
});
