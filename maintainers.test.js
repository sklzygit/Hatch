import test from "node:test";
import assert from "node:assert/strict";
import { inspect, repository, report } from "./maintainers.js";
const slug = "sample/Tool";
test("maintainer input stays on public GitHub roots", () => {
  assert.equal(repository(" https://github.com/sample/Tool.git "), slug);
  assert.equal(repository(slug), slug);
  for (const bad of [
    "file:///local",
    "sample/../x",
    "sample/Tool?x",
    "https://github.com.evil.com/a/b",
    "owner/CON",
    "user/project/issues",
  ])
    assert.equal(repository(bad), null);
});
test("link and badge use the reviewed web handoff, including source projects", () => {
  const r = report(slug, { tag_name: "v1", assets: [] }, "x64");
  assert.equal(r.plan.state, "source");
  assert.equal(r.choice, "");
  assert.equal(
    r.badge,
    "[![Open with Hatch](https://openhatch.app/open-with-hatch.svg)](https://openhatch.app/open.html#sample/Tool)",
  );
});
test("private and mismatched results do not trigger release checks", async () => {
  for (const data of [
    { full_name: slug, private: true },
    { full_name: "other/Tool", private: false },
  ]) {
    let calls = 0;
    await assert.rejects(
      inspect(slug, null, async () => {
        calls++;
        return Response.json(data);
      }),
    );
    assert.equal(calls, 1);
  }
});
test("missing releases and rate limits are separate outcomes", async () => {
  for (const code of [404, 429]) {
    const outcome = inspect(slug, null, async (url, options) => {
      assert.equal(options.credentials, "omit");
      return url.endsWith("latest")
        ? new Response(null, { status: code })
        : Response.json({ full_name: slug, private: false });
    });
    if (code === 404) assert.equal((await outcome).release, null);
    else await assert.rejects(outcome, /limited/);
  }
});
