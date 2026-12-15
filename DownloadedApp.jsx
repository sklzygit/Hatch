import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { rememberInstaller, linkInstaller } from "./installSource.js";
import { saveSource, sourceFor, validVersion } from "./appUpdates.js";
import {
  downloadAction,
  installedCandidates,
  suggestedProgram,
  initialProgram,
  newInstallation,
} from "./releases.js";

export default function DownloadedApp({
  file,
  path,
  slug,
  tag,
  terminal,
  savedApps,
  finish,
  setInspection,
  openApps,
  openLibrary,
  busy,
  setBusy,
}) {
  const action = openApps && !terminal ? downloadAction(file) : null;
  const [phase, stage] = useState(action === "setup" ? "checking" : "saved"),
    [error, fail] = useState(""),
    [before, snapshot] = useState([]),
    [options, list] = useState([]),
    [folder, location] = useState(""),
    [selected, select] = useState(""),
    [manualLink, confirmLink] = useState(false),
    [checked, scanned] = useState(false),
    [linked, link] = useState(false);
  const appName =
    savedApps.rows.find((a) => a.path.toLowerCase() === selected.toLowerCase())
      ?.name ||
    selected
      .split(/[\\/]/)
      .pop()
      .replace(/\.exe$/i, "");
  const installer = action === "setup";
  const panel = useRef(null);
  const pending = useRef(false);
  const [publisher, setPublisher] = useState(null);
  useEffect(() => {
    setInspection(phase === "checking" || phase === "blocked" ? phase : null);
    return () => setInspection(null);
  }, [phase, setInspection]);
  useEffect(() => {
    if (phase !== "checking") return;
    let live = true;
    invoke("download_publisher", { path })
      .then((name) => {
        if (!live) return;
        setPublisher(typeof name === "string" ? name : null);
        stage("review");
      })
      .catch((e) => {
        if (!live) return;
        fail(String(e));
        stage("blocked");
      });
    return () => {
      live = false;
    };
  }, [phase, path]);

  // Returning from Windows setup is a hint to look, never proof of installation.
  useEffect(() => {
    if (!installer || phase !== "choose" || options.length || !before) return;
    const dialog = panel.current?.closest("dialog");
    if (!dialog) return;
    function onReturn() {
      if (!dialog.open) return;
      // Use the same lock as manual selection. A late registry scan must not
      // replace the list of approved paths after a user browses for a program.
      run(async () => {
        const registered = await invoke("find_apps").catch(() => null);
        if (!registered) return;
        const match = newInstallation(before, registered, slug);
        if (match) {
          fail("");
          list([match]);
          select(match);
          scanned(true);
        }
      }, true);
    }
    // A setup wizard can return focus before Windows registers its app.
    const timers = [1500, 5000, 15000, 35000].map((ms) =>
      setTimeout(onReturn, ms),
    );
    const observer = new MutationObserver(onReturn);
    observer.observe(dialog, { attributes: true, attributeFilter: ["open"] });
    window.addEventListener("focus", onReturn);
    return () => {
      timers.forEach(clearTimeout);
      observer.disconnect();
      window.removeEventListener("focus", onReturn);
    };
  }, [installer, phase, options.length, before, slug]);
  function review() {
    fail("");
    stage(action === "portable" ? "checking" : "review");
  }
  function restartInstaller() {
    fail("");
    list([]);
    select("");
    scanned(false);
    setPublisher(null);
    stage("checking");
  }
  async function run(fn, background = false) {
    if ((!background && busy) || pending.current) return;
    pending.current = true;
    setBusy(true);
    if (!background) fail("");
    try {
      await fn();
    } catch (e) {
      fail(String(e));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const suggested = suggestedProgram(options, slug);
  function prepare() {
    run(async () => {
      if (installer) snapshot(await invoke("find_apps").catch(() => null));
      const result = await invoke("prepare_download", { path, action, slug });
      if (installer) rememberInstaller(slug, tag);
      location(result.folder);
      list(result.programs);
      if (!installer) select(initialProgram(result.programs, slug, action));
      stage("choose");
    });
  }
  function detect() {
    run(async () => {
      const registered = await invoke("find_apps");
      const matches = installedCandidates(
        before ?? registered,
        registered,
        slug,
      );
      list(matches);
      select(initialProgram(matches, slug, action));
      scanned(true);
    });
  }
  function browseFolder() {
    run(async () => {
      const paths = await invoke("pick_app_folder");
      if (!paths.length) return;
      const choices = paths.filter(
        (p) => p.toLowerCase() !== path.toLowerCase(),
      );
      if (!choices.length) throw "Choose the installed app’s folder.";
      confirmLink(false);
      list(choices);
      select(
        suggestedProgram(choices, slug) ||
          (choices.length === 1 ? choices[0] : ""),
      );
      scanned(true);
    });
  }
  function browse() {
    run(async () => {
      const picked = await invoke("pick_app");
      if (picked) {
        list((old) => [picked, ...old.filter((p) => p !== picked)]);
        confirmLink(false);
        select(picked);
      }
    });
  }
  function save() {
    run(async () => {
      let apps = await invoke("saved_apps");
      if (!apps.some((a) => a.path.toLowerCase() === selected.toLowerCase())) {
        apps = await invoke("edit_app", { old: null, new: selected });
        savedApps.dismissRemoval();
      }
      savedApps.setApps(apps);
      stage("added");
      if (installer && (suggestedProgram([selected], slug) || manualLink)) {
        try {
          link(linkInstaller(selected, slug, tag, apps));
        } catch {
          fail("Saved the app, but couldn’t save its update link.");
        }
      }
      if (
        !installer &&
        options.includes(selected) &&
        selected.startsWith(folder + "\\") &&
        validVersion(tag) &&
        !sourceFor(selected)
      ) {
        try {
          saveSource(selected, { slug, version: tag, auto: false });
          link(true);
        } catch {
          fail(
            "Saved the shortcut. Link the release manually in Installed apps.",
          );
        }
      }
    });
  }
  return (
    <div className="downloadedApp" ref={panel}>
      {phase === "checking" && <h3 role="status">Checking the publisher…</h3>}
      {phase === "blocked" && (
        <>
          <h3>File check failed</h3>
          <button
            disabled={busy}
            onClick={() => {
              fail("");
              stage("checking");
            }}
          >
            Check again
          </button>
        </>
      )}
      {phase === "saved" && (
        <>
          <h3 role="status">Download complete</h3>
          <p>
            {terminal
              ? "This tool runs in a terminal. See the project instructions to get started."
              : action === "extract"
                ? "Extract the files to use this app."
                : action === "portable"
                  ? "You can add this app to your Library without installing it."
                  : "Your file is in Downloads."}
          </p>
        </>
      )}
      {action && phase === "saved" && (
        <button className="primary" disabled={busy} onClick={review}>
          {busy
            ? "Checking file…"
            : action === "extract"
              ? "Review ZIP"
              : "Review portable app"}
        </button>
      )}
      {phase === "review" && (
        <>
          <h3 role="status">
            {installer
              ? "Open the Windows installer?"
              : action === "extract"
                ? "Extract this ZIP?"
                : "Add this portable program?"}
          </h3>
          <div className="fileReview">
            <bdi>{file.name}</bdi>
            {(installer || action === "portable") &&
              (publisher ? (
                <p>
                  Signed by{" "}
                  <strong>
                    <bdi>{publisher}</bdi>
                  </strong>
                </p>
              ) : (
                <p role="alert">Windows couldn’t verify the publisher.</p>
              ))}
          </div>
          <p>
            {installer
              ? "This installer can change your PC. Only open it if you trust the source."
              : action === "extract"
                ? "Hatch will unpack this app into Documents › Hatch › Apps. Nothing will run."
                : "Hatch will copy this program to Documents › Hatch › Apps. Nothing will run."}
          </p>
          <div className="programActions">
            <button
              className={installer && !publisher ? "primary" : ""}
              disabled={busy}
              onClick={() => {
                if (installer) return finish();
                fail("");
                stage("saved");
              }}
            >
              {installer ? "Keep file only" : "Back"}
            </button>
            <button
              disabled={busy}
              className={installer && !publisher ? "" : "primary"}
              onClick={prepare}
            >
              {busy
                ? "Checking file…"
                : installer
                  ? "Open installer"
                  : action === "extract"
                    ? "Extract ZIP"
                    : "Save portable app"}
            </button>
          </div>
        </>
      )}
      {phase === "choose" && (
        <>
          {installer ? (
            <>
              <h3 role="status">
                {options.length
                  ? selected
                    ? "Add this app to Hatch?"
                    : "Choose the installed app"
                  : checked
                    ? "App not found yet"
                    : "Finish setup in Windows"}
              </h3>
              {!options.length && (
                <>
                  <p>
                    {checked
                      ? "Choose the app’s folder. Hatch will look inside it for the program."
                      : before
                        ? "Finish installing, then return here. Hatch will look for the app."
                        : "Finish installing, then choose Find installed app."}
                  </p>
                  <button className="primary" disabled={busy} onClick={detect}>
                    {busy
                      ? "Looking…"
                      : checked
                        ? "Try again"
                        : "Find installed app"}
                  </button>
                </>
              )}
            </>
          ) : (
            action === "extract" && (
              <>
                <h3>
                  {selected ? "Add this app to Hatch?" : "Files extracted"}
                </h3>
                <p>
                  Keep the app folder in Documents. You can delete the original
                  ZIP.
                </p>
              </>
            )
          )}
          {action === "portable" && <h3>Add this app to Hatch?</h3>}
          {!options.length && !installer && (
            <p>
              No matching program found. Check the project instructions or
              choose the program yourself.
            </p>
          )}
          {options.length > 0 && (
            <>
              {options.length === 1 && selected ? (
                <strong>{selected.split(/[\\/]/).pop()}</strong>
              ) : (
                <label>
                  Program to save
                  <select
                    aria-label="Program to save"
                    value={selected}
                    disabled={busy}
                    onChange={(e) => {
                      confirmLink(false);
                      select(e.target.value);
                    }}
                  >
                    <option value="">Choose a program</option>
                    {options.map((p) => (
                      <option value={p} key={p}>
                        {p.startsWith(folder + "\\")
                          ? p.slice(folder.length + 1)
                          : p}
                        {p === suggested ? " (name matches project)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {selected && <p className="location">{selected}</p>}
              {selected &&
                installer &&
                selected.toLowerCase() === path.toLowerCase() && (
                  <p role="alert">
                    That’s the installer. Choose the installed app instead.
                  </p>
                )}
              {selected &&
                installer &&
                before?.some(
                  (p) => p.toLowerCase() === selected.toLowerCase(),
                ) && (
                  <p>
                    This app was already on your PC. Check the location before
                    saving.
                  </p>
                )}
            </>
          )}
          {installer &&
            selected &&
            !sourceFor(selected) &&
            validVersion(tag) &&
            (suggestedProgram([selected], slug) ? (
              <p>Updates will use {slug}.</p>
            ) : (
              <label>
                <input
                  type="checkbox"
                  checked={manualLink}
                  onChange={(e) => confirmLink(e.target.checked)}
                />{" "}
                Link this app to {slug} for updates
              </label>
            ))}
          <div className="programActions">
            {selected &&
            (action === "portable" ||
              selected.toLowerCase() !== path.toLowerCase()) ? (
              <button disabled={busy} className="primary" onClick={save}>
                Add to Library
              </button>
            ) : null}
            {installer && (
              <button disabled={busy} onClick={browseFolder}>
                Choose app folder
              </button>
            )}
            <button disabled={busy} onClick={browse}>
              {selected ? "Choose another" : "Browse for program"}
            </button>
            {installer && !selected && (
              <button disabled={busy} onClick={restartInstaller}>
                Review installer again
              </button>
            )}
          </div>
        </>
      )}
      {phase === "added" && (
        <>
          <h3 role="status">{appName} is in your Library</h3>
          {linked && <p>Updates linked to {slug}.</p>}
          <p>
            Only open programs you trust. They run with your Windows
            permissions.
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await savedApps.launch(selected);
                stage("opened");
              })
            }
          >
            Open {appName}
          </button>
        </>
      )}
      {phase === "opened" && (
        <p role="status">
          Hatch asked Windows to open {appName}. Next time, choose Open in your
          Library.
        </p>
      )}
      {(phase === "added" || phase === "opened") && (
        <button
          disabled={busy}
          className={phase === "opened" ? "primary" : ""}
          onClick={() => openLibrary(selected)}
        >
          Show in Library
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      {(phase === "saved" || !action) && (
        <button
          disabled={busy}
          onClick={() => run(() => invoke("show_download"))}
        >
          Show in Downloads
        </button>
      )}
      {!action && openApps && !terminal && (
        <button disabled={busy} onClick={() => openApps({ slug, tag })}>
          Manage installed apps
        </button>
      )}
      <div className="fileFooter">
        <details>
          <summary>File details</summary>
          {folder && !installer && <p className="location">{folder}</p>}
          <p className="location">{path}</p>
          <p>
            {file.digest
              ? "The original download matched GitHub’s SHA-256 checksum."
              : "The downloaded size matched. GitHub supplied no checksum."}
          </p>
          {phase !== "saved" && (
            <button
              disabled={busy}
              onClick={() => run(() => invoke("show_download"))}
            >
              Show in Downloads
            </button>
          )}
          {openApps &&
            !terminal &&
            (phase === "added" || phase === "opened") && (
              <button
                disabled={busy}
                onClick={() => openApps(linked ? null : { slug, tag })}
              >
                {linked || !action
                  ? "Manage installed apps"
                  : "Set up update checks"}
              </button>
            )}
        </details>
        {!(installer && phase === "review") && (
          <button disabled={busy} onClick={finish}>
            Done
          </button>
        )}
      </div>
    </div>
  );
}
