import Uninstall from "./Uninstall.jsx";
import AppUpdates from "./AppUpdates.jsx";
import { relocateSource } from "./appUpdates.js";
import React, { useEffect, useState } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  Star,
  AppWindow,
  FolderOpen,
  Search,
  Play,
  RefreshCw,
  Monitor,
  MapPin,
} from "lucide-react";

const name = (path) =>
  path
    .split("\\")
    .pop()
    .replace(/\.exe$/i, "");

export default function Apps({ suggestion, dismiss, locateApp }) {
  const [sort, sortBy] = useState(() => localStorage.savedAppSort || "name");
  const [preferences, updatePreferences] = useState(() => {
    try {
      return JSON.parse(localStorage.savedAppOrder || "{}") || {};
    } catch {
      return {};
    }
  });
  function changePrefs(path, patch, old) {
    const next = { ...preferences };
    if (old) delete next[old.toLowerCase()];
    if (path) next[path.toLowerCase()] = patch;
    updatePreferences(next);
    try {
      localStorage.savedAppOrder = JSON.stringify(next);
    } catch {
      /* Keep session preferences if storage is full. */
    }
  }
  const prefs = (path) => preferences[path.toLowerCase()] || {};
  const [apps, setApps] = useState([]),
    [found, discover] = useState(null),
    [query, search] = useState("");
  const [pending, review] = useState(null),
    [busy, wait] = useState(false),
    [message, say] = useState("");
  async function run(action) {
    if (!isTauri()) {
      say("Open Hatch on Windows to manage apps.");
      return;
    }
    wait(true);
    say("");
    try {
      await action();
    } catch (e) {
      say(String(e));
    } finally {
      wait(false);
    }
  }
  const reload = () =>
    run(async () => {
      const list = await invoke("saved_apps");
      if (Array.isArray(list)) setApps(list);
    });
  useEffect(() => {
    const old = locateApp?.current;
    if (old) locateApp.current = null;
    reload().then(() => {
      if (old) pick(old);
    });
  }, []);
  function find() {
    run(async () => {
      const paths = await invoke("find_apps");
      discover(paths);
      search("");
    });
  }
  function pick(old = null) {
    run(async () => {
      const path = await invoke("pick_app");
      if (path) review({ old, new: path });
    });
  }
  function forget(path) {
    review({ old: path, new: null });
    say("");
  }
  function save() {
    run(async () => {
      setApps(await invoke("edit_app", pending));
      relocateSource(pending.old, pending.new);
      if (pending.old)
        changePrefs(pending.new, prefs(pending.old), pending.old);
      say(
        pending.new
          ? name(pending.new) + " saved."
          : "Removed from Apps. Your files are unchanged.",
      );
      review(null);
      discover(null);
      search("");
    });
  }
  function launch(path) {
    run(async () => {
      try {
        await invoke("launch_app", { path });
        changePrefs(path, { ...prefs(path), lastLaunch: Date.now() });
        say("Asked Windows to open " + name(path) + ".");
      } catch (e) {
        setApps(await invoke("saved_apps"));
        throw e;
      }
    });
  }
  const browsing = found !== null;
  const existing = new Set(apps.map((a) => a.path.toLowerCase()));
  const rows = (
    browsing
      ? found
          .filter((p) => !existing.has(p.toLowerCase()))
          .map((path) => ({ path }))
      : apps.slice()
  )
    .filter((a) =>
      [a.path, a.product, a.version]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => {
      const field =
        sort === "recent"
          ? "lastLaunch"
          : sort === "favourites"
            ? "starred"
            : null;
      const delta =
        !browsing && field
          ? Number(prefs(b.path)[field] || 0) -
            Number(prefs(a.path)[field] || 0)
          : 0;
      return (
        delta ||
        (a.product || name(a.path)).localeCompare(b.product || name(b.path))
      );
    });
  return (
    <div className="library appLibrary">
      <h1>{browsing ? "Add from this PC" : "Your apps"}</h1>
      <p>
        {browsing
          ? "Windows lists these programs. Check the file location before adding one."
          : "Launch a saved program or add one from this PC."}
      </p>
      {suggestion && (
        <article>
          Downloaded {suggestion.slug} {suggestion.tag}. After installing, add
          or find the app below and choose Link GitHub repo.
          <button onClick={dismiss}>Dismiss</button>
        </article>
      )}
      {message && <article role="status">{message}</article>}
      {pending ? (
        <div className="panel appReview">
          <h2>
            {pending.new
              ? pending.old
                ? "Update app location?"
                : "Save " + name(pending.new) + "?"
              : "Remove " + name(pending.old) + " from Apps?"}
          </h2>
          {pending.old && <p>{pending.old}</p>}
          {pending.new && <strong>{pending.new}</strong>}
          <p>
            {pending.new
              ? "Choose the program itself, not its installer. Only save apps you trust. Saving won't launch anything."
              : "Hatch will forget this shortcut and its GitHub update tracking. This leaves the program and its files on your PC."}
          </p>
          <div className="actions">
            <button className="primary" disabled={busy} onClick={save}>
              {pending.new ? "Save app" : "Remove from Apps"}
            </button>
            <button
              disabled={busy}
              onClick={() => {
                review(null);
                say("");
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="actions">
            {browsing ? (
              <button
                disabled={busy}
                onClick={() => {
                  discover(null);
                  search("");
                  say("");
                }}
              >
                Back to saved apps
              </button>
            ) : (
              <button className="primary" disabled={busy} onClick={find}>
                <Monitor />
                Find installed apps
              </button>
            )}
            <button disabled={busy} onClick={() => pick()}>
              <FolderOpen />
              Choose an .exe
            </button>
            {!browsing && apps.length > 0 && (
              <button disabled={busy} onClick={reload}>
                <RefreshCw />
                Refresh
              </button>
            )}
          </div>
          {busy && <p role="status">Working...</p>}
          {(browsing || apps.length > 0) && (
            <div className="libraryControls">
              <div className="find">
                <Search />
                <input
                  type="search"
                  aria-label="Search apps"
                  placeholder="Search by app name or location"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
                <small>{rows.length} shown</small>
              </div>
              {!browsing && (
                <select
                  aria-label="Sort apps"
                  value={sort}
                  onChange={(e) => {
                    sortBy(e.target.value);
                    localStorage.savedAppSort = e.target.value;
                  }}
                >
                  <option value="name">Name (A–Z)</option>
                  <option value="recent">Recently launched</option>
                  <option value="favourites">Favourites first</option>
                </select>
              )}
            </div>
          )}
          {!rows.length && !busy && (
            <div className="panel empty">
              <AppWindow />
              <h2>
                {query
                  ? "No matching apps"
                  : browsing
                    ? "No more registered apps found"
                    : "Add your first app"}
              </h2>
              <p>
                {query
                  ? "Try a different search."
                  : "Use Choose an .exe for portable apps or programs missing from the Windows list."}
              </p>
            </div>
          )}
          <div className="cards">
            {rows.map(({ path, ready, product, version, icon }) => (
              <div key={path} className="panel project">
                <div className="tools">
                  {icon ? (
                    <img className="appIcon" src={icon} alt="" />
                  ) : (
                    <AppWindow />
                  )}
                  {!browsing && (
                    <>
                      <button
                        disabled={busy}
                        aria-pressed={!!prefs(path).starred}
                        aria-label={
                          (prefs(path).starred
                            ? "Remove from favourites: "
                            : "Add to favourites: ") + name(path)
                        }
                        onClick={() =>
                          changePrefs(path, {
                            ...prefs(path),
                            starred: !prefs(path).starred,
                          })
                        }
                      >
                        <Star
                          fill={prefs(path).starred ? "currentColor" : "none"}
                        />
                      </button>
                      <details className="manageApp">
                        <summary>Manage</summary>
                        <small className="appPath">{path}</small>
                        <button
                          disabled={busy}
                          aria-label={"Remove " + name(path)}
                          title="Forget the shortcut and update tracking"
                          onClick={() => forget(path)}
                        >
                          Remove shortcut
                        </button>
                        <Uninstall
                          path={path}
                          name={name(path)}
                          disabled={busy}
                          forget={() => forget(path)}
                          updatePresence={(present) =>
                            setApps((list) =>
                              list.map((a) =>
                                a.path === path ? { ...a, ready: present } : a,
                              ),
                            )
                          }
                        />
                      </details>
                    </>
                  )}
                </div>
                <h2 className="clip" title={path}>
                  {product || name(path)}
                </h2>
                {!browsing && (
                  <small className="clip" title={path}>
                    {path.split("\\").pop()}
                    {version && " · " + version}
                  </small>
                )}
                {browsing && <small className="appPath">{path}</small>}
                {!browsing && (
                  <AppUpdates
                    key={path}
                    path={path}
                    name={name(path)}
                    suggestion={suggestion}
                    onLinked={dismiss}
                    disabled={busy}
                  />
                )}
                <div className="result">
                  {browsing ? (
                    <button
                      disabled={busy}
                      onClick={() => review({ old: null, new: path })}
                    >
                      Add to Apps
                    </button>
                  ) : ready ? (
                    <>
                      <strong className="pass">Ready</strong>
                      <button disabled={busy} onClick={() => launch(path)}>
                        <Play />
                        Launch
                      </button>
                    </>
                  ) : (
                    <>
                      <strong>Moved or unavailable</strong>
                      <button disabled={busy} onClick={() => pick(path)}>
                        <MapPin />
                        Locate
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
