import { repoSlug } from "./diagnostics.js";

const raw = "https://raw.githubusercontent.com/";
export function iconPath(path) {
  if (
    typeof path !== "string" ||
    path.length > 210 ||
    !/^[-a-z0-9_./ ]+\.(png|ico|webp)$/i.test(path) ||
    path.split("/").some((p) => !p || p === "." || p === "..")
  )
    return false;
  if (
    /screenshot|banner|badge|sponsor|node_modules|vendor|example|third.party|uninstall|tray|testdata/i.test(
      path,
    )
  )
    return false;
  return (
    /(?:^|[-_/. ])(?:appicon|app-icon|logo|icon|favicon|app)(?:[-_/. ]|[0-9])/i.test(
      path,
    ) || /\/icons?\/.*\d+x\d+\.png$/i.test(path)
  );
}
export function readmeIcon(slug, text) {
  for (const [, src] of text.matchAll(
    /(?:src\s*=\s*["']|!\[[^\]]*\]\()([^\s"'<>)]*)/gi,
  )) {
    let path = src.split(/[?#]/)[0].replace(/^\.?\//, "");
    for (const prefix of [
      raw + slug + "/",
      "https://github.com/" + slug + "/blob/",
    ]) {
      if (path.toLowerCase().startsWith(prefix.toLowerCase()))
        path = path.slice(prefix.length).split("/").slice(1).join("/");
    }
    if (iconPath(path)) return path;
  }
}
export function treeIcon(tree) {
  if (!Array.isArray(tree)) return;
  const options = tree.filter(
    (a) =>
      a?.type === "blob" && a.size > 0 && a.size <= 524288 && iconPath(a.path),
  );
  const score = (a) =>
    (/\.ico$/i.test(a.path) ? 3 : 0) +
    (/windows|appicon|128|256/i.test(a.path) ? 2 : 0) -
    a.path.length / 100;
  return options.sort((a, b) => score(b) - score(a))[0]?.path;
}

async function limited(url, max, binary = false) {
  const res = await fetch(url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw Error("Image source unavailable");
  const reader = res.body.getReader(),
    chunks = [];
  let size = 0;
  try {
    while (size < max) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max && binary) throw Error("Image too large");
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  const blob = new Blob(chunks);
  return binary ? blob : blob.text();
}

async function load(slug, deep) {
  if (repoSlug("https://github.com/" + slug) !== slug) return;
  const root = raw + slug + "/HEAD/";
  let path;
  if (deep) {
    const data = JSON.parse(
      await limited(
        "https://api.github.com/repos/" + slug + "/git/trees/HEAD?recursive=1",
        1250000,
      ),
    );
    path = treeIcon(data.tree);
  } else path = readmeIcon(slug, await limited(root + "README.md", 16384));
  if (!path) return;
  const blob = await limited(root + path, 524288, true);
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const w = image.naturalWidth,
      h = image.naturalHeight;
    if (
      w < 24 ||
      w > 2048 ||
      h < 24 ||
      h > 2048 ||
      w / h < 0.88 ||
      w / h > 1.14
    )
      return;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 100;
    canvas.getContext("2d").drawImage(image, 0, 0, 100, 100);
    return canvas.toDataURL();
  } finally {
    URL.revokeObjectURL(url);
  }
}
const jobs = new Map();
let budget = 3;
function once(key, task) {
  if (!jobs.has(key)) {
    if (jobs.size >= 140) jobs.delete(jobs.keys().next().value);
    jobs.set(
      key,
      task().catch(() => null),
    );
  }
  return jobs.get(key);
}
export async function projectIcon(slug, deep) {
  const first = await once(slug, () => load(slug, false));
  if (first) return first;
  const key = "tree:" + slug;
  if (!jobs.has(key) && (!deep || budget <= 0)) return;
  return once(key, () => {
    budget--;
    return load(slug, true);
  });
}
