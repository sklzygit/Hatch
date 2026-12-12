import React, { useState } from "react";
import {
  FolderOpen,
  Pin,
  Search,
  X,
  ArrowUpRight,
  FolderPlus,
} from "lucide-react";

export default function Library({ projects, save, open, busy }) {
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
      <small>WORKSPACE</small>
      <h1>Project library</h1>
      <div className="find">
        <Search />
        <input
          type="search"
          aria-label="Search projects"
          placeholder="Search by name, path or framework"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <small>
          {rows.length} of {projects.length}
        </small>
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
        {rows.map((p) => (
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
            <small className="clip" title={p.path}>
              {p.path}
            </small>
            <div className="tags">
              {p.tags.map((t) => (
                <code key={t}>{t}</code>
              ))}
            </div>
            <div className="result">
              <div>
                <strong className={p.issues === 0 ? "pass" : ""}>
                  {!p.scanned
                    ? "Awaiting scan"
                    : p.issues
                      ? p.issues +
                        " setup " +
                        (p.issues === 1 ? "step" : "steps")
                      : "All checks passed"}
                </strong>
                <small>
                  {p.scanned
                    ? "Last scan " + new Date(p.scanned).toLocaleDateString()
                    : "Imported from recent projects"}
                </small>
              </div>
              <button disabled={busy} onClick={() => open(p.path)}>
                Scan <ArrowUpRight />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
