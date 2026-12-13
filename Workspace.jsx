import {
  commandPreview,
  isDesktop,
  quickKey,
  fingerprint,
} from "./projects.js";
import Troubleshooting from "./Troubleshooting.jsx";
import React, { useState, useRef, useEffect } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  Terminal,
  Square,
  RotateCw,
  Globe,
  FolderOpen,
  Play,
  X,
  Pin,
} from "lucide-react";
import { cleanLine, localServer, projectLabel } from "./diagnostics.js";

export function useRuns(showing) {
  const [items, set] = useState([]),
    [id, select] = useState(null),
    [error, fail] = useState("");
  useEffect(() => {
    if (!isTauri()) return;
    let done = false,
      timer;
    async function poll() {
      try {
        const next = await invoke("processes", {
          selected: showing ? id : null,
        });
        if (!done) {
          set(next);
          fail("");
          if (next.length && !next.some((x) => x.id === id))
            select(
              (next.find((x) => x.path.toLowerCase() === id) || next[0]).id,
            );
        }
      } catch (e) {
        if (!done) fail(String(e));
      }
      if (!done) timer = setTimeout(poll, showing ? 750 : 3000);
    }
    poll();
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [showing, id]);
  return { items, id, select, error };
}
export function Launch({ report, started, restart, autoClose }) {
  const dialog = useRef(null);
  const scripts = report.scripts || [report.launch].filter(Boolean);
  const [remember, trust] = useState(false);
  const key = "launch:" + report.path.toLowerCase();
  const [name, choose] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const script = scripts.find((s) => s.name === name) || scripts[0];
  useEffect(() => {
    if (autoClose) dialog.current?.showModal();
  }, []);
  if (!script || report.steps.length) return null;
  async function run() {
    wait(true);
    fail("");
    try {
      if (restart && restart.status === "Running")
        await invoke("control", {
          id: restart.id,
          pid: restart.pid,
          action: "stop",
        });
      await invoke("start_project", {
        path: report.path,
        script: script.name,
        preview: script.body,
      });
      localStorage.setItem(key, script.name);
      if (!restart) {
        if (remember)
          localStorage.setItem(
            quickKey(report.path),
            await fingerprint(report.path, script),
          );
        else localStorage.removeItem(quickKey(report.path));
      }
      dialog.current.close();
      started(report.path);
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {!autoClose && (
        <button
          className={restart ? "" : "primary run"}
          onClick={() => {
            choose(
              scripts.find((s) => isDesktop(s.name))?.name ||
                localStorage.getItem(key),
            );
            trust(false);
            fail("");
            dialog.current.showModal();
          }}
        >
          {restart ? <RotateCw /> : <Play />}
          {restart
            ? "Restart"
            : scripts.some((s) => isDesktop(s.name))
              ? "Open desktop app"
              : "Review launch"}
        </button>
      )}
      <dialog
        onClose={autoClose}
        ref={dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        aria-label="Review launch"
      >
        <small>WORKSPACE / LAUNCH</small>
        <h2>{restart ? "Restart this project?" : "Start this project?"}</h2>
        <div className="location">{report.path}</div>
        {report.config && (
          <p>
            Repository suggestion: <strong>{report.config.launch}</strong>{" "}
            {report.config.description}
          </p>
        )}
        {isDesktop(script.name) && (
          <p>
            Hatch will build and open a Windows app. The first build can take
            several minutes. A local web address may appear while it starts.
            Leave Hatch open.
          </p>
        )}
        <div className="scripts">
          {scripts.map((s) => (
            <button
              key={s.name}
              disabled={busy}
              aria-pressed={s.name === script.name}
              onClick={() => choose(s.name)}
            >
              {isDesktop(s.name)
                ? "Desktop app"
                : scripts.some((t) => isDesktop(t.name)) &&
                    ["dev", "preview"].includes(s.name)
                  ? "Web preview (" + s.name + ")"
                  : s.name}
            </button>
          ))}
        </div>
        <pre>{commandPreview(script)}</pre>
        {!restart && (
          <label className="rememberLaunch">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => trust(e.target.checked)}
            />
            Allow one-click starts from Library for this command. Project files
            can change even if the command stays the same.
          </label>
        )}
        <p>
          {restart ? "This stops the previous process first. " : ""}Only run
          trusted projects. This command runs with your permissions and may
          download dependencies. Output stays in Hatch and child processes stop
          when you quit.
        </p>
        {error && <p role="alert">{error}</p>}
        <div className="choices">
          <button disabled={busy} onClick={() => dialog.current.close()}>
            Cancel
          </button>
          <button disabled={busy} className="primary" onClick={run}>
            {busy
              ? "Checking…"
              : restart
                ? "Confirm restart"
                : "Start in Hatch"}
          </button>
        </div>
      </dialog>
    </>
  );
}
export function Running({ runs, open, started }) {
  const { items, id, select } = runs;
  const [error, fail] = useState(""),
    [follow, scroll] = useState(true);
  const box = useRef(null);
  const item = items.find((x) => x.id === id) || items[0];
  const lines = (item?.lines || []).map(cleanLine);
  const server = localServer(lines),
    active = item?.status === "Running";
  useEffect(() => {
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [item, follow]);
  async function action(name) {
    fail("");
    try {
      if (name === "group") await invoke("stop_group", { group: item.group });
      else if (name === "open") await invoke("open_local", server);
      else await invoke("control", { id: item.id, action: name });
    } catch (e) {
      fail(String(e));
    }
  }
  return (
    <div className="workspace">
      <h1>Processes</h1>
      {(error || runs.error) && (
        <article role="alert">{error || runs.error}</article>
      )}
      {!item ? (
        <div className="empty panel">
          <Terminal />
          <h2>No sessions yet</h2>
          <p>
            Open a trusted project, resolve its checks and select Review launch.
            Its output will appear here.
          </p>
          <button className="primary" onClick={() => open()}>
            <FolderOpen />
            Open project
          </button>
        </div>
      ) : (
        <>
          {item.group &&
            items.some(
              (x) => x.group === item.group && x.status === "Running",
            ) && (
              <button onClick={() => action("group")}>
                Stop group (
                {
                  items.filter(
                    (x) => x.group === item.group && x.status === "Running",
                  ).length
                }
                )
              </button>
            )}
          {items.length > 1 && (
            <div className="tabs">
              {items.map((x) => (
                <button
                  key={x.id}
                  title={x.path}
                  aria-pressed={x.id === item.id}
                  onClick={() => {
                    select(x.id);
                    fail("");
                  }}
                >
                  <span className={x.status === "Running" ? "live" : ""} />
                  {projectLabel(x.path)}
                </button>
              ))}
            </div>
          )}
          <div className="panel runner">
            <div className="runnerHead">
              <div>
                <h2>{projectLabel(item.path)}</h2>
                <small>{item.status}</small>
              </div>
              <div className="actions">
                <Launch
                  key={item.id}
                  report={{
                    path: item.path,
                    steps: [],
                    scripts: [{ name: item.script, body: item.preview }],
                  }}
                  started={started}
                  restart={item}
                />
                <button onClick={() => action(active ? "stop" : "clear")}>
                  {active ? <Square /> : <X />}
                  {active ? "Stop" : "Clear"}
                </button>
              </div>
            </div>
            {active && isDesktop(item.script) && (
              <p className="desktopNotice">
                Look for the app in a separate window.
              </p>
            )}
            {active && server && !isDesktop(item.script) && (
              <button
                title={"Local port " + server.port}
                className="primary browser"
                onClick={() => action("open")}
              >
                <Globe />
                Open in browser
              </button>
            )}
            <Troubleshooting
              key={item.id + ":" + item.pid}
              stage="Process"
              lines={lines}
              failed={
                item.status.startsWith("Exited ") && item.status !== "Exited 0"
              }
            />
            <details className="runDetails" key={item.pid}>
              <summary>Performance and logs</summary>
              <small>{item.path}</small>{" "}
              <div className="stats">
                {[
                  ["STATE", item.status],
                  [
                    "TIME",
                    Math.floor(item.elapsed / 60) +
                      "m " +
                      (item.elapsed % 60) +
                      "s",
                  ],
                  ["CPU", item.cpu.toFixed(1) + "%"],
                  ["PEAK RAM", Math.round(item.peak / 1048576) + " MB"],
                ].map(([k, v]) => (
                  <div key={k}>
                    <small>{k}</small>
                    <strong>{v}</strong>
                  </div>
                ))}
              </div>
              <div className="console">
                <div className="tools">
                  <Terminal />
                  <small>
                    {item.script} · PID {item.pid}
                  </small>
                  <button aria-pressed={follow} onClick={() => scroll(!follow)}>
                    <Pin />
                    {follow ? "Following" : "Follow"}
                  </button>
                </div>
                <pre ref={box} aria-label="Process output">
                  {lines.join("\n") || "Waiting for output…"}
                </pre>
              </div>
              <p>
                Last 300 lines. Stop ends the project and its child processes.
              </p>
            </details>
          </div>
        </>
      )}
    </div>
  );
}
