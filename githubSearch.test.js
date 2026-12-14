import test from "node:test";
import assert from "node:assert/strict";
import {
  publicApp,
  findPublic,
  searchUrl,
  readBookmarks,
  encodeBookmarks,
  rankResults,
  featured,
  inspectRelease,
  windowsLabel,
} from "./githubSearch.js";
import { shareLink } from "./discover.js";
import { readmeIcon, treeIcon, iconPath } from "./projectIcons.js";
const data = {
  full_name: "someone/LocalSend",
  private: false,
  description: "Example",
  stargazers_count: 22,
};
const app = publicApp(data);
test("Lookalikes keep their own identity when bookmarked and shared", () => {
  assert.equal(featured(app.slug), undefined);
  assert.equal(app.description, "Example");
  assert.equal(
    shareLink(app.slug, app),
    "https://openhatch.app/open.html#someone/LocalSend",
  );
  assert.deepEqual(readBookmarks(encodeBookmarks([app])), [app]);
  assert.equal(readBookmarks('["ShareX/ShareX"]')[0].name, "ShareX");
  assert.deepEqual(readBookmarks("bad"), []);
});
test("Only active public projects pass validation", () => {
  for (const v of [
    { private: true },
    { private: undefined },
    { archived: true },
    { fork: true },
    { disabled: true },
    { full_name: "bad/../test" },
  ])
    assert.equal(publicApp({ ...data, ...v }), null);
});
test("Search restricts requests to GitHub and encodes terms", () => {
  assert.equal(
    searchUrl("https://github.com/a/b.git"),
    "https://api.github.com/repos/a/b",
  );
  assert.equal(searchUrl("a/b"), "https://api.github.com/repos/a/b");
  for (const q of [
    "",
    "https://evil.org/a/b",
    "a/b?secret",
    "a/b/tree/main",
    "file:///secret",
    "user:abc",
  ])
    assert.throws(() => searchUrl(q));
  const target = new URL(searchUrl("C++ & audio", 2, "stars"));
  assert.ok(target.searchParams.get("q").startsWith("C++ & audio "));
  assert.equal(target.searchParams.get("page"), "2");
  assert.equal(target.searchParams.get("sort"), "stars");
});
test("Search merges duplicate projects and excludes credentials", async () => {
  const res = await findPublic(
    "notes app",
    1,
    "best",
    new AbortController().signal,
    async (_, opts) => {
      assert.equal(opts.credentials, "omit");
      return Response.json({
        items: [data, data, { ...data, private: true }],
        total_count: 60,
      });
    },
  );
  assert.deepEqual(res.rows, [app]);
  assert.ok(res.more);
});
test("GitHub limits and absent releases are different states", async () => {
  const signal = new AbortController().signal;
  await assert.rejects(
    findPublic(
      "test",
      1,
      "best",
      signal,
      async () => new Response(null, { status: 429 }),
    ),
    /paused/,
  );
  const plan = await inspectRelease(
    app.slug,
    "x64",
    signal,
    async () => new Response(null, { status: 404 }),
  );
  assert.equal(windowsLabel(plan), "No stable release");
});
test("Best match favours Windows labels and preserves explicit sort", () => {
  const hit = {
    slug: "example/app",
    plan: { arch: "x64", files: [{ cpu: "x64" }] },
  };
  assert.equal(rankResults([app, hit], "editor", "best")[0], hit);
  assert.equal(rankResults([app, hit], "editor", "stars")[0], app);
  assert.equal(rankResults([app, hit], "localsend", "best")[0], app);
});
test("Project icon discovery ignores external trackers, traversal and misleading images", () => {
  const s = app.slug;
  const readme =
    '![logo](https://other.org/icon.png) <img src="./media/logo.png">';
  assert.equal(readmeIcon(s, readme), "media/logo.png");
  for (const path of [
    "../logo.png",
    "/icon.png",
    "assets/installer.exe",
    "icon.svg",
    "images/screenshots/icon.png",
    "assets/../logo.ico",
    "lib/icon.png?x",
  ])
    assert.equal(iconPath(path), false);
  assert.equal(
    treeIcon([
      { type: "blob", size: 900000, path: "icon.png" },
      { type: "blob", size: 12000, path: "src/app.ico" },
    ]),
    "src/app.ico",
  );
});
