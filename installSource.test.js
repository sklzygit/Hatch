import test from "node:test";
import assert from "node:assert/strict";
import {
  rememberInstaller,
  pendingSource,
  linkInstaller,
} from "./installSource.js";
import { sourceFor, saveSource } from "./appUpdates.js";
function fixture() {
  const values = new Map();
  return { getItem: (k) => values.get(k), setItem: (k, v) => values.set(k, v) };
}
const path = "C:\\Program Files\\Flameshot\\bin\\flameshot.exe",
  slug = "flameshot-org/flameshot";
test("An installed GUI keeps its repo and uses the installed version", () => {
  const s = fixture();
  rememberInstaller(slug, "v15.1.0", s);
  assert.equal(pendingSource(path, s).slug, slug);
  assert.equal(pendingSource(path.replace(".exe", "-cli.exe"), s), null);
  assert.equal(
    linkInstaller(
      path,
      slug,
      "v15.1.0",
      [{ path, ready: true, version: "15.0.0" }],
      s,
    ),
    true,
  );
  assert.deepEqual(sourceFor(path, s), {
    slug,
    version: "15.0.0",
    auto: false,
  });
  assert.equal(pendingSource(path, s), null);
});
test("Ambiguous, invalid and stale installers do not suggest links", () => {
  const s = fixture();
  rememberInstaller(slug, "v15.0.0", s);
  rememberInstaller("another/flameshot", "v2", s);
  assert.equal(pendingSource(path, s), null);
  s.setItem(
    "hatch.pendingInstall.v1",
    JSON.stringify([{ slug, tag: "v1", time: Date.now() - 90000000 }]),
  );
  assert.equal(pendingSource(path, s), null);
  assert.equal(linkInstaller(path, slug, "v1", [], s), false);
  assert.equal(linkInstaller(path, "../invalid", "v1", [{ path }], s), false);
});
test("No replacement of existing update sources or user preferences", () => {
  const s = fixture();
  saveSource(path, { slug: "other/app", version: "1.2", auto: true }, s);
  assert.equal(linkInstaller(path, slug, "v15.0.0", [{ path }], s), false);
  assert.deepEqual(sourceFor(path, s), {
    slug: "other/app",
    version: "1.2",
    auto: true,
  });
});
