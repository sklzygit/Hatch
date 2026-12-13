import { sourceFor, saveSource } from "./appUpdates.js";
import { useRef, useState, useEffect } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { appRows } from "./projects.js";

export function useSavedApps(library) {
  const [apps, store] = useState([]),
    [loading, load] = useState(isTauri),
    [error, fail] = useState(""),
    [opening, mark] = useState("");
  const [removed, remember] = useState(null);
  const [editing, lock] = useState(false);
  const [editError, report] = useState("");
  async function changeShortcut(app, restore = false) {
    if (editing || opening) return;
    const { path } = app;
    lock(true);
    report("");
    try {
      const snapshot = restore
        ? app
        : { path, name: app.name, prefs: prefs(path), source: sourceFor(path) };
      const next = await invoke("edit_app", {
        old: restore ? null : path,
        new: restore ? path : null,
        restore,
      });
      setApps(next);
      remember(restore ? null : snapshot);
      changePrefs(restore ? path : null, snapshot.prefs, path);
      saveSource(path, restore ? snapshot.source : null);
    } catch (e) {
      report(String(e));
    } finally {
      lock(false);
    }
  }
  const generation = useRef(0);
  const [preferences, updatePreferences] = useState(() => {
    try {
      return JSON.parse(localStorage.savedAppOrder || "{}") || {};
    } catch {
      return {};
    }
  });
  function setApps(next) {
    generation.current++;
    store(next);
    load(false);
    fail("");
  }
  async function refresh() {
    const current = ++generation.current;
    try {
      const list = await invoke("saved_apps");
      if (current === generation.current)
        setApps(Array.isArray(list) ? list : []);
    } catch {
      if (current === generation.current) {
        fail("Couldn’t load saved apps. Open Apps to refresh the list.");
        load(false);
      }
    }
  }
  useEffect(() => {
    if (isTauri() && library === true) refresh();
  }, [library]);
  function changePrefs(path, patch, old) {
    const next = { ...preferences };
    if (old) delete next[old.toLowerCase()];
    if (path) next[path.toLowerCase()] = patch;
    updatePreferences(next);
    try {
      localStorage.savedAppOrder = JSON.stringify(next);
    } catch {
      fail("Couldn’t save app preferences on this PC.");
    }
  }
  const prefs = (path) => preferences[path.toLowerCase()] || {};
  async function launch(path) {
    if (opening) return;
    mark(path);
    try {
      await invoke("launch_app", { path });
      changePrefs(path, { ...prefs(path), lastLaunch: Date.now() });
    } catch (e) {
      await refresh();
      throw e;
    } finally {
      mark("");
    }
  }
  return {
    apps,
    removed,
    editing,
    editError,
    changeShortcut,
    dismissRemoval: () => {
      remember(null);
      report("");
    },
    setApps,
    refresh,
    changePrefs,
    prefs,
    launch,
    loading,
    error,
    opening,
    rows: appRows(apps, preferences),
  };
}
