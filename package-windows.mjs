import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { bundleSetup } from "./desktop/setup/build.mjs";

const env = { ...process.env };
const flags =
  env.CARGO_ENCODED_RUSTFLAGS?.split("\x1f") ??
  (env.RUSTFLAGS || "").split(/\s+/).filter(Boolean);
for (const [dir, name] of [
  [homedir(), "home"],
  [resolve("."), "workspace"],
]) {
  flags.push("--remap-path-prefix=" + dir + "=" + name);
}
env.CARGO_ENCODED_RUSTFLAGS = flags.join("\x1f");
function run(cmd, args, cwd = ".") {
  execFileSync(cmd, args, { cwd, env, stdio: "inherit" });
}
run("cargo", ["build", "--locked", "--release", "--bin", "hatchdesk"]);
run(
  process.execPath,
  [
    resolve("node_modules/@tauri-apps/cli/tauri.js"),
    "build",
    "--bundles",
    "nsis",
  ],
  "desktop",
);
const dir = "target/release/bundle/nsis";
const version = readFileSync("desktop/Cargo.toml", "utf8").match(
  /^version\s*=\s*"([^"]+)"/m,
)[1];
const setup = readdirSync(dir).find(
  (n) => n === "Hatch_" + version + "_x64-setup.exe",
);
if (!setup) throw Error("Expected Windows x64 installer is missing");
bundleSetup(dir + "/" + setup);
for (const path of [
  "target/release/hatchdesk-desktop.exe",
  "target/release/hatchdesk.exe",
  dir + "/" + setup,
]) {
  const bytes = readFileSync(path);
  for (const enc of ["utf8", "utf16le"]) {
    if (bytes.includes(Buffer.from(homedir(), enc)))
      throw Error("Local home directory found in " + path);
  }
  writeFileSync(
    path + ".sha256",
    createHash("sha256").update(bytes).digest("hex") +
      "  " +
      path.split("/").pop() +
      "\n",
  );
}
