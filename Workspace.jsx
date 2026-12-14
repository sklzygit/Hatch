import {
  commandPreview,
  preferredLaunch,
  launchGuide,
  isDesktop,
  quickKey,
  fingerprint,
} from "./projects.js";
import Troubleshooting from "./Troubleshooting.jsx";
import React, { useState, useRef, useEffect } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  Activity,
  ChevronDown,
  AppWindow,
  Terminal,
  Square,
  RotateCw,
  Globe,
  Play,
  X,
  Pin,
} from "lucide-react";
import {
  cleanLine,
  hint,
  processRecovery,
  localServer,
  projectLabel,
} from "./diagnostics.js";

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
              (
                next.find((x) => x.path.toLowerCase() === id) ||
                next.find((x) => x.status === "Running") ||
                next[0]
              ).id,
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
export function Launch({
  report,
  started,
  restart,
  autoClose,
  trigger,
  guided = false,
  onRescan,
}) {
  const dialog = useRef(null);
  const scripts = report.scripts || [report.launch].filter(Boolean);
  const [remember, trust] = useState(false);
  const key = "launch:" + report.path.toLowerCase();
  const [name, choose] = useState(""),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const script = preferredLaunch(scripts, name);
  useEffect(() => {
    if (autoClose) dialog.current?.showModal();
  }, []);
  if (!script || report.steps.length) return null;
  const restarting = restart?.status === "Running";
  const rememberOption = (
    <label className="rememberLaunch">
      <input
        type="checkbox"
        checked={remember}
        onChange={(e) => trust(e.target.checked)}
      />
      Allow one-click starts for this command, even if project files change.
    </label>
  );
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
          ref={trigger}
          className={restart ? "" : "primary run"}
          onClick={() => {
            choose(preferredLaunch(scripts, localStorage.getItem(key)).name);
            trust(false);
            fail("");
            dialog.current.showModal();
          }}
        >
          {restarting ? <RotateCw /> : <Play />}
          {restart
            ? restarting
              ? "Restart"
              : "Start again"
            : scripts.length === 1 && isDesktop(script.name)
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
        <small>{report.name || "PROJECT"}</small>
        <h2>
          {restarting
            ? "Restart this project?"
            : isDesktop(script.name)
              ? "Open the desktop app?"
              : "Start this project?"}
        </h2>
        {report.config && (
          <p>
            Repository suggestion: <strong>{report.config.launch}</strong>{" "}
            {report.config.description}
          </p>
        )}
        {scripts.length > 1 && (
          <div className="scripts">
            {scripts.map((s) => (
              <button
                key={s.name}
                disabled={busy}
                aria-pressed={s.name === script.name}
                onClick={() => {
                  if (s.name !== script.name) {
                    trust(false);
                    fail("");
                  }
                  choose(s.name);
                }}
              >
                {launchGuide(s).label}
              </button>
            ))}
          </div>
        )}
        <p aria-live="polite">{launchGuide(script).hint}</p>
        <pre className="launchCommand">{commandPreview(script)}</pre>
        <details className="setupInfo" key={script.name}>
          <summary>
            {guided
              ? remember
                ? "Launch options · One-click start enabled"
                : "Launch options"
              : "Project folder"}
          </summary>
          <div className="location">{report.path}</div>
          {guided && !restart && rememberOption}
        </details>
        {!guided && !restart && rememberOption}
        <p>
          {restarting ? "This stops the previous process first. " : ""}Only
          start projects you trust. They run with your permissions and may
          download more files.
        </p>
        {error && (
          <>
            <Troubleshooting
              key={error}
              stage="Process"
              lines={[error]}
              outputLabel="Launch error and support"
            />
          </>
        )}
        <div className="choices">
          <button disabled={busy} onClick={() => dialog.current.close()}>
            Cancel
          </button>
          {error && onRescan && (
            <button
              disabled={busy}
              onClick={() => {
                dialog.current.close();
                onRescan(report.path);
              }}
            >
              Rescan project
            </button>
          )}
          <button
            disabled={busy || (error && hint([error])?.recovery === "rescan")}
            className="primary"
            onClick={run}
          >
            {busy
              ? "Checking…"
              : restart
                ? restarting
                  ? "Confirm restart"
                  : "Start again"
                : "Start in Hatch"}
          </button>
        </div>
      </dialog>
    </>
  );
}

