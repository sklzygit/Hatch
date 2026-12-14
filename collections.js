const key = "hatchCollections";
export const itemKey = (p) =>
  (p.app ? "app:" : "project:") + p.path.replaceAll("/", "\\").toLowerCase();
export function readGroups(storage = localStorage) {
  try {
    const data = JSON.parse(storage.getItem(key) || "[]");
    if (
      Array.isArray(data) &&
      data.every(
        (g) =>
          typeof g?.name === "string" &&
          Array.isArray(g.items) &&
          g.items.every((k) => typeof k === "string"),
      )
    )
      return data;
  } catch {}
  return [];
}
export function writeGroups(groups, storage = localStorage) {
  storage.setItem(key, JSON.stringify(groups));
}
export function moveMember(old, path, storage = localStorage) {
  if (!old || !path) return;
  const a = itemKey({ app: true, path: old }),
    b = itemKey({ app: true, path });
  const groups = readGroups(storage);
  if (groups.some((g) => g.items.includes(a)))
    writeGroups(
      groups.map((g) => ({
        ...g,
        items: [...new Set(g.items.map((k) => (k === a ? b : k)))],
      })),
      storage,
    );
}
export function groupNames(p, groups) {
  return groups.filter((g) => g.items.includes(itemKey(p))).map((g) => g.name);
}
