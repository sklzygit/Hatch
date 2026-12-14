import { test } from "node:test";
import assert from "node:assert/strict";
import { publicRequests } from "./publicRequests.js";
const repo = "https://api.github.com/repos/demo/editor";
const release = repo + "/releases/latest";
test("A guest cooldown does not block signed-in checks or search", async () => {
  let calls = 0;
  const guest = publicRequests(null, null, async (url) => {
    calls++;
    if (url.includes("/search/")) return Response.json({ items: [] });
    return new Response(null, {
      status: 429,
      headers: { "retry-after": "60" },
    });
  });
  assert.equal((await guest(release)).status, 429);
  assert.equal((await guest(repo)).status, 429);
  assert.equal(
    (await guest("https://api.github.com/search/repositories?q=demo")).status,
    200,
  );
  assert.equal(calls, 2);
  const signed = publicRequests("tester", async (command, args) => {
    assert.equal(command, "discover_public");
    assert.deepEqual(args, { login: "tester", url: release });
    calls++;
    return {
      status: 200,
      repo: { full_name: "demo/editor" },
      body: { tag_name: "v1.2" },
    };
  });
  assert.equal((await (await signed(release)).json()).tag_name, "v1.2");
  assert.equal((await (await signed(repo)).json()).full_name, "demo/editor");
  assert.equal((await signed(release)).status, 200);
  assert.equal(calls, 3);
  await signed(release, { cache: "reload" });
  assert.equal(calls, 4);
  assert.equal((await guest(repo)).status, 429);
});
test("Different accounts and aborted requests cannot reuse pending results", async () => {
  const controller = new AbortController();
  const signed = publicRequests("second", async () => {
    controller.abort();
    return { status: 200, body: {} };
  });
  await assert.rejects(signed(release, { signal: controller.signal }), {
    name: "AbortError",
  });
  const expired = publicRequests("second", async () => ({ status: 401 }));
  await assert.rejects(expired(release), /expired/);
});
test("File lookups remain anonymous and separate from signed-in quota", async () => {
  const { publicRequests: isolated } =
    await import("./publicRequests.js?isolated");
  const signed = isolated(
    "another",
    () => assert.fail("native credentials used for content"),
    async (url, options) => {
      assert.equal(options.credentials, "omit");
      assert.equal(options.referrerPolicy, "no-referrer");
      return Response.json([]);
    },
  );
  assert.equal((await signed(repo + "/contents")).status, 200);
});
