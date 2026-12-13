import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { RefreshCw, AppWindow, FolderOpen, CircleCheck } from "lucide-react";
import ProjectUpdates from "./ProjectUpdates.jsx";
import AppUpdates from "./AppUpdates.jsx";
import { sourceFor, updateGroup, compareVersions } from "./appUpdates.js";

export default function Updates({
  locate,
  library,
  projects,
  sessions,
  save,
  open,
  disabled,
}) {
  const [attempt, reload] = useState(0);
  const [states, setStates] = useState({});
  const onStatus = React.useCallback(
    (key, state) =>
      setStates((prev) =>
        prev[key] === state ? prev : { ...prev, [key]: state },
      ),
    [],
  );
  const [apps, list] = useState(null),
    [progress, report] = useState("");
  const [running, run] = useState(false),
    [stopping, stop] = useState(false);
  const controls = useRef(new Map()),
    cancelled = useRef(false);
  useEffect(() => {
    let active = true;
    invoke("check_shortcuts")
      .then((rows) => {
        if (active) list(Array.isArray(rows) ? rows : false);
      })
      .catch(() => {
        if (active) list(false);
      });
    return () => {
      active = false;
      cancelled.current = true;
    };
  }, [attempt]);
  const register = (key) => (api) => {
    if (api) controls.current.set(key, api);
    else controls.current.delete(key);
  };
  const invalidate = (root, path) => {
    report("");
    for (const [key, control] of controls.current)
      if (key !== "project:" + path) control.invalidate?.(root);
  };
  const linked = (apps || []).filter((a) => a.ready && sourceFor(a.path));
  const keys = [
    ...projects.map((p) => "project:" + p.path),
    ...linked.map((a) => "app:" + a.path),
  ];
  async function checkAll() {
    cancelled.current = false;
    run(true);
    stop(false);
    const cache = new Map();
    try {
      for (const [i, key] of keys.entries()) {
        if (cancelled.current) break;
        report("Checking " + (i + 1) + " of " + keys.length + "…");
        await controls.current.get(key)?.check(cache, () => cancelled.current);
      }
      report(cancelled.current ? "Checks stopped." : "Checks finished.");
    } catch {
      report("Checks stopped unexpectedly. Try again.");
    } finally {
      run(false);
      stop(false);
    }
  }

  const rows = [
    ...projects.map((p) => ({ ...p, key: "project:" + p.path, project: p })),
    ...(apps || []).map((a) => ({
      ...a,
      key: "app:" + a.path,
      name: a.path
        .split(/[\\/]/)
        .pop()
        .replace(/\.exe$/i, ""),
      link: sourceFor(a.path),
    })),
  ];
  const groups = [
    "Updates available",
    "Needs attention",
    "Not checked yet",
    "Up to date",
    "Set up checks",
  ];
  const sections = new Map(groups.map((g) => [g, []]));
  for (const row of rows) {
    const { link, key, project, ready } = row;
    const state = project
      ? states[key] || "unchecked"
      : !ready
        ? "missing"
        : !link
          ? "unlinked"
          : states[key] ||
            (link.failure
              ? "failed"
              : link.latest
                ? compareVersions(link.version, link.latest)
                : "unchecked");
    sections.get(updateGroup(state)).push({ ...row, state });
  }
  const captions = {
    missing: "App moved or missing",
    failed: "Couldn’t check for updates",
    paused: "Update paused",
    setup: "Check setup after updating",
    ahead: "Your copy has local changes",
    diverged: "Both copies have changed",
    unlinked: "Connect this app to GitHub",
    "Compare manually": "Compare versions",
    "Installed version is newer": "Your version is newer",
  };
  return (
    <div className="updateCentre">
      <div className="libraryTitle">
        <h1>Updates</h1>
        {running ? (
          <button
            disabled={stopping}
            onClick={() => {
              cancelled.current = true;
              stop(true);
            }}
          >
            {stopping ? "Stopping…" : "Stop checks"}
          </button>
        ) : (
          keys.length > 0 && (
            <button
              className="primary"
              onClick={checkAll}
              disabled={disabled || apps === null}
            >
              <RefreshCw />
              Check all
            </button>
          )
        )}
      </div>
      {keys.length > 0 && (
        <p role="status">
          {progress ||
            "Check GitHub for new versions. You choose what to install."}
        </p>
      )}
      {apps === null && <p role="status">Reading saved apps…</p>}
      {apps === false && (
        <article role="alert">
          Couldn’t load saved apps.
          <button
            disabled={running}
            onClick={() => {
              list(null);
              reload((n) => n + 1);
            }}
          >
            Try again
          </button>
        </article>
      )}
      {Array.isArray(apps) && !rows.length && (
        <div className="panel empty">
          <RefreshCw />
          <h2>No apps or projects yet</h2>
          <p>Add something to your Library to check for updates here.</p>
          <button className="primary" onClick={library}>
            Go to Library
          </button>
        </div>
      )}
      {groups.flatMap((group) => {
        const entries = sections.get(group);
        if (!entries.length) return [];
        return [
          <h2 key={group}>
            {group === "Up to date" && <CircleCheck className="pass" />}
            {group} <small>{entries.length}</small>
          </h2>,
          ...entries.map(({ key, name, path, state, project, link, ready }) => {
            const Icon = project ? FolderOpen : AppWindow;
            const description =
              captions[state] ||
              (!project && link
                ? link.version +
                  (state === "Update available" ? " → " + link.latest : "") +
                  (link.checked && Number.isFinite(link.checked)
                    ? " · Checked " +
                      new Date(link.checked).toLocaleDateString()
                    : "")
                : null);
            return (
              <div key={key} className="updateRow" data-state={state}>
                <Icon />
                <div className="updateName" title={path}>
                  <strong>{name}</strong>
                  <small>
                    {project ? "Project" : "App"}
                    {description && " · " + description}
                  </small>
                </div>
                {project ? (
                  <ProjectUpdates
                    ref={register(key)}
                    onStatus={onStatus}
                    invalidate={invalidate}
                    project={project}
                    projects={projects}
                    sessions={sessions}
                    save={save}
                    open={open}
                    disabled={disabled || running}
                  />
                ) : ready ? (
                  <AppUpdates
                    ref={register(key)}
                    onStatus={onStatus}
                    path={path}
                    name={name}
                    disabled={disabled || running}
                    onLinked={() => {
                      list([...apps]);
                      report("");
                    }}
                  />
                ) : (
                  <button
                    disabled={disabled || running}
                    onClick={() => locate({ path })}
                  >
                    Locate app
                  </button>
                )}
              </div>
            );
          }),
        ];
      })}
    </div>
  );
}
