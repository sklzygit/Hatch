import React, { useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ExternalLink, RefreshCw } from "lucide-react";

export default function Uninstall({
  path,
  name,
  disabled,
  forget,
  updatePresence,
}) {
  const dialog = useRef(null);
  const [report, show] = useState(null),
    [error, fail] = useState("");
  const [busy, wait] = useState(false),
    [opened, mark] = useState(false);
  async function inspect() {
    wait(true);
    fail("");
    show(null);
    try {
      const data = await invoke("review_removal", { path });
      show(data);
      updatePresence(data.present);
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  async function settings() {
    wait(true);
    fail("");
    try {
      await invoke("installed_apps");
      mark(true);
    } catch {
      fail("Open Windows Settings, choose Apps, then Installed apps.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button
        disabled={disabled || busy}
        aria-label={"Uninstall " + name}
        onClick={() => {
          mark(false);
          dialog.current.showModal();
          inspect();
        }}
      >
        Uninstall
      </button>
      <dialog
        ref={dialog}
        className="removalReview"
        aria-label={"Uninstall " + name}
      >
        <small>WINDOWS APP</small>
        <h2>Uninstall {name}?</h2>
        <small>{path}</small>
        {busy && <p role="status">Checking Windows...</p>}
        {error && <p role="alert">{error}</p>}
        {report && (
          <>
            {!report.present && (
              <p role="status">
                Hatch can't find this file. It may have moved or been removed.
                Check Windows before forgetting the shortcut.
              </p>
            )}
            {report.present && opened && (
              <p role="status">
                The file was present at the last check. Check again after the
                uninstaller finishes.
              </p>
            )}
            {report.matches.length ? (
              <div className="windowsMatches">
                <h3>Possible matches in Windows</h3>
                {report.matches.map(({ name, publisher, version, by }, i) => (
                  <div key={i}>
                    <strong>{name}</strong>
                    <small>
                      {publisher || "Publisher unknown"} /{" "}
                      {version || "Version unknown"}
                    </small>
                    <small>
                      {by === "executable"
                        ? "Uses this file as its icon"
                        : "Same folder only"}
                    </small>
                  </div>
                ))}
                <p>
                  Check the name, publisher and version in Windows. Stop if
                  unsure.
                </p>
              </div>
            ) : (
              <p>
                Hatch couldn't match this file to an installed program. Check
                Windows by name. For portable apps, follow the publisher's
                removal instructions.
              </p>
            )}
            <p>
              Back up your work and close the app first. The publisher's
              uninstaller decides which files it removes. Choose to keep
              settings and personal data if offered.
            </p>
            <p>
              Confirm removal in Windows. Your Hatch shortcut stays until you
              remove it.
            </p>
            {opened && (
              <p>
                In Installed apps, find the program and choose Uninstall from
                its menu. Return here to check the saved location.
              </p>
            )}
          </>
        )}
        <div className="actions">
          {report && (
            <button className="primary" disabled={busy} onClick={settings}>
              <ExternalLink />
              Open Installed apps
            </button>
          )}
          {(opened || error) && (
            <button disabled={busy} onClick={inspect}>
              <RefreshCw />
              Check again
            </button>
          )}
          {report && !report.present && (
            <button
              disabled={busy}
              onClick={() => {
                dialog.current.close();
                forget();
              }}
            >
              Review shortcut removal
            </button>
          )}
          <button onClick={() => dialog.current.close()}>Close</button>
        </div>
      </dialog>
    </>
  );
}
