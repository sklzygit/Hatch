import { profiles, compatibility } from "./appProfiles.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { catalogue, shareLink, matchesApp, savedLinks } from "./discover.js";
test("Every app has a tip and a labelled screenshot from a fixed host", () => {
  for (const { name } of catalogue) {
    const [tip, url, alt] = profiles[name];
    assert.ok(tip && alt);
    assert.match(url, /^[a-z0-9.-]+\/.+\.(png|jpg|webp)$/i);
  }
});
test("Compatibility distinguishes explicit processor labels from unknown and unavailable files", () => {
  assert.match(compatibility({ files: [] }), /No clear/);
  const files = [{ cpu: null }];
  assert.match(compatibility({ files }), /unknown/);
  assert.match(compatibility({ files, arch: "arm64" }), /not listed/);
  assert.match(
    compatibility({ files: [{ cpu: "x64" }], arch: "arm64" }),
    /not listed/,
  );
  assert.match(
    compatibility({ files: [...files, { cpu: "arm64" }], arch: "arm64" }),
    /labelled for Windows ARM64/,
  );
});
test("Discover links are unique and restricted to catalogue entries", () => {
  const links = catalogue.map((a) => shareLink(a.slug));
  assert.equal(new Set(links).size, catalogue.length);
  for (const app of catalogue)
    assert.equal(
      shareLink(app.slug),
      "https://openhatch.app/open.html#" + app.slug,
    );
  for (const invalid of [
    "private/example",
    "ShareX/ShareX?run",
    "https://example.org",
    null,
  ])
    assert.equal(shareLink(invalid), null);
});
test("Discover searches by task across fields", () => {
  const find = (q) =>
    catalogue.filter((a) => matchesApp(a, q)).map((a) => a.name);
  assert.deepEqual(find(" RECORDING   audio "), ["Audacity"]);
  assert.deepEqual(find("transfer phone"), ["LocalSend"]);
  assert.deepEqual(find("unknown task"), []);
});
test("Only linked apps count and working shortcuts take priority", () => {
  const apps = [
    { path: "a" },
    { path: "b", ready: true },
    { path: "c" },
    { path: "other" },
  ];
  const result = savedLinks(apps, (path) =>
    path === "other" ? null : { slug: "ShareX/ShareX" },
  );
  assert.equal(result.size, 1);
  assert.equal(result.get("sharex/sharex"), apps[1]);
});
