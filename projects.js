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
      scanned: Date.now(),
      pinned: prev?.pinned || false,
    },
    ...projects.filter((p) => p !== prev),
  ];
}
