import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { RefreshCw } from "lucide-react";
import ProjectUpdates from "./ProjectUpdates.jsx";
import AppUpdates from "./AppUpdates.jsx";
import { sourceFor, updateSummary } from "./appUpdates.js";

export default function Updates({ projects, sessions, save, open, disabled }) {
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
  }, []);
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
    const cache = new Map(),
      results = [];
    try {
      for (const [i, key] of keys.entries()) {
        if (cancelled.current) break;
        report("Checking " + (i + 1) + " of " + keys.length + "…");
        results.push(
          await controls.current
            .get(key)
            ?.check(cache, () => cancelled.current),
        );
      }
      report(cancelled.current ? "Checks stopped." : updateSummary(results));
    } catch {
      report("Checks stopped unexpectedly. Try again.");
    } finally {
      run(false);
      stop(false);
    }
  }
  return (
    <div className="library doctor">
      <h1>Updates</h1>
      <p>
        Check GitHub for project changes and new app releases. You choose what
        to update.
      </p>
      <div className="doctorTools">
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
          <button
            className="primary"
            onClick={checkAll}
            disabled={disabled || !keys.length || apps === null}
          >
            <RefreshCw />
            Check all
          </button>
        )}
        <span role="status">{progress}</span>
      </div>
      <div className="panel">
        <h2>Projects</h2>
        {!projects.length && <p>Imported projects will appear here.</p>}
        {projects.map((project) => (
          <div className="updateRow" key={project.path}>
            <div>
              <strong>{project.name}</strong>
              <small>{project.path}</small>
            </div>
            <ProjectUpdates
              ref={register("project:" + project.path)}
              invalidate={invalidate}
              project={project}
              projects={projects}
              sessions={sessions}
              save={save}
              open={open}
              disabled={disabled || running}
            />
          </div>
        ))}
      </div>
      <div className="panel">
        <h2>Apps</h2>
        {apps === null ? (
          <p>Reading saved apps…</p>
        ) : apps === false ? (
          <p role="alert">
            Couldn’t read saved apps. Reopen Updates to try again.
          </p>
        ) : !apps.length ? (
          <p>Save an app in Apps to track its releases.</p>
        ) : (
          apps.map(({ path, ready }) => {
            const link = sourceFor(path),
              name = path.split(/[\\/]/).pop();
            return (
              <div className="updateRow" key={path}>
                <div>
                  <strong title={path}>{name}</strong>
                  <small>
                    {link ? link.slug + " / " + link.version : path}
                  </small>
                </div>
                {ready ? (
                  <AppUpdates
                    ref={register("app:" + path)}
                    path={path}
                    name={name}
                    disabled={disabled || running}
                    onLinked={() => {
                      list([...apps]);
                      report("");
                    }}
                  />
                ) : (
                  <small>Locate this app in Hatch Doctor</small>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
