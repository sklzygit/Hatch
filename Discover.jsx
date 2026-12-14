import { shelf, suggestions } from "./shelves.js";
import { publicRequests } from "./publicRequests.js";
import DiscoveryFilters from "./DiscoveryFilters.jsx";
import {
  defaults,
  includesApp,
  activeFilters,
  taskTerm,
} from "./discoveryFilters.js";
import React, { useState, useRef } from "react";
import { Search, Link2, Bookmark, ArrowRight, Check } from "lucide-react";
import { catalogue, matchesApp, savedLinks, shareLink } from "./discover.js";
import { collections } from "./discover.js";
import { sourceFor } from "./appUpdates.js";
import "./discover.css";

import { useDiscovery } from "./useDiscovery.js";
import {
  readBookmarks,
  encodeBookmarks,
  keyFor,
  windowsLabel,
} from "./githubSearch.js";
import AppIcon from "./AppIcon.jsx";
import DiscoverDetails from "./DiscoverDetails.jsx";
const categories = ["All", ...new Set(catalogue.map((a) => a.category))];
function bookmarks() {
  try {
    return readBookmarks(localStorage.discoverSaved);
  } catch {
    return [];
  }
}
export default function Discover({
  apps,
  projects = [],
  review,
  reveal,
  busy,
  login,
  signIn,
  resume,
}) {
  const [query, search] = useState(""),
    [category, choose] = useState("All"),
    [saved, setSaved] = useState(bookmarks),
    [error, fail] = useState(""),
    [copied, mark] = useState(""),
    [manual, setManual] = useState(null);
  const [detail, inspect] = useState(null);
  const request = useRef(0);
  const linked = savedLinks(apps, sourceFor);
  const { state, reset, run, checkMore } = useDiscovery(login);
  const [filters, setFilters] = useState(defaults);
  React.useEffect(() => {
    const prior = resume?.current;
    if (!prior) return;
    resume.current = null;
    search(prior.term);
    if (login) {
      setFilters(prior.filters);
      run(prior.term, prior.sort, 1, prior.filters);
    }
  }, []);
  const checked = state?.rows.filter((a) => a.plan).length || 0;
  function apply(next) {
    setFilters(next);
    if (next.days !== filters.days || next.stars !== filters.stars)
      run(state.term, state.sort, 1, next);
  }
  function back() {
    reset();
    setFilters(defaults);
    choose("All");
    search("");
    setManual(null);
  }
  const remote =
    !state && (category === "Trending" || category === "New releases");
  const [feed, setFeed] = useState(null);
  const [attempt, retry] = useState(0);
  React.useEffect(() => {
    if (!remote) return;
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 25000);
    let active = true;
    setFeed(null);
    shelf(category, publicRequests(login), ctrl.signal)
      .then((data) => {
        if (active) setFeed({ ...data, category });
      })
      .catch((e) => {
        if (active)
          setFeed({
            category,
            rows: [],
            error: ctrl.signal.aborted
              ? "GitHub took too long to respond."
              : e.message,
          });
      })
      .finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      ctrl.abort();
    };
  }, [remote, category, login, attempt]);
  const current = remote && feed?.category === category ? feed : null;
  const selected = remote
    ? (current?.rows ?? [])
    : category === "For you"
      ? suggestions(linked, saved, projects)
      : category === "Saved"
        ? saved
        : catalogue;
  const local = selected.filter(
    (a) =>
      (remote ||
        category === "For you" ||
        category === "Saved" ||
        category === "All" ||
        a.category === category ||
        collections[category]?.includes(a.name)) &&
      matchesApp(a, query),
  );
  const rows = state
    ? state.rows.filter((a) => includesApp(a, filters, saved, linked))
    : local;
  function start(term, sort) {
    setManual(null);
    setFilters(defaults);
    run(term.trim(), sort, 1, defaults);
  }
  function toggle(app) {
    const next = saved.some((a) => keyFor(a.slug) === keyFor(app.slug))
      ? saved.filter((a) => keyFor(a.slug) !== keyFor(app.slug))
      : [...saved, app];
    try {
      localStorage.discoverSaved = encodeBookmarks(next);
      setSaved(next);
      fail("");
    } catch {
      fail("Couldn’t save this list on your PC.");
    }
  }
  async function share(app) {
    const id = ++request.current;
    setManual(null);
    mark("");
    const url = shareLink(app.slug, app);
    try {
      await navigator.clipboard.writeText(url);
      if (id === request.current) {
        mark(app.slug);
        setTimeout(() => {
          if (id === request.current) mark("");
        }, 2500);
      }
    } catch {
      if (id === request.current) setManual({ url, name: app.name });
    }
  }
  return (
    <div className="library discovery">
      <div className="libraryTitle">
        <h1>Discover</h1>
      </div>
      <p>Browse featured apps or search public projects on GitHub.</p>
      <form
        className="libraryControls"
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim() && !state?.loading)
            state ? run(state.term, state.sort, 1, filters) : start(query);
        }}
      >
        <div className="find">
          <Search />
          <input
            type="search"
            aria-label="Search Discover"
            value={query}
            maxLength={160}
            onChange={(e) => {
              reset();
              setManual(null);
              search(e.target.value);
            }}
            placeholder="App name, task or GitHub link"
          />
        </div>
        <button className="primary" disabled={!query.trim() || state?.loading}>
          Search GitHub
        </button>
      </form>
      {state ? (
        <DiscoveryFilters
          filters={filters}
          apply={apply}
          state={state}
          sort={(sort) => run(query, sort, 1, filters)}
          back={back}
        />
      ) : (
        <>
          <div className="shelves" role="group" aria-label="Browse apps">
            {["All", "For you", "Trending", "New releases", "Saved"].map(
              (c) => (
                <button
                  key={c}
                  aria-pressed={
                    category === c ||
                    (c === "All" &&
                      ![
                        "Trending",
                        "For you",
                        "New releases",
                        "Saved",
                      ].includes(category))
                  }
                  onClick={() => {
                    choose(c);
                    search("");
                    setManual(null);
                  }}
                >
                  {c === "Saved" ? (
                    <>
                      <Bookmark /> Wishlist
                      {saved.length ? " " + saved.length : ""}
                    </>
                  ) : c === "All" ? (
                    "Featured"
                  ) : (
                    c
                  )}
                </button>
              ),
            )}
          </div>
          {remote ? (
            <p role="status">
              {!current
                ? "Checking GitHub…"
                : current.error ||
                  (category === "Trending"
                    ? "Most starred public Windows projects created in the last 30 days."
                    : "Latest stable releases from featured apps, newest first.") +
                    (current.partial ? " Some results are unavailable." : "")}
              {current?.error && (
                <button onClick={() => retry(attempt + 1)}>Try again</button>
              )}
            </p>
          ) : category === "For you" ? (
            <p>Based on your library and wishlist on this PC.</p>
          ) : category === "Saved" ? (
            <p>Your wishlist is saved on this PC.</p>
          ) : (
            <div
              className="libraryFilters"
              role="group"
              aria-label="Discover filters"
            >
              {categories.map((c) => (
                <button
                  key={c}
                  aria-pressed={c === category}
                  onClick={() => choose(c)}
                >
                  {c}
                </button>
              ))}
              <select
                aria-label="Featured collections"
                value={collections[category] ? category : ""}
                onChange={(e) => {
                  choose(e.target.value || "All");
                  search("");
                }}
              >
                <option value="">Collections</option>
                {Object.keys(collections).map((title) => (
                  <option key={title}>{title}</option>
                ))}
              </select>
            </div>
          )}
        </>
      )}
      {state && (
        <div className="searchFeedback" role="status">
          {state.loading
            ? state.checking
              ? "Checking Windows downloads…"
              : "Searching GitHub…"
            : state.error ||
              (state.checking ? (
                "Checking Windows downloads…"
              ) : state.partial ? (
                "GitHub returned partial results."
              ) : (
                <>
                  <strong>
                    {rows.length} of {state.rows.length} shown
                  </strong>{" "}
                  {checked} checked for downloads
                  {taskTerm(state.term) !== state.term
                    ? " for " + taskTerm(state.term)
                    : ""}
                </>
              ))}
          {state.notice && <span className="limitMessage">{state.notice}</span>}
          {!state.error &&
            !state.loading &&
            state.rows.some((a) => !a.plan) && (
              <button disabled={state.checking} onClick={checkMore}>
                Check more downloads
              </button>
            )}
          {!login &&
            /paused requests/.test(state.notice || state.error || "") && (
              <button
                onClick={() =>
                  signIn({ term: state.term, sort: state.sort, filters })
                }
              >
                Sign in and retry
              </button>
            )}
          {state.error && (
            <button onClick={() => run(state.term, state.sort, state.page)}>
              Try again
            </button>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {manual && (
        <label>
          Copy this link for {manual.name}
          <input
            autoFocus
            readOnly
            onFocus={(e) => e.target.select()}
            value={manual.url}
          />
        </label>
      )}
      {state &&
        !state.loading &&
        !state.error &&
        !state.checking &&
        !rows.length && (
          <div className="panel empty">
            {activeFilters(filters).length > 0 ? (
              <>
                <h2>No matches with these filters</h2>
                <p>
                  {state.rows.some((a) => !a.plan) &&
                  (filters.processor || filters.format)
                    ? "Some downloads haven’t been checked yet."
                    : "Try removing a filter to see more projects."}
                </p>
                <button onClick={() => apply(defaults)}>
                  Show unfiltered results
                </button>
              </>
            ) : (
              <>
                <h2>No projects found</h2>
                <p>Try a shorter name or paste the project’s GitHub link.</p>
                <button onClick={back}>Browse featured apps</button>
              </>
            )}
          </div>
        )}
      {!state && (!remote || (current && !current.error)) && !rows.length && (
        <div className="panel empty">
          <h2>
            {query.trim()
              ? "Search beyond featured apps"
              : category === "Saved"
                ? "Your wishlist is empty"
                : category === "For you"
                  ? "Save a few featured apps to get suggestions"
                  : "No local matches"}
          </h2>
          <p>
            {query.trim()
              ? "Press Enter to look for public projects on GitHub."
              : "Use the bookmark on an app to keep it here."}
          </p>
          <button
            onClick={() => {
              search("");
              choose("All");
            }}
          >
            Show all apps
          </button>
        </div>
      )}
      {detail && (
        <DiscoverDetails
          login={login}
          app={detail}
          saved={saved.some((a) => keyFor(a.slug) === keyFor(detail.slug))}
          toggle={() => toggle(detail)}
          installed={linked.get(keyFor(detail.slug))?.ready}
          reveal={() => reveal(linked.get(keyFor(detail.slug)).path)}
          close={() => inspect(null)}
          review={review}
          busy={busy}
        />
      )}
      <div className="discoverGrid">
        {rows.map((app) => {
          const keep = saved.some((a) => keyFor(a.slug) === keyFor(app.slug)),
            existing = linked.get(app.slug.toLowerCase()),
            done = copied === app.slug;
          const bookmark = (keep ? "Unsave " : "Save ") + app.name;
          return (
            <section className="panel discoverCard" key={app.slug}>
              <div className="discoverHead">
                <AppIcon
                  app={app}
                  online={!!state || category === "Trending"}
                />
                {existing?.ready && (
                  <span className="installedMark">
                    <Check /> Installed
                  </span>
                )}
                <button
                  title={bookmark}
                  aria-label={bookmark}
                  aria-pressed={keep}
                  onClick={() => toggle(app)}
                >
                  <Bookmark fill={keep ? "currentColor" : "none"} />
                </button>
              </div>
              <h2>
                <button
                  className="detailLink"
                  aria-label={"About " + app.name}
                  onClick={() => inspect(app)}
                >
                  {app.name}
                </button>
              </h2>
              <small title={app.slug}>{app.slug}</small>
              <p>{app.description}</p>
              {app.reason && <small>Because you like {app.reason}</small>}
              {app.date && (
                <small>
                  {app.version} · {new Date(app.date).toLocaleDateString()}
                </small>
              )}
              {app.stars !== undefined && (
                <div className="repoSignals">
                  <span title={app.stars + " GitHub stars"}>
                    ☆ {app.stars.toLocaleString()}
                  </span>
                  {app.plan && (
                    <span
                      className={
                        app.plan.arch &&
                        app.plan.files.some((f) => f.cpu === app.plan.arch)
                          ? "pass"
                          : ""
                      }
                    >
                      {windowsLabel(app.plan)}
                    </span>
                  )}
                </div>
              )}
              <div className="discoverFoot">
                <button
                  disabled={busy}
                  onClick={() =>
                    existing ? reveal(existing.path) : review(app.slug)
                  }
                >
                  {existing
                    ? "Show in Library"
                    : app.stars !== undefined && !app.plan?.files.length
                      ? "Review project"
                      : "View downloads"}
                  <ArrowRight />
                </button>
                <button
                  aria-label={"Copy link for " + app.name}
                  title="Copy Hatch link"
                  onClick={() => share(app)}
                >
                  {done ? <Check /> : <Link2 />}
                  <span role="status">{done ? "Copied" : ""}</span>
                </button>
              </div>
            </section>
          );
        })}
      </div>
      {state && !state.loading && !state.error && (
        <div className="searchTools moreSearch">
          {state.more && (
            <button
              disabled={state.checking}
              onClick={() => run(state.term, state.sort, state.page + 1)}
            >
              More results
            </button>
          )}
        </div>
      )}
    </div>
  );
}
