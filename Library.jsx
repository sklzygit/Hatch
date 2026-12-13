import ProjectUpdates from "./ProjectUpdates.jsx";
import { quickKey, libraryRows } from "./projects.js";
import LaunchGroups from "./LaunchGroups.jsx";
import React, { useState } from "react";
import {
  FolderOpen,
  Star,
  Search,
  X,
  ArrowUpRight,
  FolderPlus,
} from "lucide-react";

export default function Library({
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
  const [sort, sortBy] = useState(() => localStorage.librarySort || "pinned");
  const rows = libraryRows(projects, sessions, query, sort);
  return (
    <div className="library">
      <h1>Your projects</h1>

      <div className="libraryControls">
        <div className="find">
          <Search />
          <input
            type="search"
            aria-label="Search projects"
            placeholder="Search projects, tools or status"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <small>{query && rows.length + " of " + projects.length}</small>
        </div>
        <select
          aria-label="Sort projects"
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
            {projects.length
              ? "No matching projects"
              : "Open your first project"}
          </h2>
          <p>
            {projects.length
              ? "Try another name or framework."
              : "Scanned projects appear here with their last results."}
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={() => (projects.length ? search("") : open())}
          >
            {projects.length ? "Clear search" : "Choose folder"}
          </button>
        </div>
      )}
      <div className="cards">
        {rows.map(({ p, session, status }) => {
          const quick =
            !p.firstRun &&
            !p.incomplete &&
            !p.issues &&
            !!localStorage.getItem(quickKey(p.path));
          return (
            <div className="panel project" key={p.path}>
              <div className="tools">
                {p.icon?.startsWith?.("data:image/png;base64,") ? (
                  <img className="appIcon" src={p.icon} alt="" />
                ) : (
                  <FolderOpen />
                )}
                <button
                  aria-label={
                    (p.pinned
                      ? "Remove from favourites: "
                      : "Add to favourites: ") + p.name
                  }
                  title={
                    p.pinned ? "Remove from favourites" : "Add to favourites"
                  }
                  aria-pressed={!!p.pinned}
                  onClick={() =>
                    save(
                      projects.map((x) =>
                        x === p ? { ...x, pinned: !x.pinned } : x,
                      ),
                    )
                  }
                >
                  <Star fill={p.pinned ? "currentColor" : "none"} />
                </button>
                <button
                  aria-label={"Remove " + p.name + " from library"}
                  title="Forget this project without changing files"
                  onClick={() => {
                    save(projects.filter((x) => x !== p));
                    undo(p);
                  }}
                >
                  <X />
                </button>
              </div>
              <h2 className="clip">
                <button
                  disabled={busy}
                  className="projectName clip"
                  title={"Open project details • " + p.path}
                  onClick={() => open(p.path, true)}
                >
                  {p.name}
                </button>
              </h2>
              {p.description && (
                <p className="projectDescription" title={p.description}>
                  {p.description}
                </p>
              )}
              <details className="projectInfo">
                <summary>
                  {p.kind || "Project details"}
                  {p.version && " · " + p.version}
                </summary>
                <small className="clip" title={p.path}>
                  {p.path}
                </small>
                <div className="tags">
                  {p.tags.map((t) => (
                    <code key={t}>{t}</code>
                  ))}
                </div>
              </details>{" "}
              <div className="result">
                <div>
                  <strong
                    className={
                      session
                        ? "pass liveStatus"
                        : !p.firstRun && !p.incomplete && p.issues === 0
                          ? "pass"
                          : ""
                    }
                  >
                    {status}
                  </strong>
                </div>
                <button
                  disabled={busy}
                  title={
                    session
                      ? "View in Processes"
                      : quick
                        ? "Start with your saved approval"
                        : !p.firstRun &&
                            p.runnable &&
                            !p.incomplete &&
                            !p.issues
                          ? "Review the command before starting"
                          : undefined
                  }
                  onClick={() =>
                    session
                      ? viewSession(session)
                      : quick
                        ? quickStart(p.path)
                        : !p.firstRun &&
                            p.runnable &&
                            !p.incomplete &&
                            !p.issues
                          ? review(p.path)
                          : open(p.path, true, false, null, true)
                  }
                >
                  {session
                    ? "View process"
                    : p.firstRun
                      ? "Continue setup"
                      : p.issues
                        ? "Set up"
                        : p.incomplete
                          ? "Review"
                          : quick
                            ? "Run"
                            : p.runnable
                              ? "Review launch"
                              : "Open"}{" "}
                  <ArrowUpRight />
                </button>
              </div>
              <ProjectUpdates
                project={p}
                projects={projects}
                sessions={sessions}
                save={save}
                disabled={busy}
                open={open}
              />
            </div>
          );
        })}
      </div>
      {projects.length > 1 && (
        <details className="moreGroups">
          <summary>Launch groups</summary>
          <LaunchGroups projects={projects} started={started} />
        </details>
      )}
    </div>
  );
}
