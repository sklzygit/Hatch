import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { Resvg } from "@resvg/resvg-js";
const verify = process.argv.includes("--check");
const read = (p) => readFileSync(p, "utf8").replaceAll("\r", "").trim();
function exportFile(path, content) {
  if (!verify) {
    writeFileSync(path, content);
    return;
  }
  const matches =
    typeof content === "string"
      ? read(path) === content.trim()
      : readFileSync(path).equals(content);
  if (!matches) throw Error(path + " has drifted. Run npm run brand.");
}
function svg(w, h, contents) {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    w +
    '" height="' +
    h +
    '" viewBox="0 0 ' +
    w +
    " " +
    h +
    '" role="img" aria-label="Hatch">' +
    contents +
    "</svg>"
  );
}
const symbol = read("brand/symbol.svg");
// Align the sound rays with the mouth, independent of the size of the export.
const [, pivot, angle] = symbol.match(
  /id="beak" transform="(translate\([^)]+\)) rotate\(([-.\d]+)\)"/,
);
const chirps = symbol.split('id="chirps"')[1];
const rays = [
  ...chirps.matchAll(/<g transform="rotate\(([-.\d]+)\)">([^\n]+)<\/g>/g),
];
if (
  !chirps.startsWith(' transform="' + pivot + '"') ||
  rays.length !== 3 ||
  rays.some(
    ([, a, path], i) =>
      Number(a) !== Number(angle) + (i - 1) * 30 || path !== rays[1][2],
  )
) {
  throw Error(
    "Chirp marks must share the beak origin, use identical paths, and be spaced 30 degrees apart.",
  );
}
const bird = symbol.slice(
  symbol.indexOf('<g id="hatchling"'),
  symbol.lastIndexOf("</svg>"),
);
const letters = read("brand/wordmark-on-light.svg").match(/<path [^]*?\/>/)[0];
const render = (src, width) =>
  new Resvg(src, {
    fitTo: { mode: "width", value: width },
    font: { sansSerifFamily: "Arial", monospaceFamily: "Consolas" },
  })
    .render()
    .asPng();
function pair(name, source, width) {
  exportFile("brand/" + name + ".svg", source);
  // Banner text depends on installed system fonts.
  if (!verify || name !== "banner")
    exportFile("brand/" + name + ".png", render(source, width));
}
for (const size of [16, 32, 48, 128])
  exportFile("extension/icons/" + size + ".png", render(symbol, size));
for (const dest of ["mark.svg", "docs/symbol.svg"]) exportFile(dest, symbol);
for (const dest of ["docs/mascot.png", "brand/mascot.png"])
  exportFile(dest, render(symbol, 1024));
for (const [surface, ink] of [
  ["light", "#211f1d"],
  ["dark", "#fff6e7"],
]) {
  const word = '<g fill="' + ink + '">' + letters + "</g>";
  const lockup = svg(
    350,
    96,
    '<g transform="scale(.75)">' +
      bird +
      '</g><g transform="translate(108 9)">' +
      word +
      "</g>",
  );
  pair("hatch-on-" + surface, lockup, 1400);
  if (surface === "light") {
    exportFile("docs/hatch-on-light.svg", lockup);
    exportFile(
      "brand/wordmark-on-light.png",
      render(read("brand/wordmark-on-light.svg"), 960),
    );
  } else pair("wordmark-on-dark", svg(240, 76, word), 960);
}
const banner = svg(
  1280,
  640,
  '<defs><pattern id="dot" width="23" height="23" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.4" fill="#5d544b"/></pattern></defs><rect width="1280" height="640" fill="#211f1d"/><rect width="1280" height="640" fill="url(#dot)"/><circle cx="1010" cy="300" r="342" fill="#ff703a"/><circle cx="1010" cy="300" r="318" stroke="#211f1d" stroke-width="2" fill="none"/><g transform="translate(735 55) scale(4)">' +
    bird +
    '</g><g transform="translate(77 187) scale(2.18)" fill="#fff6e7">' +
    letters +
    '</g><text x="85" y="146" fill="#ff7844" font-size="24" font-family="monospace" font-weight="bold" letter-spacing="4">DEVELOPER TOOLS / WINDOWS</text><text x="82" y="424" fill="#fff6e7" font-size="39" font-family="Arial,sans-serif" font-weight="bold" letter-spacing="-1">From clone to first run.</text><path stroke="#ff7844" stroke-width="9" d="M85 502h92"/>',
);
pair("banner", banner, 1280);
exportFile("docs/banner.png", readFileSync("brand/banner.png"));
execFileSync(
  process.execPath,
  [
    "node_modules/@tauri-apps/cli/tauri.js",
    "icon",
    "brand/symbol.svg",
    "-o",
    "target/brand",
  ],
  { stdio: "pipe" },
);
for (const file of ["icon.ico", "icon.png"]) {
  for (const dir of ["brand", "desktop/icons"])
    exportFile(dir + "/" + file, readFileSync("target/brand/" + file));
}