export function Running({ runs, open, started, recover, busy, library }) {
  const { items, id, select } = runs;
  const current =
    items.find((x) => x.id === id) ||
    items.find((x) => x.status === "Running") ||
    items[0];
  const active = items.filter((x) => x.status === "Running");
  const previous = items.filter((x) => x.status !== "Running");
  const row = (item) => (
    <RunRow
      key={item.id + ":" + item.pid}
      item={item}
      selected={item === current}
      select={select}
      open={open}
      started={started}
      recover={recover}
      busy={busy}
      groupCount={
        item.group == null
          ? 0
          : active.filter((x) => x.group === item.group).length
      }
    />
  );
  return (
    <div className="workspace runningPage">
      <div className="libraryTitle">
        <h1>Running</h1>
      </div>
      {runs.error && (
        <article role="alert">
          Hatch couldn’t refresh this list. Trying again…
          <details>
            <summary>Technical details</summary>
            {runs.error}
          </details>
        </article>
      )}
      {!active.length && !runs.error && (
        <div className="empty panel">
          <Activity />
          <h2>Nothing running right now</h2>
          <p>Projects you start with Hatch will appear here.</p>
          <button className="primary" onClick={library}>
            Go to Library
          </button>
        </div>
      )}
      {active.map(row)}
      {!!previous.length && (
        <>
          <h2 className="pastRuns">Previous runs</h2>
          {previous.map(row)}
        </>
      )}
    </div>
  );
}

function RunRow({
  item,
  selected,
  select,
  open,
  started,
  recover,
  busy,
  groupCount,
}) {
  const [error, fail] = useState("");
  const [pending, wait] = useState(false);
  const [collapsed, collapse] = useState(false);
  const [follow, scroll] = useState(true);
  const box = useRef(null);
  const active = item.status === "Running";
  const desktop = isDesktop(item.script);
  const lines = (item.lines || []).map(cleanLine);
  const server = active && !desktop && localServer(item.addresses || lines);
  const recovery = processRecovery(item);
  const name = projectLabel(item.path);
  const failed =
    item.status.startsWith("Exited ") && item.status !== "Exited 0";
  const Icon = desktop ? AppWindow : server ? Globe : Activity;
  useEffect(() => {
    if (selected && follow && box.current)
      box.current.scrollTop = box.current.scrollHeight;
  }, [selected, item, follow]);
  async function action(name) {
    if (pending) return;
    wait(true);
    fail("");
    try {
      if (name === "group") await invoke("stop_group", { group: item.group });
      else if (name === "open") await invoke("open_local", server);
      else
        await invoke("control", { id: item.id, pid: item.pid, action: name });
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="panel runner" role="region" aria-label={name}>
      <div className="runnerHead">
        <button
          className="runName"
          title={item.path}
          aria-expanded={selected && !collapsed}
          onClick={() => {
            collapse(selected ? !collapsed : false);
            if (!selected) select(item.id);
          }}
        >
          <Icon />
          <span>
            <strong>{name}</strong>
            <small className={active ? "pass" : failed ? "runFailed" : ""}>
              {active
                ? desktop
                  ? "Running · Check the app window"
                  : server
                    ? "Browser link ready"
                    : "Running"
                : failed
                  ? "Needs attention"
                  : item.status === "Stopped"
                    ? "Stopped"
                    : "Finished"}
            </small>
          </span>
          <ChevronDown
            style={{
              transform: selected && !collapsed ? "rotate(180deg)" : undefined,
            }}
          />
        </button>
        <div className="actions">
          {server && (
            <button
              className="primary"
              disabled={pending}
              onClick={() => action("open")}
            >
              <Globe />
              Open in browser
            </button>
          )}
          <Launch
            report={{
              name,
              path: item.path,
              steps: [],
              scripts: [{ name: item.script, body: item.preview }],
            }}
            started={started}
            restart={item}
            onRescan={(path) => open(path, true, false, null, true)}
          />
          <button
            disabled={pending}
            title={
              active
                ? "Stop this project and its child processes"
                : "Remove this run from the list"
            }
            onClick={() => action(active ? "stop" : "clear")}
          >
            {active ? <Square /> : <X />}
            {active ? "Stop" : "Clear"}
          </button>
        </div>
      </div>
      {error && (
        <div className="tip" role="alert">
          Hatch couldn’t complete that action. Check the current status and try
          again.
          <details>
            <summary>Technical details</summary>
            {error}
          </details>
        </div>
      )}
      {selected && !collapsed && (
        <>
          {active && (
            <Troubleshooting
              stage="Process"
              lines={lines}
              failed={false}
              outputLabel="Details and support"
            />
          )}
          {recovery && (
            <Troubleshooting
              stage="Process"
              lines={lines}
              outputLabel="Error details and support"
              tip={recovery.tip}
            >
              <button
                className="primary"
                disabled={busy}
                onClick={() => recover(item.path, recovery.area)}
              >
                {recovery.label}
              </button>
            </Troubleshooting>
          )}
          {active && groupCount > 1 && (
            <button
              className="stopGroup"
              disabled={pending}
              onClick={() => action("group")}
            >
              Stop group ({groupCount})
            </button>
          )}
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
        </>
      )}
    </div>
  );
}
