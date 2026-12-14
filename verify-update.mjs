import { readFileSync } from "node:fs";
import { verify, createHash, createPublicKey } from "node:crypto";
import assert from "node:assert/strict";
const [file, version] = process.argv.slice(2);
const lines = (path) =>
  Buffer.from(readFileSync(path, "utf8").trim(), "base64")
    .toString()
    .split(/\r?\n/);
const decode = (s) => Buffer.from(s, "base64");
const pub = decode(lines("desktop/update.pub")[1]);
const key = createPublicKey({
  format: "der",
  type: "spki",
  key: Buffer.concat([
    Buffer.from("302a300506032b6570032100", "hex"),
    pub.subarray(10),
  ]),
});
const [, raw, comment, global] = lines(file + ".sig");
const signature = decode(raw);
assert(
  signature.subarray(2, 10).equals(pub.subarray(2, 10)),
  "Wrong signing key",
);
const body = signature.subarray(10);
assert(comment.startsWith("trusted comment: "));
const trusted = comment.slice("trusted comment: ".length);
assert(
  verify(
    null,
    Buffer.concat([body, Buffer.from(trusted)]),
    key,
    decode(global),
  ),
  "Invalid signature metadata",
);
assert.equal(
  trusted.split("\t").find((s) => s.startsWith("version:")),
  "version:" + version,
);
assert.equal(signature.toString("ascii", 0, 2), "ED");
assert(
  verify(
    null,
    createHash("blake2b512").update(readFileSync(file)).digest(),
    key,
    body,
  ),
  "Installer signature mismatch",
);
console.log("Verified Hatch update " + version);
