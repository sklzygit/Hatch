import test from "node:test";
import assert from "node:assert/strict";
import { shelf, suggestions } from "./shelves.js";
import { catalogue } from "./discover.js";
const signal = new AbortController().signal;
const now = Date.UTC(2026, 1, 1);
test("Trending asks for recent public Windows projects and drops private entries", async () => {
  const data = await shelf(
    "Trending",
    async (url) => {
      const params = new URL(url).searchParams;
      assert.match(
        params.get("q"),
        /topic:windows is:public .*created:>=2026-01-02/,
      );
      assert.equal(params.get("sort"), "stars");
      return Response.json({
        items: [
          { full_name: "test/app", private: false },
          { full_name: "test/private", private: true },
        ],
      });
    },
    signal,
    now,
  );
  assert.deepEqual(
    data.rows.map((a) => a.slug),
    ["test/app"],
  );
});
test("Latest stable releases sort by publication and tolerate missing releases", async () => {
  const { rows, partial } = await shelf(
    "New releases",
    async (url) => {
      const i = catalogue.findIndex((a) => url.includes("/" + a.slug + "/"));
      return i > 2
        ? new Response(null, { status: 404 })
        : Response.json({
            tag_name: "v1",
            published_at: new Date(now - 3000 + i * 1000).toISOString(),
            prerelease: i === 2,
          });
    },
    signal,
    now,
  );
  assert.equal(partial, true);
  assert.deepEqual(
    rows.map((a) => a.slug),
    [catalogue[1].slug, catalogue[0].slug],
  );
});
test("Recommendations explain related apps and exclude existing items", () => {
  const linked = new Map([["sharex/sharex", { ready: true }]]);
  const rows = suggestions(linked, [catalogue[0]], [{ name: "OBS Studio" }]);
  assert.ok(rows.some((a) => a.name === "Flameshot" && a.reason === "ShareX"));
  assert.ok(
    rows.every((a) => !["LocalSend", "ShareX", "OBS Studio"].includes(a.name)),
  );
  assert.deepEqual(suggestions(new Map(), [], []), []);
});
test("Rate limits stop release requests", async () => {
  let count = 0;
  await assert.rejects(
    shelf(
      "New releases",
      async () => {
        count++;
        return new Response(null, { status: 429 });
      },
      signal,
      now,
    ),
    /limit/,
  );
  assert.ok(count <= 2);
});
