import React, { useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  FolderOpen,
  HardDrive,
  RefreshCw,
  ArrowLeft,
  Check,
} from "lucide-react";
import { moveMember } from "./collections.js";
import { relocateSource } from "./appUpdates.js";
import "./storage.css";

function size(bytes) {
  if (!bytes) return "0 B";
  const i = Math.min(4, Math.floor(Math.log(bytes) / Math.log(1024)));
  return (
    (bytes / 1024 ** i).toLocaleString(undefined, {
      maximumFractionDigits: 1,
    }) +
    " " +
    ["B", "KB", "MB", "GB", "TB"][i]
  );
}
function sum(rows) {
  return rows.reduce((a, b) => a + b.bytes, 0);
}
function Meter({ report }) {
  const groups = [
    ["Portable apps", report.apps.bytes],
    ["Projects", report.projects.bytes],
    ["Original downloads", sum(report.clean)],
  ];
  const total = sum(report.clean) + report.apps.bytes + report.projects.bytes;
  return (
    <div className="storageMeter">
      <strong>{size(total)}</strong> in Hatch folders and eligible downloads
      <div className="usageTrack" aria-hidden="true">
        {groups.map(([key, bytes]) => (
          <span
            key={key}
            style={{ width: (total ? (bytes / total) * 100 : 0) + "%" }}
          />
        ))}
      </div>
      {groups.map(([key, bytes]) => (
        <div className="storageLegend" key={key}>
          <span />
          {key}
          <b>{size(bytes)}</b>
        </div>
      ))}
      {(report.apps.partial || report.projects.partial) && (
        <p>Some files were skipped. These sizes are estimates.</p>
      )}
    </div>
  );
}

function Largest({ data, run, busy }) {
  const folders = ["apps", "projects"]
    .flatMap((key) =>
      (data[key].largest || []).map(([bytes, name]) => ({
        bytes,
        name,
        projects: key === "projects",
      })),
    )
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 5);
  if (!folders.length) return null;
  return (
    <details className="largestFolders">
      <summary>Largest folders</summary>
      {folders.map(({ bytes, name, projects }) => (
        <button
          key={projects + name}
          disabled={busy}
          onClick={() =>
            run(() => invoke("inspect_folder", { name, projects }))
          }
        >
          <FolderOpen />
          <span>
            {name}
            <small>{projects ? "Projects" : "Apps"}</small>
          </span>
          <b>{size(bytes)}</b>
        </button>
      ))}
    </details>
  );
}

