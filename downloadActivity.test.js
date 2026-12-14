import test from "node:test";
import assert from "node:assert/strict";
import { activity, queueAction, recentDownloads } from "./downloadActivity.js";
const job = {
  slug: "owner/app",
  tag: "v1",
  file: { name: "demo.exe" },
  path: "C:/secret",
};
const other = { ...job, slug: "owner/other" };
test("queue avoids duplicates and preserves different release choices", () => {
  assert.equal(
    queueAction(job, [other], { ...job, slug: "OWNER/App" }),
    "current",
  );
  assert.equal(queueAction(job, [other], other), "queued");
  assert.equal(queueAction(job, [], { ...job, tag: "v2" }), "add");
  assert.equal(queueAction(job, Array(20).fill(job), other), "full");
});
test("restart retains project names without paths, errors or runnable requests", () => {
  assert.equal(activity(job, [], [], "blocked")[0].status, "File check failed");
  const records = activity({ ...job, path: null }, [other], []);
  assert.deepEqual(
    records.map((x) => x.status),
    ["Interrupted", "Never started"],
  );
  assert.deepEqual(Object.keys(records[0]), ["slug", "status", "time"]);
  assert.equal(activity(job, [], records).length, 2);
  assert.equal(
    activity({ ...job, path: null, error: "secret" }, [], [])[0].status,
    "Stopped",
  );
  assert.deepEqual(
    recentDownloads([null, { ...records[0], slug: "../bad" }, false]),
    [],
  );
  assert.equal(
    recentDownloads(
      Array.from({ length: 30 }, (_, i) => ({
        ...records[0],
        slug: "owner/app" + i,
      })),
    ).length,
    20,
  );
});
