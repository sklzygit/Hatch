// Read only public GitHub counters. No code from this script runs in Hatch.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
const api = "https://api.github.com/repos/sklzygit/Hatch";
async function get(path) {
  const r = await fetch(api + path, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Error("GitHub returned " + r.status + " for " + path);
  return r.json();
}
const repo = await get("");
const stable = [];
for (let page = 1; page <= 50; page++) {
  const rows = await get("/releases?per_page=100&page=" + page);
  stable.push(...rows.filter((r) => !r.draft && !r.prerelease));
  if (rows.length < 100) break;
  if (page === 50) throw Error("Release list incomplete");
}
const counts = {
  stars: repo.stargazers_count,
  forks: repo.forks_count,
  installer: 0,
  portable: 0,
  cli: 0,
  chromium: 0,
  vscode: 0,
};
const names = {
  "Hatch-Setup-x64.exe": "installer",
  "Hatch-Portable-x64.zip": "portable",
  "hatchdesk.exe": "cli",
  "Hatch-Chromium.zip": "chromium",
  "Hatch-VSCode.vsix": "vscode",
};
const releases = {};
for (const release of stable) {
  const row = {};
  for (const asset of release.assets) {
    if (!Object.hasOwn(names, asset.name)) continue;
    const key = names[asset.name];
    row[key] = asset.download_count;
    counts[key] += asset.download_count;
  }
  releases[release.tag_name] = row;
}
const dir = "target/adoption",
  file = dir + "/history.json";
mkdirSync(dir, { recursive: true });
const history = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
const previous = history.at(-1);
const current = { date: new Date().toISOString(), counts, releases };
history.push(current);
writeFileSync(file, JSON.stringify(history, null, 2) + "\n");
console.table(
  Object.entries(counts).map(([metric, total]) => ({
    metric,
    total,
    change: previous ? total - previous.counts[metric] : "baseline",
  })),
);
console.log(
  "Stable GitHub assets only. Downloads include updates, repeat downloads and test traffic. They do not measure unique users.",
);
console.log("Local snapshots saved to " + file);
