function id(path) {
  return path.replaceAll("/", "\\").replace(/\\+$/, "").toLowerCase();
}
export function loadProjects(storage = localStorage) {
  try {
    const stored = JSON.parse(storage.projects || storage.recent || "[]");
    return stored
      .map((row) =>
        typeof row === "string"
          ? {
              path: row,
              name: row.split(/[\\/]/).filter(Boolean).pop() || row,
              tags: [],
            }
          : row,
      )
      .filter(
        (p) =>
          typeof p?.path === "string" &&
          p.path &&
          typeof p.name === "string" &&
          p.name &&
          Array.isArray(p.tags) &&
          p.tags.every((tag) => typeof tag === "string"),
      );
  } catch {
    return [];
  }
}
export function record(projects, report) {
  const prev = projects.find((p) => id(p.path) === id(report.path));
  const { path, name, tags } = report;
  return [
    {
      path,
      name: name || path,
      tags,
      issues: report.steps.length,
      kind: projectKind(report),
      runnable: !!report.scripts?.length,
      scanned: Date.now(),
      pinned: prev?.pinned || false,
    },
    ...projects.filter((p) => p !== prev),
  ];
}

export function loadGroups(projects, storage = localStorage) {
  try {
    const groups = JSON.parse(storage.launchGroups || "[]");
    return groups.filter(
      (group) =>
        typeof group?.name === "string" &&
        Array.isArray(group.targets) &&
        group.targets.length >= 2 &&
        group.targets.length <= 8 &&
        group.targets.every(
          (t) =>
            typeof t?.script === "string" &&
            projects.some((p) => p.path === t.path),
        ),
    );
  } catch {
    return [];
  }
}

export function commandPreview(script) {
  return isDesktop(script.name) ||
    ["main.py", "app.py", "Go", "Rust"].includes(script.name)
    ? script.body
    : "npm --ignore-scripts run " + script.name + "\n\n" + script.body;
}

export function isDesktop(name) {
  return [
    "Desktop",
    "tauri:dev",
    "desktop:dev",
    "Desktop (dev)",
    "Desktop (start)",
    "electron:dev",
    "electron:start",
  ].includes(name);
}
export function projectKind(report) {
  if (report.scripts?.some((s) => isDesktop(s.name))) return "Desktop app";
  if (report.tags?.some((t) => ["Vite", "React", "Next.js"].includes(t)))
    return "Web interface";
  if (report.scripts?.length) return "Program";
  return "Project";
}
export function quickKey(path) {
  return "quick:" + path.toLowerCase();
}
export async function fingerprint(path, script) {
  const bytes = new TextEncoder().encode(
    JSON.stringify([path.toLowerCase(), script.name, script.body]),
  );
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export async function approvedTarget(report, storage = localStorage) {
  if (report.steps.length) return null;
  const target = report.scripts?.find(
    (s) => s.name === storage.getItem("launch:" + report.path.toLowerCase()),
  );
  if (
    !target ||
    storage.getItem(quickKey(report.path)) !==
      (await fingerprint(report.path, target))
  )
    return null;
  return target;
}

export function newerRelease(current, tag) {
  const parse = (v) =>
    /^v?\d+\.\d+\.\d+$/.test(v)
      ? v.replace(/^v/, "").split(".").map(Number)
      : null;
  const now = parse(current),
    next = parse(tag);
  if (!now || !next) return false;
  const i = next.findIndex((n, i) => n !== now[i]);
  return i !== -1 && next[i] > now[i];
}
