import { catalogue, collections } from "./discover.js";
import { keyFor, publicApp } from "./githubSearch.js";

export function suggestions(linked, saved, projects) {
  const known = new Set([
    ...linked.keys(),
    ...saved.map((a) => keyFor(a.slug)),
  ]);
  const seeds = catalogue.filter(
    (a) =>
      known.has(keyFor(a.slug)) ||
      projects.some(
        (p) =>
          (typeof p.firstRun === "string" &&
            keyFor(p.firstRun) === keyFor(a.slug)) ||
          p.name?.toLowerCase() === a.name.toLowerCase(),
      ),
  );
  return catalogue
    .filter((a) => !seeds.includes(a))
    .map((app) => {
      let score = 0,
        reason;
      for (const seed of seeds) {
        const pair = Object.values(collections).some(
          (list) => list.includes(app.name) && list.includes(seed.name),
        );
        if (pair || seed.category === app.category) {
          score += pair ? 3 : 1;
          if (!reason || pair) reason = seed.name;
        }
      }
      return { ...app, reason, score };
    })
    .filter((a) => a.score)
    .sort((a, b) => b.score - a.score);
}

export async function shelf(name, request, signal, now = Date.now()) {
  const since = new Date(now - 30 * 86400000).toISOString().slice(0, 10);
  async function get(path) {
    const response = await request("https://api.github.com/" + path, {
      signal,
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok)
      throw Error(
        [403, 429].includes(response.status)
          ? "GitHub’s request limit was reached. Try again later."
          : "Couldn’t load this list from GitHub.",
      );
    return response.json();
  }
  if (name === "Trending") {
    const params = new URLSearchParams({
      q: "topic:windows is:public archived:false fork:false created:>=" + since,
      sort: "stars",
      per_page: "12",
      page: "1",
    });
    const data = await get("search/repositories?" + params);
    return {
      rows: data.items.map(publicApp).filter(Boolean),
      partial: data.incomplete_results,
    };
  }
  const rows = [],
    todo = [...catalogue];
  let failed = 0;
  async function worker() {
    while (todo.length) {
      signal.throwIfAborted();
      const app = todo.shift();
      try {
        const data = await get("repos/" + app.slug + "/releases/latest");
        const date = Date.parse(data.published_at);
        if (
          data.draft ||
          data.prerelease ||
          !Number.isFinite(date) ||
          date > now ||
          typeof data.tag_name !== "string"
        )
          continue;
        rows.push({ ...app, date, version: data.tag_name.slice(0, 60) });
      } catch (e) {
        signal.throwIfAborted();
        if (++failed === catalogue.length) throw e;
        if (e.message.includes("limit")) {
          todo.length = 0;
          if (!rows.length) throw e;
        }
      }
    }
  }
  await Promise.all([worker(), worker()]);
  return { rows: rows.sort((a, b) => b.date - a.date), partial: failed > 0 };
}
