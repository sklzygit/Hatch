import { catalogue, matchesApp, savedLinks } from "./discover.js";
import { sourceFor } from "./appUpdates.js";
import { createPortal } from "react-dom";
import React, { useState, useRef, useEffect } from "react";
import { Search, AppWindow, FolderOpen, ArrowRight } from "lucide-react";
import { readGroups, groupNames, itemKey } from "./collections.js";
import { libraryRows } from "./projects.js";
import "./organise.css";
export default function QuickFind({
  apps,
  projects,
  sessions,
  actions,
  disabled,
  choose,
  review,
  dark,
}) {
  const ref = useRef(null),
    input = useRef(null);
  const [query, search] = useState(""),
    [index, select] = useState(0),
    [groups, load] = useState(null);
  function start() {
    if (disabled || document.querySelector("dialog[open]")) return;
    search("");
    select(0);
    load(readGroups());
    ref.current.showModal();
    input.current.focus();
  }
  useEffect(() => {
    function key(e) {
      if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        start();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const rows = groups
    ? libraryRows(
        [...projects, ...apps].map((p) => ({
          ...p,
          description: [p.description, ...groupNames(p, groups)].join(" "),
        })),
        sessions,
        query,
        "recent",
      ).map(({ p, session }) => ({
        id: itemKey(p),
        name: p.name,
        detail: p.path,
        label: p.app
          ? p.ready
            ? "Open"
            : "Locate"
          : session
            ? "View run"
            : "Details",
        Icon: p.app ? AppWindow : FolderOpen,
        run: () => choose(p, session),
      }))
    : [];
  const commands = Object.entries(actions)
    .filter(([name]) => name.toLowerCase().includes(query.trim().toLowerCase()))
    .map(([name, run]) => ({
      name,
      id: name,
      run,
      Icon: ArrowRight,
      label: "Action",
    }));
  const linked = groups ? savedLinks(apps, sourceFor) : null;
  const suggestions =
    linked && query.trim().length >= 2
      ? catalogue
          .filter(
            (a) => matchesApp(a, query) && !linked.has(a.slug.toLowerCase()),
          )
          .map((app) => ({
            id: app.slug,
            name: app.name,
            detail: app.slug,
            Icon: ArrowRight,
            label: "View downloads",
            run: () => review(app.slug),
          }))
      : [];
  const results = [...rows, ...commands, ...suggestions];
  const active = Math.min(index, results.length - 1);
  useEffect(() => {
    ref.current
      .querySelector(".highlight")
      ?.scrollIntoView({ block: "nearest" });
  }, [active, query]);
  function execute(row) {
    if (!row || disabled) return;
    ref.current.close();
    row.run();
  }
  return (
    <>
      <button
        className="quickTrigger"
        title="Quick find (Ctrl+K)"
        disabled={disabled}
        onClick={start}
      >
        <Search />
        Quick find <b>Ctrl K</b>
      </button>
      {createPortal(
        <dialog
          aria-label="Quick find"
          className={"quickFind " + (dark ? "night" : "")}
          ref={ref}
          onClose={() => load(null)}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 12,
            }}
          >
            <strong>Quick find</strong>
            <button onClick={() => ref.current.close()}>Close</button>
          </div>
          <input
            placeholder="Search apps, projects, collections or actions"
            aria-label="Quick search"
            ref={input}
            value={query}
            onChange={(e) => {
              select(0);
              search(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter") execute(results[active]);
              if (results.length && ["ArrowDown", "ArrowUp"].includes(e.key)) {
                e.preventDefault();
                select(
                  (active + (e.key === "ArrowDown" ? 1 : -1) + results.length) %
                    results.length,
                );
              }
            }}
          />
          <div className="pickList">
            {results.map(({ id, name, Icon, detail, label }, i) => (
              <button
                key={id}
                className={active === i ? "highlight" : ""}
                onClick={() => execute(results[i])}
              >
                <Icon />
                <span>
                  {name}
                  {detail && <small>{detail}</small>}
                </span>
                <small>{label}</small>
              </button>
            ))}
            {!results.length && <p>No matches. Try a shorter name.</p>}
          </div>
          <small>↑ ↓ Choose · Enter Open · Esc Close</small>
        </dialog>,
        document.body,
      )}
    </>
  );
}
