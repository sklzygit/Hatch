export const defaults = {
  format: "",
  processor: false,
  stars: 0,
  days: 0,
  hideLibrary: false,
  savedOnly: false,
};
export const options = {
  format: [
    ["", "Any project"],
    ["windows", "Windows files"],
    ["installer", "Installer"],
    ["zip", "ZIP archive"],
    ["exe", "EXE program"],
    ["msix", "Windows app package"],
  ],
  stars: [
    [0, "Any number"],
    [100, "100+ stars"],
    [1000, "1,000+ stars"],
    [10000, "10,000+ stars"],
  ],
  days: [
    [0, "Any time"],
    [30, "Last 30 days"],
    [180, "Last 6 months"],
    [365, "Last year"],
  ],
};
export const labels = {
  processor: "Matches my processor",
  savedOnly: "Saved only",
  hideLibrary: "Hide library items",
};
export function activeFilters(filters) {
  return Object.keys(defaults)
    .filter((key) => filters[key] !== defaults[key])
    .map((key) => [
      key,
      labels[key] || options[key].find(([v]) => v === filters[key])?.[1],
    ]);
}
export function qualifiers({ stars, days } = defaults, now = Date.now()) {
  let suffix = "";
  if (stars && options.stars.some(([n]) => stars === n))
    suffix += " stars:>=" + stars;
  if (days && options.days.some(([n]) => days === n))
    suffix +=
      " pushed:>=" + new Date(now - days * 86400000).toISOString().slice(0, 10);
  return suffix;
}
export function includesApp(app, filters, saved, linked) {
  const slug = app.slug.toLowerCase();
  if (filters.savedOnly && !saved.some((a) => a.slug.toLowerCase() === slug))
    return false;
  if (filters.hideLibrary && linked.has(slug)) return false;
  if (!filters.format && !filters.processor) return true;
  return !!app.plan?.files.some((file) => {
    if (filters.processor && (!app.plan.arch || file.cpu !== app.plan.arch))
      return false;
    switch (filters.format) {
      case "installer":
        return file.kind === "Windows installer";
      case "exe":
        return file.kind === "Windows executable";
      case "zip":
        return file.kind === "ZIP archive";
      case "msix":
        return ["Windows app package", "Windows app bundle"].includes(
          file.kind,
        );
      default:
        return true;
    }
  });
}

const aliases = [
  [
    /^(?:record(?:ing)? (?:my )?screen|screen recording|capture my screen)$/,
    "screen recorder",
  ],
  [/^(?:edit(?:ing)? (?:my )?photos?|image editing)$/, "photo editor"],
  [/^(?:edit(?:ing)? videos?|video editing)$/, "video editor"],
  [/^(?:send|share|transfer) files?(?: to phone)?$/, "file transfer"],
  [/^(?:take )?screenshots?$/, "screenshot"],
  [/^record(?:ing)? audio$/, "audio recorder"],
  [/^(?:play|watch) videos?$/, "video player"],
];
export function taskTerm(value) {
  const text = value.trim().replace(/\s+/g, " ");
  const task = text
    .toLowerCase()
    .replace(/^(?:i (?:want|need) to |(?:an? )?(?:app|tool) (?:for |to ))/, "");
  return aliases.find(([re]) => re.test(task))?.[1] || text;
}
export function normalise(value) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9+\p{L}]+/gu, " ")
    .trim();
}
