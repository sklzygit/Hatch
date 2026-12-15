import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { homedir } from "node:os";

const out = resolve("target/store");
mkdirSync(out, { recursive: true });
const env = { ...process.env, VITE_HATCH_STORE: "1" };
const flags =
  env.CARGO_ENCODED_RUSTFLAGS?.split("\x1f") ??
  (env.RUSTFLAGS || "").split(/\s+/).filter(Boolean);
flags.push(
  "--remap-path-prefix=" + homedir() + "=home",
  "--remap-path-prefix=" + resolve(".") + "=workspace",
);
env.CARGO_ENCODED_RUSTFLAGS = flags.join("\x1f");
env.TAURI_CONFIG = JSON.stringify({
  build: { frontendDist: "../target/store/ui" },
});
function run(cmd, args) {
  execFileSync(cmd, args, { env, stdio: "inherit" });
}
run(process.execPath, [
  "node_modules/vite/bin/vite.js",
  "build",
  "--outDir",
  "target/store/ui",
]);
const options = [
  "--release",
  "--locked",
  "-p",
  "hatchdesk-desktop",
  "--features",
  "custom-protocol,store",
  "--target-dir",
  "target/store/cargo",
];
if (process.argv.includes("--test")) {
  run("cargo", [
    "test",
    ...options,
    "store_activation_only_previews_valid_repositories",
  ]);
}
run("cargo", ["build", ...options]);
const binary = readFileSync(join(out, "cargo/release/hatchdesk-desktop.exe"));
for (const encoding of ["utf8", "utf16le"]) {
  if (binary.includes(Buffer.from(homedir(), encoding)))
    throw Error("Local path in executable");
}
writeFileSync(join(out, "OpenHatch.exe"), binary);
await import("./store/pack.mjs");
