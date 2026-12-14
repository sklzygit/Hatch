import { rankResults } from "./githubSearch.js";
import { useEffect, useRef, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { findPublic, inspectRelease, keyFor } from "./githubSearch.js";

// Keep public results in memory only. Never retain account data or write search history to disk.
const releases = new Map(),
  searches = new Map();
import { publicRequests } from "./publicRequests.js";
export function useDiscovery(login) {
  const request = publicRequests(login);
  const [state, set] = useState(null);
  const current = useRef(),
    cache = useRef(releases);
  useEffect(() => () => current.current?.abort(), []);
  function reset() {
    current.current?.abort();
    set(null);
  }
  async function run(term, sort = "best", page = 1, filters = state?.filters) {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    const { signal } = controller;
    const previous = page > 1 ? state.rows : [];
    const update = (patch) => {
      if (!signal.aborted) set((s) => ({ ...s, ...patch }));
    };
    set({ term, sort, page, filters, rows: previous, loading: true });
    try {
      const key = JSON.stringify([
        login,
        term.toLowerCase(),
        page,
        sort,
        filters?.stars,
        filters?.days,
      ]);
      const hit = searches.get(key);
      const data =
        hit && Date.now() - hit.time < 120000
          ? hit.data
          : await findPublic(term, page, sort, signal, request, filters);
      if (!signal.aborted && hit?.data !== data) {
        if (searches.size >= 32) searches.delete(searches.keys().next().value);
        searches.set(key, { data, time: Date.now() });
      }
      if (signal.aborted) return;
      const known = new Set(previous.map((a) => keyFor(a.slug)));
      const rows = [
        ...previous,
        ...data.rows.filter((a) => !known.has(keyFor(a.slug))),
      ];
      update({ exact: data.exact, more: data.more, partial: data.partial });
      await check(rows, update, signal, previous.length);
      update({ loading: false });
    } catch (e) {
      update({
        loading: false,
        error:
          e instanceof TypeError || e.name === "TimeoutError"
            ? "Couldn’t reach GitHub. Check your connection and try again."
            : e.message,
      });
    }
  }
  async function check(rows, update, signal, offset = 0) {
    const fresh = rows.map((a) => {
      const hit = cache.current.get((login || "") + "|" + keyFor(a.slug));
      return hit && Date.now() - hit.at < 300000 ? { ...a, plan: hit.plan } : a;
    });
    const todo =
      offset === null
        ? fresh.filter((a) => !a.plan).slice(0, 4)
        : fresh.slice(offset, offset + 4).filter((a) => !a.plan);
    if (!todo.length) {
      update({ rows: fresh });
      return;
    }
    update({ checking: true, rows: fresh, notice: "" });
    const arch = isTauri() ? await invoke("host_arch").catch(() => null) : null;
    let notice = "";
    const plans = new Map();
    async function worker() {
      while (!signal.aborted && !notice && todo.length) {
        const { slug } = todo.shift();
        try {
          const plan = await inspectRelease(slug, arch, signal, request);
          if (signal.aborted) return;
          plans.set(slug, plan);
          cache.current.set((login || "") + "|" + keyFor(slug), {
            plan,
            at: Date.now(),
          });
          if (cache.current.size > 120)
            cache.current.delete(cache.current.keys().next().value);
        } catch (e) {
          notice = e.limited ? e.message : "Some releases couldn’t be checked.";
        }
      }
    }
    await Promise.all([worker(), worker()]);
    update({
      checking: false,
      notice,
      rows: fresh.map((a) =>
        plans.has(a.slug) ? { ...a, plan: plans.get(a.slug) } : a,
      ),
    });
  }
  function checkMore() {
    const signal = current.current.signal;
    check(
      state.rows,
      (patch) => {
        if (!signal.aborted) set((s) => ({ ...s, ...patch }));
      },
      signal,
      null,
    );
  }
  return {
    state: state
      ? { ...state, rows: rankResults(state.rows, state.term, state.sort) }
      : null,
    reset,
    run,
    checkMore,
  };
}
