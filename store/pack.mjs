import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  copyFileSync,
  existsSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import assert from "node:assert/strict";

const out = resolve("target/store");
const root = mkdtempSync(join(out, "stage-"));
const assets = join(root, "Assets");
mkdirSync(assets);
const sdk = join(process.env["ProgramFiles(x86)"], "Windows Kits/10/bin");
const tool = readdirSync(sdk)
  .sort((a, b) => b.localeCompare(a, "en", { numeric: true }))
  .map((v) => join(sdk, v, "x64/makeappx.exe"))
  .find((p) => existsSync(p));
if (!tool) throw Error("Install Windows SDK MakeAppx.");
const version =
  readFileSync("desktop/Cargo.toml", "utf8").match(
    /^version\s*=\s*"(\d+\.\d+\.\d+)"/m,
  )[1] + ".0";
const manifest = readFileSync("store/AppxManifest.xml", "utf8").replace(
  "@VERSION@",
  version,
);
writeFileSync(join(root, "AppxManifest.xml"), manifest);
copyFileSync(join(out, "OpenHatch.exe"), join(root, "OpenHatch.exe"));
copyFileSync("LICENSE", join(root, "LICENSE.txt"));
copyFileSync("docs/third-party.txt", join(root, "ThirdPartyNotices.txt"));
const icon = readFileSync("mark.svg", "utf8");
for (const size of [44, 50, 150]) {
  for (const scale of [100, 125, 150, 200, 400]) {
    const pixels = Math.round((size * scale) / 100);
    const png = new Resvg(icon, { fitTo: { mode: "width", value: pixels } })
      .render()
      .asPng();
    writeFileSync(
      join(assets, "Logo" + size + ".scale-" + scale + ".png"),
      png,
    );
  }
}
const pri = tool.replace(/makeappx.exe$/i, "makepri.exe");
const config = join(out, "priconfig.xml");
execFileSync(pri, ["createconfig", "/cf", config, "/dq", "en-US", "/o"], {
  stdio: "inherit",
});
// Include all display scales in this single MSIX.
writeFileSync(
  config,
  readFileSync(config, "utf8").replace(/<packaging>[\s\S]*?<\/packaging>/, ""),
);
const entry = readFileSync(join(out, "ui/index.html"), "utf8").match(
  /src="\/assets\/(index-[^"]+\.js)"/,
)[1];
assert.ok(
  readFileSync(join(root, "OpenHatch.exe")).includes(entry),
  "Store UI missing from binary",
);
assert.ok(
  readFileSync(join(out, "ui/assets", entry), "utf8").includes(
    "Microsoft Store manages this copy",
  ),
);
execFileSync(
  pri,
  [
    "new",
    "/pr",
    root,
    "/cf",
    config,
    "/mn",
    join(root, "AppxManifest.xml"),
    "/of",
    join(root, "resources.pri"),
    "/o",
  ],
  { stdio: "inherit" },
);
assert.deepEqual(
  readdirSync(root).filter((name) => name.endsWith(".pri")),
  ["resources.pri"],
);
const file = join(out, "OpenHatch_" + version + "_x64.msix");
execFileSync(tool, ["pack", "/d", root, "/p", file, "/o"], {
  stdio: "inherit",
});
const check = mkdtempSync(join(out, "verify-"));
execFileSync(tool, ["unpack", "/p", file, "/d", check, "/o"], {
  stdio: "inherit",
});
for (const path of readdirSync(root, { recursive: true })) {
  if (path !== "Assets")
    assert.ok(
      readFileSync(join(root, path)).equals(readFileSync(join(check, path))),
      path,
    );
}
console.log("Verified", file);
