import React, { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { saveSource, sourceFor, validVersion } from "./appUpdates.js";
import {
  downloadAction,
  installedCandidates,
  suggestedProgram,
  initialProgram,
} from "./releases.js";

export default function DownloadedApp({
  file,
  path,
  slug,
  tag,
  terminal,
  savedApps,
  openApps,
  openLibrary,
  busy,
  setBusy,
}) {
  const action = openApps && !terminal ? downloadAction(file) : null;
  const [phase, stage] = useState("saved"),
    [error, fail] = useState(""),
    [before, snapshot] = useState([]),
    [options, list] = useState([]),
    [folder, location] = useState(""),
    [selected, select] = useState(""),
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
  const [publisher, setPublisher] = useState(null);
  function review() {
    run(async () => {
      if (installer || action === "portable") {
        const name = await invoke("download_publisher", { path });
        setPublisher(typeof name === "string" ? name : null);
      }
      stage("review");
    });
  }
  async function run(fn) {
    if (busy) return;
    setBusy(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail(String(e));
    } finally {
      setBusy(false);
    }
  }
  const suggested = suggestedProgram(options, slug);
  function prepare() {
    run(async () => {
      if (installer) snapshot(await invoke("find_apps").catch(() => []));
      const result = await invoke("prepare_download", { path, action });
      location(result.folder);
      list(result.programs);
      if (!installer) select(initialProgram(result.programs, slug, action));
      stage("choose");
    });
  }
  function detect() {
    run(async () => {
      const registered = await invoke("find_apps");
      const matches = installedCandidates(before, registered, slug);
      list(matches);
      select(initialProgram(matches, slug, action));
      scanned(true);
    });
  }
  function browse() {
    run(async () => {
      const picked = await invoke("pick_app");
      if (picked) {
        list((old) => [picked, ...old.filter((p) => p !== picked)]);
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
    <div className="downloadedApp">
      {phase === "saved" && (
        <>
          <h3 role="status">
            {installer ? "Installer downloaded" : "Download complete"}
          </h3>
          <p>
            {terminal
              ? "This tool runs in a terminal. See the project instructions to get started."
              : installer
                ? "Review the installer before opening it in Windows."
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
            : installer
              ? "Review installer"
              : action === "extract"
                ? "Review ZIP"
                : "Review portable app"}
        </button>
      )}
      {phase === "review" && (
        <>
          <h3>
            {installer
              ? "Open the Windows installer?"
              : action === "extract"
                ? "Extract this ZIP?"
                : "Add this portable program?"}
          </h3>
          <code>{file.name}</code>
          {(installer || action === "portable") &&
            (publisher ? (
              <p>
                Signed by{" "}
                <strong>
                  <bdi>{publisher}</bdi>
                </strong>
              </p>
            ) : (
              <p role="alert">
                Windows couldn’t verify the publisher. If you’re unsure, go
                back.
              </p>
            ))}
          <p>
            {installer
              ? "Only continue if you trust this installer. It can make changes to your PC."
              : action === "extract"
                ? "Hatch will unpack files into a new folder beside the ZIP in Downloads. Keep that folder to run the app. Nothing will run during extraction."
                : "Keep this file in Downloads. Hatch will ask before saving a shortcut or opening the program."}
          </p>
          <button
            disabled={busy}
            onClick={() => {
              fail("");
              stage("saved");
            }}
          >
            Back
          </button>
          <button disabled={busy} className="primary" onClick={prepare}>
            {busy
              ? "Checking file…"
              : installer
                ? "Open installer"
                : action === "extract"
                  ? "Extract ZIP"
                  : "Check program"}
          </button>
        </>
      )}
      {phase === "choose" && (
        <>
          {installer ? (
            <>
              <h3>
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
                      ? "If setup is finished, try again or browse for the app."
                      : "Complete the installer, then return here to find the app."}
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
                  Keep the extracted folder in Downloads so Hatch can open the
                  app.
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
                    onChange={(e) => select(e.target.value)}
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
                before.some(
                  (p) => p.toLowerCase() === selected.toLowerCase(),
                ) && (
                  <p>
                    This app was already on your PC. Check the location before
                    saving.
                  </p>
                )}
            </>
          )}
          <div className="programActions">
            {selected &&
            (action === "portable" ||
              selected.toLowerCase() !== path.toLowerCase()) ? (
              <button disabled={busy} className="primary" onClick={save}>
                Add to Library
              </button>
            ) : null}
            <button disabled={busy} onClick={browse}>
              {selected ? "Choose another" : "Browse for program"}
            </button>
          </div>
        </>
      )}
      {phase === "added" && (
        <>
          <h3 role="status">{appName} is in your Library</h3>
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
      <details>
        <summary>File details</summary>
        {folder && action === "extract" && <p className="location">{folder}</p>}
        <p className="location">{path}</p>
        <p>
          {file.digest
            ? "SHA-256 matches GitHub."
            : "File size matches. GitHub supplied no checksum."}
        </p>
        {phase !== "saved" && (
          <button
            disabled={busy}
            onClick={() => run(() => invoke("show_download"))}
          >
            Show in Downloads
          </button>
        )}
        {openApps && !terminal && (phase === "added" || phase === "opened") && (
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
    </div>
  );
}
