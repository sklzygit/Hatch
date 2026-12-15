import Uninstall from "./Uninstall.jsx";
import AppUpdates from "./AppUpdates.jsx";
import { moveMember } from "./collections.js";
import { pendingSource, linkInstaller } from "./installSource.js";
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

export default function Apps({
  suggestion,
  dismiss,
  locateApp,
  findOnOpen,
  saved,
  filter,
}) {
  const [sort, sortBy] = useState(() => localStorage.savedAppSort || "name");
  const { apps, setApps, changePrefs, prefs } = saved;
  const [found, discover] = useState(null),
    [query, search] = useState(filter || "");
  const [pending, review] = useState(null),
    [working, wait] = useState(false),
    [message, say] = useState("");
  const busy = working || saved.editing;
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
    const discoverNow = findOnOpen?.current;
    if (findOnOpen) findOnOpen.current = false;
    reload().then(() => {
      if (old) pick(old);
      else if (discoverNow) find();
    });
  }, []);
  const [batch, selectBatch] = useState(null);
  const [checking, checkBatch] = useState(false);
  function addBatch() {
    run(async () => {
      setApps(await invoke("add_apps", { paths: batch }));
      saved.dismissRemoval();
      say(batch.length + " apps added to your library.");
      selectBatch(null);
      checkBatch(false);
      discover(null);
      search("");
    });
  }
  function find() {
    selectBatch(null);
    run(async () => {
      const paths = await invoke("find_apps");
      discover(paths);
      search("");
    });
  }
  function pickFolder(old = null) {
    run(async () => {
      const paths = await invoke("pick_app_folder");
      if (!paths.length) return;
      if (paths.length === 1) review({ old, new: paths[0] });
      else review({ old, new: "", choices: paths });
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
      const rows = await invoke("edit_app", {
        old: pending.old,
        new: pending.new,
      });
      setApps(rows);
      saved.dismissRemoval();
      let failed = false;
      try {
        moveMember(pending.old, pending.new);
      } catch {
        failed = true;
      }
      try {
        relocateSource(pending.old, pending.new);
        if (source && !pending.skipLink && !pending.old) {
          linkInstaller(pending.new, source.slug, source.tag, rows);
        }
      } catch {
        failed = true;
      }
      if (pending.old)
        changePrefs(pending.new, prefs(pending.old), pending.old);
      say(
        failed
          ? "Shortcut changed. Check your collections and update tracking."
          : pending.new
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
      await saved.launch(path);
      say("Asked Windows to open " + name(path) + ".");
    });
  }
  const source =
    pending?.new && !pending.old ? pendingSource(pending.new) : null;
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
      <div className="libraryTitle">
        <h1>{browsing ? "Add from this PC" : "Your apps"}</h1>
      </div>
      <p>
        {browsing
          ? "Windows lists these programs. Check the file location before adding one."
          : "Launch a saved program or add one from this PC."}
      </p>
      {suggestion && (
        <article>
          Downloaded {suggestion.slug} {suggestion.tag}. Find the installed app
          or choose its folder below.
          <button onClick={dismiss}>Dismiss</button>
        </article>
      )}
      {message && <article role="status">{message}</article>}
      {checking ? (
        <div className="panel appReview">
          <h2>Add {batch.length} to your library?</h2>
          <p>Check the locations. Hatch will only save shortcuts.</p>
          <div className="pickList">
            {batch.map((path) => (
              <div key={path}>
                <strong>{name(path)}</strong>
                <small>{path}</small>
              </div>
            ))}
          </div>
          <div className="actions">
            <button className="primary" disabled={busy} onClick={addBatch}>
              Add to library
            </button>
            <button disabled={busy} onClick={() => checkBatch(false)}>
              Back to selection
            </button>
          </div>
        </div>
      ) : pending ? (
        <div className="panel appReview">
          <h2>
            {pending.choices
              ? "Which app do you want to save?"
              : pending.new
                ? pending.old
                  ? "Update app location?"
                  : "Save " + name(pending.new) + "?"
                : "Remove " + name(pending.old) + " from Apps?"}
          </h2>
          {pending.old && <p>{pending.old}</p>}
          {pending.choices && (
            <div className="pickList">
              {pending.choices.map((path) => (
                <button
                  key={path}
                  disabled={busy}
                  aria-pressed={pending.new === path}
                  onClick={() =>
                    review({ ...pending, new: path, skipLink: false })
                  }
                >
                  <strong>{name(path)}</strong>
                  <small className="appPath">{path}</small>
                </button>
              ))}
            </div>
          )}
          {pending.new && <strong>{pending.new}</strong>}
          {source && (
            <label>
              <input
                type="checkbox"
                checked={!pending.skipLink}
                onChange={(e) =>
                  review({ ...pending, skipLink: !e.target.checked })
                }
              />
              Check updates from {source.slug}
            </label>
          )}
          <p>
            {pending.new || pending.choices
              ? "Check the app and location. Saving won’t launch anything."
              : "Hatch will forget this shortcut and its GitHub update tracking. This leaves the program and its files on your PC."}
          </p>
          <div className="actions">
            <button
              className="primary"
              disabled={busy || (!!pending.choices && !pending.new)}
              onClick={save}
            >
              {pending.new || pending.choices ? "Save app" : "Remove from Apps"}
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
                  selectBatch(null);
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
            {browsing &&
              (batch ? (
                <>
                  <button disabled={busy} onClick={() => selectBatch(null)}>
                    Cancel selection
                  </button>
                  <button
                    className="primary"
                    disabled={busy || !batch.length}
                    onClick={() => checkBatch(true)}
                  >
                    Review selected ({batch.length})
                  </button>
                </>
              ) : (
                <button
                  disabled={busy || !rows.length}
                  onClick={() => selectBatch([])}
                >
                  Select multiple
                </button>
              ))}
            <button disabled={busy || !!batch} onClick={() => pickFolder()}>
              <FolderOpen /> Choose app folder
            </button>
            <button disabled={busy || !!batch} onClick={() => pick()}>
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
                  : "Choose the app’s folder and Hatch will look inside it for the program."}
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
                      <button
                        disabled={busy}
                        title="Remove from Hatch and keep the app on this PC"
                        aria-label={"Remove " + name(path)}
                        onClick={() => {
                          say("");
                          saved.changeShortcut({
                            path,
                            name: product || name(path),
                          });
                        }}
                      >
                        Remove
                      </button>
                      <details className="manageApp">
                        <summary>Manage</summary>
                        <small className="appPath">{path}</small>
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
                    installedVersion={version}
                    suggestion={suggestion}
                    onLinked={dismiss}
                    disabled={busy}
                  />
                )}
                <div className="result">
                  {browsing && batch ? (
                    <button
                      aria-label={"Select " + name(path)}
                      aria-pressed={batch.includes(path)}
                      className={batch.includes(path) ? "primary" : ""}
                      disabled={
                        busy || (!batch.includes(path) && batch.length >= 100)
                      }
                      onClick={() =>
                        selectBatch(
                          batch.includes(path)
                            ? batch.filter((x) => x !== path)
                            : [...batch, path],
                        )
                      }
                    >
                      {batch.includes(path) ? "Selected" : "Select"}
                    </button>
                  ) : browsing ? (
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
                      <button disabled={busy} onClick={() => pickFolder(path)}>
                        Locate folder
                      </button>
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
