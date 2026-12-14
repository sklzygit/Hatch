import { repoSlug } from "./diagnostics.js";
import { releasePlan } from "./releases.js";
import { catalogue } from "./discover.js";

import { taskTerm, qualifiers, normalise } from "./discoveryFilters.js";
const pageSize = 12;
export const keyFor = (slug) => slug.toLowerCase();
export const featured = (slug) =>
  catalogue.find((a) => keyFor(a.slug) === keyFor(slug));
function valid(slug) {
  return (
    typeof slug === "string" && repoSlug("https://github.com/" + slug) === slug
  );
}
export function publicApp(data) {
  if (
    !data ||
    data.private !== false ||
    data.archived ||
    data.disabled ||
    data.fork ||
    !valid(data.full_name)
  )
    return null;
  const slug = data.full_name;
  const description =
    typeof data.description === "string"
      ? data.description
          .replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, " ")
          .slice(0, 300)
      : "";
  return {
    ...(featured(slug) ?? {
      slug,
      name: slug.split("/")[1],
      description: description || "No description provided.",
    }),
    stars: Number.isSafeInteger(data.stargazers_count)
      ? Math.max(0, data.stargazers_count)
      : 0,
  };
}
export function readBookmarks(raw) {
  try {
    const values = JSON.parse(raw);
    if (!Array.isArray(values)) return [];
    return [
      ...new Map(
        values
          .map((v) =>
            typeof v === "string" ? valid(v) && featured(v) : publicApp(v),
          )
          .filter(Boolean)
          .map((app) => [keyFor(app.slug), app]),
      ).values(),
    ];
  } catch {
    return [];
  }
}
export function encodeBookmarks(apps) {
  return JSON.stringify(
    apps.map(
      (app) =>
        featured(app.slug)?.slug ?? {
          full_name: app.slug,
          private: false,
          description: app.description,
          stargazers_count: app.stars,
        },
    ),
  );
}
export function searchUrl(input, page = 1, sort = "best", filters) {
  const q = input.trim();
  if (
    !q ||
    q.length > 160 ||
    /[\\:@?#]/.test(q.replace(/^https:\/\/github\.com\//i, ""))
  )
    throw Error("Enter an app name, a task or a public GitHub repository.");
  const exact = repoSlug(q) || (!q.includes(" ") && valid(q) ? q : null);
  if (exact) return "https://api.github.com/repos/" + exact;
  if (q.includes("/") || q.includes("://"))
    throw Error(
      "Use a public GitHub link without a branch or extra parameters.",
    );
  const params = new URLSearchParams({
    q:
      q +
      " in:name,description,topics is:public archived:false fork:false" +
      qualifiers(filters),
    per_page: pageSize,
    page,
  });
  if (sort === "stars" || sort === "updated") params.set("sort", sort);
  return "https://api.github.com/search/repositories?" + params;
}
const cooldown = new Map();
function limitError(resource, until) {
  const task = resource === "search" ? "searches" : "download checks";
  const when = new Date(until).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
  return Object.assign(
    Error(
      "GitHub has paused requests for " + task + ". Try again at " + when + ".",
    ),
    { limited: true, until },
  );
}
async function get(url, signal, request) {
  const resource = url.includes("/search/") ? "search" : "releases";
  if (request === fetch && cooldown.get(resource) > Date.now())
    throw limitError(resource, cooldown.get(resource));
  const res = await request(url, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  });
  if (res.status === 403 || res.status === 429) {
    const after = Number(res.headers?.get("retry-after"));
    const reset = Number(res.headers?.get("x-ratelimit-reset")) * 1000;
    const now = Date.now();
    const until =
      after > 0 ? now + after * 1000 : reset > now ? reset : now + 60000;
    if (request === fetch) cooldown.set(resource, until);
    throw limitError(resource, until);
  }
  if (res.status === 404) return null;
  if (res.status === 422)
    throw Error("Try a shorter search or a different app name.");
  if (!res.ok) throw Error("GitHub is unavailable. Try again later.");
  return res.json();
}
export async function findPublic(
  input,
  page,
  sort,
  signal,
  request = fetch,
  filters,
) {
  input = taskTerm(input);
  const url = searchUrl(input, page, sort, filters);
  const data = await get(url, signal, request);
  const exact = url.includes("/repos/");
  const list = exact ? [data] : data?.items;
  if (!Array.isArray(list))
    throw Error("GitHub returned an unexpected result.");
  const rows = [
    ...new Map(
      list
        .map(publicApp)
        .filter(Boolean)
        .map((a) => [keyFor(a.slug), a]),
    ).values(),
  ];
  // Supplement broad task searches without restricting exact app names to Windows keywords.
  if (
    !exact &&
    page === 1 &&
    sort === "best" &&
    /\s/.test(input.trim()) &&
    input.trim().length <= 152 &&
    !/\bwindows\b/i.test(input)
  ) {
    const extra = await get(
      searchUrl(input.trim() + " windows", 1, sort, filters),
      signal,
      request,
    ).catch(() => null);
    const known = new Set(rows.map((a) => keyFor(a.slug)));
    for (const item of extra?.items || []) {
      const a = publicApp(item);
      if (a && !known.has(keyFor(a.slug))) {
        rows.push(a);
        known.add(keyFor(a.slug));
      }
    }
  }
  if (!exact && sort === "best") {
    const score = (a) => {
      const name = a.slug.split("/")[1].toLowerCase();
      const desktop = /\b(windows|desktop|gui|win32|win64)\b/i.test(
        a.description,
      );
      const library =
        /\b(library|sdk|framework|tutorial|api client|examples|plugin|wrapper|bindings|awesome|template)\b/i.test(
          a.description,
        );
      return (
        (normalise(name).replaceAll(" ", "") ===
        normalise(input).replaceAll(" ", "")
          ? 50
          : normalise(name).includes(normalise(input))
            ? 4
            : 0) +
        (featured(a.slug) ? 6 : 0) +
        (desktop ? 5 : 0) +
        (/windows/i.test(a.description) ? 2 : 0) -
        (library ? 4 : 0) +
        Math.log10(1 + a.stars)
      );
    };
    rows.sort((a, b) => score(b) - score(a));
  }
  return {
    rows,
    exact,
    more: !exact && page * pageSize < Math.min(1000, data.total_count),
    partial: !!data?.incomplete_results,
  };
}
export async function inspectRelease(slug, arch, signal, request = fetch) {
  if (!valid(slug)) throw Error("Invalid repository");
  const data = await get(
    "https://api.github.com/repos/" + slug + "/releases/latest",
    signal,
    request,
  );
  return releasePlan(slug, data, arch);
}
export function rankResults(rows, term, sort) {
  if (sort !== "best") return rows;
  function weight(app) {
    const p = app.plan;
    if (
      normalise(app.slug.split("/")[1]).replaceAll(" ", "") ===
      normalise(term).replaceAll(" ", "")
    )
      return 4;
    if (!p) return 1;
    if (!p.files.length) return 0;
    return p.arch && p.files.some((f) => f.cpu === p.arch) ? 3 : 2;
  }
  return [...rows].sort((a, b) => weight(b) - weight(a));
}
export function windowsLabel(plan) {
  if (!plan) return "";
  if (plan.state === "none") return "No stable release";
  if (!plan.files.length) return "No clear Windows file";
  if (plan.arch && plan.files.some((f) => f.cpu === plan.arch))
    return "Windows " + plan.arch;
  return "Check processor";
}
