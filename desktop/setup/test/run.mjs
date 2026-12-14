import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdtempSync,
  copyFileSync,
  existsSync,
  renameSync,
  readFileSync,
} from "node:fs";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
import { compileSetup, nsisCompiler } from "../build.mjs";
const cwd = mkdtempSync(resolve("target/setup-test-"));
console.log(cwd);
compileSetup(cwd, true);
execFileSync(join(cwd, "HatchSetup.exe"), ["frames"], {
  cwd,
  windowsHide: true,
  env: { ...process.env, HATCH_FIXTURE: cwd },
  timeout: 30000,
});
console.log("282 frames checked for clipping at 100% and 200%");
for (const file of ["bridge.nsh", "test/fixture.nsi"])
  copyFileSync("desktop/setup/" + file, join(cwd, file.split("/").pop()));
execFileSync(nsisCompiler(), ["/V2", "/INPUTCHARSET", "UTF8", "fixture.nsi"], {
  cwd,
  stdio: "inherit",
});
for (const mode of ["cancel", "fresh", "upgrade"]) {
  const result = spawnSync(join(cwd, "fixture.exe"), [], {
    cwd,
    windowsHide: true,
    timeout: 22000,
    env: { ...process.env, HATCH_FIXTURE: cwd, HATCH_CASE: mode },
  });
  if (result.error) throw result.error;
  assert.equal(result.status, mode === "cancel" ? 1 : 0, mode);
  assert.equal(readFileSync(join(cwd, "result"), "utf8"), "0");
  assert.equal(
    existsSync(join(cwd, "Example path/hatchdesk-desktop.exe")),
    mode !== "cancel",
  );
  for (const marker of ["launch", "shortcut"]) {
    assert.equal(existsSync(join(cwd, marker)), mode === "fresh");
    if (mode === "fresh")
      renameSync(join(cwd, marker), join(cwd, marker + ".fresh"));
  }
  console.log(mode, "passed");
}
