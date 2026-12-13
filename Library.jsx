import ProjectUpdates from "./ProjectUpdates.jsx";
import { quickKey } from "./projects.js";
import LaunchGroups from "./LaunchGroups.jsx";
import React, { useState } from "react";
import {
  FolderOpen,
  Pin,
  Search,
  X,
  ArrowUpRight,
  FolderPlus,
} from "lucide-react";

export default function Library({
  quickStart,
  sessions,
  started,
  projects,
  save,
  open,
  busy,
}) {
  const [query, search] = useState("");
  const [removed, undo] = useState(null);
  const rows = projects
    .filter((p) =>
      [p.name, p.path, ...p.tags]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase().trim()),
    )
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  return (
    <div className="library">
      <h1>Your projects</h1>

      <div className="find">
        <Search />
        <input
          type="search"
          aria-label="Search projects"
          placeholder="Search by name, path or framework"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <small>{query && rows.length + " of " + projects.length}</small>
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
        {rows.map((p) => {
          const active = sessions.some(
            (s) =>
              s.path.toLowerCase() === p.path.toLowerCase() &&
              s.status === "Running",
          );
          const quick = !p.issues && !!localStorage.getItem(quickKey(p.path));
          return (
            <div className="panel project" key={p.path}>
              <div className="tools">
                <FolderOpen />
                <button
                  aria-label={(p.pinned ? "Unpin " : "Pin ") + p.name}
                  aria-pressed={!!p.pinned}
                  onClick={() =>
                    save(
                      projects.map((x) =>
                        x === p ? { ...x, pinned: !x.pinned } : x,
                      ),
                    )
                  }
                >
                  <Pin fill={p.pinned ? "currentColor" : "none"} />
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
              <h2 className="clip">{p.name}</h2>
              <details className="projectInfo">
                <summary>{p.kind || "Project details"}</summary>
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
                  <strong className={p.issues === 0 ? "pass" : ""}>
                    {active
                      ? "Running"
                      : !p.scanned
                        ? "Awaiting scan"
                        : p.issues
                          ? p.issues +
                            " setup " +
                            (p.issues === 1 ? "step" : "steps")
                          : "All checks passed"}
                  </strong>
                </div>
                <button
                  disabled={busy}
                  onClick={() => open(p.path, true, false, null, true)}
                >
                  {p.issues ? "Set up" : "Open"} <ArrowUpRight />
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
              {(quick || active) && (
                <button
                  disabled={busy}
                  className="primary cardLaunch"
                  onClick={() =>
                    active ? started(p.path) : quickStart(p.path)
                  }
                >
                  {active ? "View running app" : "Start now"}
                </button>
              )}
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