export default function Storage({ saved }) {
  const [data, setData] = useState(null),
    [review, select] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [notice, say] = useState("");
  const active = useRef(false);
  const [recent, remember] = useState(null);
  async function reconnect(old, path) {
    saved.changePrefs(path, saved.prefs(old), old);
    saved.dismissRemoval();
    try {
      moveMember(old, path);
      relocateSource(old, path);
    } catch {
      fail("Shortcut changed. Reconnect its update source in Installed apps.");
    }
    await saved.refresh();
  }
  function undo() {
    run(async () => {
      const original = await invoke("restore_saved_app", { path: recent.path });
      await reconnect(recent.path, original);
      remember(null);
      say(
        "The shortcut points to the original again. Both copies are still on your PC.",
      );
      await scan();
    });
  }
  async function run(task) {
    if (active.current) return;
    active.current = true;
    wait(true);
    fail("");
    say("");
    try {
      await task();
    } catch (e) {
      fail(String(e));
    } finally {
      active.current = false;
      wait(false);
    }
  }
  async function scan() {
    const report = await invoke("storage_report");
    if (!report?.apps || !report.projects)
      throw Error("Storage is unavailable. Try again.");
    setData(report);
  }
  const refresh = () =>
    run(async () => {
      select(null);
      await scan();
    });
  const appName = (path) =>
    saved.rows.find((a) => a.path === path)?.name || path.split("\\").pop();
  function choose(row, copy) {
    select({ ...row, copy });
    say("");
    fail("");
  }
  function confirm() {
    run(async () => {
      if (review.copy) {
        const path = await invoke("copy_saved_app", { path: review.path });
        remember({ path, name: appName(review.path) });
        await reconnect(review.path, path);
        say(
          "Library updated. Open the app to check your settings before removing the original.",
        );
      } else {
        await invoke("clean_download", {
          path: review.path,
          hash: review.hash,
        });
        say("Original download removed. The app is still in your Library.");
      }
      select(null);
      setData(null);
      await scan();
    });
  }
  const disabled = busy || saved.editing || !!saved.opening;
  return (
    <details
      className="storagePanel"
      onToggle={(e) => {
        if (e.currentTarget.open && !busy) refresh();
      }}
    >
      <summary>
        <HardDrive />
        Storage
      </summary>
      {notice && (
        <p role="status" className="storageNotice">
          <Check />
          {notice}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {recent && !review && saved.rows.some((a) => a.path === recent.path) && (
        <div className="storageFolders">
          <button
            className="primary"
            disabled={disabled}
            onClick={() => run(() => saved.launch(recent.path))}
          >
            Open {recent.name}
          </button>
          <button disabled={disabled} onClick={undo}>
            Use original again
          </button>
        </div>
      )}
      {review ? (
        <div className="storageReview">
          <button
            disabled={busy}
            onClick={() => {
              select(null);
              fail("");
            }}
          >
            <ArrowLeft />
            Back to storage
          </button>
          <h3>
            {review.copy
              ? "Copy " + appName(review.path) + " to Hatch?"
              : "Remove this original download?"}
          </h3>
          <code>{review.path}</code>
          <p>
            {review.copy
              ? "Close the app first. Hatch will copy " +
                review.files +
                (review.files === 1 ? " file (" : " files (") +
                size(review.bytes) +
                ") into Documents › Hatch › Apps and update the Library shortcut. The original folder stays in Downloads. Documents may sync to OneDrive."
              : "Check that the saved app works first. Only this " +
                size(review.bytes) +
                " file will be removed. Windows uses the Recycle Bin when available."}
          </p>
          <button
            className={review.copy ? "primary" : "storageRemove"}
            onClick={confirm}
            disabled={disabled}
          >
            {busy
              ? "Working…"
              : review.copy
                ? "Copy and update shortcut"
                : "Remove download"}
          </button>
        </div>
      ) : (
        <>
          {data && (
            <>
              <Meter report={data} />
              <Largest data={data} run={run} busy={busy} />
              <div className="storageFolders">
                <button
                  disabled={busy}
                  onClick={() =>
                    run(() => invoke("open_hatch_folder", { projects: false }))
                  }
                >
                  <FolderOpen />
                  Apps
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    run(() => invoke("open_hatch_folder", { projects: true }))
                  }
                >
                  <FolderOpen />
                  Projects
                </button>
              </div>
              <p>
                Documents › Hatch may sync with OneDrive. Apps installed by
                Windows and custom project folders aren’t counted.
              </p>
              {data.migrate.length > 0 && (
                <>
                  <h3>Protect apps in Downloads</h3>
                  <p>Keep using these apps even after you clear Downloads.</p>
                  {data.migrate.map((item) => (
                    <div className="storageItem" key={item.path}>
                      <span>
                        {appName(item.path)}
                        <small>{size(item.bytes)}</small>
                      </span>
                      <button
                        disabled={disabled}
                        onClick={() => choose(item, true)}
                      >
                        Copy to Hatch
                      </button>
                    </div>
                  ))}
                </>
              )}
              <h3>Original downloads</h3>
              {!data.clean.length ? (
                <p>No downloads eligible for cleanup.</p>
              ) : (
                <>
                  <p>
                    Hatch saved separate copies of these apps. Review the
                    originals before removing them.
                  </p>
                  {data.clean.map((item) => (
                    <div key={item.path} className="storageItem">
                      <span>
                        {item.name}
                        <small>{size(item.bytes)}</small>
                      </span>
                      <button
                        disabled={disabled}
                        onClick={() => choose(item, false)}
                      >
                        Review
                      </button>
                    </div>
                  ))}
                </>
              )}
            </>
          )}
          <button disabled={busy} onClick={refresh}>
            <RefreshCw />
            {busy ? "Checking storage…" : "Refresh storage"}
          </button>
        </>
      )}
    </details>
  );
}
