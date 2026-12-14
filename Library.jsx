import Collections from "./Collections.jsx";
import { readGroups, itemKey } from "./collections.js";
import LibraryCard from "./LibraryCard.jsx";
import LibraryApp from "./LibraryApp.jsx";
import ProjectUpdates from "./ProjectUpdates.jsx";
import { quickKey, libraryRows } from "./projects.js";
import LaunchGroups from "./LaunchGroups.jsx";
import React, { useState } from "react";
import {
  FolderOpen,
  Star,
  Search,
  Plus,
  ChevronDown,
  LayoutGrid,
  List,
  ArrowUpRight,
  FolderPlus,
} from "lucide-react";

export default function Library({
  revealApp,
  reveal,
  importRepo,
  findApps,
  saved,
  manage,
  launch,
  quickStart,
  sessions,
  started,
  viewSession,
  review,
  projects,
  save,
  open,
  busy,
}) {
  const [query, search] = useState("");
  const [removed, undo] = useState(null);
  const [sort, sortBy] = useState(() => localStorage.librarySort || "recent");
  const [filter, choose] = useState("All");
  const [view, setView] = useState(() =>
    localStorage.libraryView === "list" ? "list" : "grid",
  );
  const [groups, update] = useState(() => readGroups()),
    [current, selectGroup] = useState(null);
  React.useEffect(() => {
    const next = readGroups();
    update(next);
    selectGroup((old) => next.find((g) => g.name === old?.name) || null);
  }, [saved.apps]);
  const tiles = React.useRef(null);
  React.useLayoutEffect(() => {
    if (!revealApp) return;
    if (current) {
      selectGroup(null);
      return;
    }
    if (query || filter !== "All") {
      search("");
      choose("All");
      return;
    }
    const card = Array.from(
      tiles.current.querySelectorAll("[data-app-path]"),
    ).find(
      (node) => node.dataset.appPath.toLowerCase() === revealApp.toLowerCase(),
    );
    if (card) {
      card.focus({ preventScroll: true });
      card.scrollIntoView({ block: "center" });
    }
    reveal(null);
  }, [revealApp, query, filter, reveal, current]);
  const all = [...projects, ...saved.rows];
  const filtered = all
    .filter((p) => !current || current.items.includes(itemKey(p)))
    .filter(
      (p) =>
        filter === "All" ||
        (filter === "Favourites"
          ? p.pinned
          : filter === "Apps"
            ? p.app
            : !p.app),
    );
  const rows = libraryRows(filtered, sessions, query, sort);
  return (
    <div className="library">
      <div className="libraryTitle">
        <h1>Library</h1>
        <details
          className="addLibrary"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget))
              e.currentTarget.open = false;
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.currentTarget.open = false;
              e.currentTarget.querySelector("summary").focus();
            }
          }}
        >
          <summary className="primary">
            <Plus />
            Add to library
            <ChevronDown />
          </summary>
          <div
            className="panel"
            onClick={(e) => (e.currentTarget.parentElement.open = false)}
          >
            <button disabled={busy} onClick={importRepo}>
              Import from GitHub
            </button>
            <button disabled={busy} onClick={() => open()}>
              Open project folder
            </button>
            <button disabled={busy} onClick={findApps}>
              Find installed apps
            </button>
          </div>
        </details>
      </div>

      <div className="libraryControls">
        <div className="find">
          <Search />
          <input
            type="search"
            aria-label="Search library"
            placeholder="Search apps and projects"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <small>{query && rows.length + " of " + filtered.length}</small>
        </div>
        <select
          aria-label="Sort library"
          value={sort}
          onChange={(e) => {
            sortBy(e.target.value);
            localStorage.librarySort = e.target.value;
          }}
        >
          <option value="pinned">Favourites first</option>
          <option value="recent">Most recent</option>
          <option value="name">Name (A–Z)</option>
          <option value="running">Running first</option>
        </select>
      </div>
      <div role="group" aria-label="Library filters" className="libraryFilters">
        {["All", "Favourites", "Projects", "Apps"].map((label) => (
          <button
            key={label}
            aria-pressed={filter === label}
            onClick={() => choose(label)}
          >
            {label === "Favourites" && <Star />}
            {label}
            {label === "All" &&
              " " +
                (current
                  ? all.filter((p) => current.items.includes(itemKey(p))).length
                  : all.length)}
          </button>
        ))}
        <Collections
          all={all}
          groups={groups}
          update={update}
          current={current}
          choose={(g) => {
            selectGroup(g);
            choose("All");
            search("");
          }}
        />
        <span style={{ flex: 1 }} />
        {["grid", "list"].map((v) => (
          <button
            key={v}
            aria-label={v + " view"}
            aria-pressed={v === view}
            onClick={() => {
              setView(v);
              localStorage.libraryView = v;
            }}
          >
            {v === "grid" ? <LayoutGrid /> : <List />}
          </button>
        ))}{" "}
      </div>
      {saved.error && <p role="alert">{saved.error}</p>}
      {removed && (
        <article role="status">
          Removed {removed.name} from this list.{" "}
          <button
            onClick={() => {
              save([...projects, removed]);
              undo(null);
            }}
          >
            Undo
          </button>
        </article>
      )}
      {!rows.length && (
        <div className="empty panel">
          <FolderPlus />
          <h2>
            {!query && filter === "Favourites"
              ? "No favourites yet"
              : "No matching items"}
          </h2>
          <p>
            {!query && filter === "Favourites"
              ? "Use the star on any app or project to keep it here."
              : "Try another search or select a different filter."}
          </p>
          <button
            className="primary"
            onClick={() => {
              selectGroup(null);
              choose("All");
              search("");
            }}
          >
            Show all
          </button>
        </div>
      )}
      <div ref={tiles} className={"libraryTiles " + view}>
        {rows.map(({ p, session, status }) => {
          if (p.app)
            return (
              <LibraryApp
                key={"app:" + p.path}
                app={p}
                saved={saved}
                status={status}
                manage={manage}
                launch={launch}
                busy={busy || saved.editing || !!saved.opening}
              />
            );
          const quick =
            !p.firstRun &&
            !p.incomplete &&
            !p.issues &&
            !!localStorage.getItem(quickKey(p.path));
          return (
            <LibraryCard
              key={p.path}
              p={p}
              busy={busy}
              status={status}
              toggle={() =>
                save(
                  projects.map((x) =>
                    x === p ? { ...x, pinned: !x.pinned } : x,
                  ),
                )
              }
              action={() =>
                session
                  ? viewSession(session)
                  : quick
                    ? quickStart(p.path)
                    : !p.firstRun && p.runnable && !p.incomplete && !p.issues
                      ? review(p.path)
                      : open(p.path, true, false, null, true)
              }
              label={
                session
                  ? "View"
                  : p.firstRun || p.issues
                    ? "Finish setup"
                    : p.incomplete
                      ? "Review"
                      : "Open"
              }
            >
              <button disabled={busy} onClick={() => open(p.path, true)}>
                <FolderOpen />
                Project details
                <ArrowUpRight />
              </button>
              <button
                disabled={busy}
                title="Keep files on disk"
                onClick={() => {
                  save(projects.filter((x) => x !== p));
                  undo(p);
                }}
              >
                Remove from library
              </button>
              <ProjectUpdates
                project={p}
                projects={projects}
                sessions={sessions}
                save={save}
                disabled={busy}
                open={open}
              />
            </LibraryCard>
          );
        })}
      </div>
      {projects.length > 1 && filter !== "Apps" && (
        <details className="moreGroups">
          <summary>Launch groups</summary>
          <LaunchGroups projects={projects} started={started} />
        </details>
      )}
    </div>
  );
}
