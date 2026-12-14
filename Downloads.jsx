import { downloadRecovery } from "./diagnostics.js";
import React, { createContext, useContext, useRef, useState } from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import { Download, CircleCheck, CircleAlert } from "lucide-react";
import DownloadedApp from "./DownloadedApp.jsx";

export const Downloads = createContext(null);

export function DownloadStatus() {
  const { job, show, inspection } = useContext(Downloads);
  if (!job) return null;
  const Icon =
    job.error || inspection === "blocked"
      ? CircleAlert
      : job.path && !inspection
        ? CircleCheck
        : Download;
  const label =
    inspection === "blocked"
      ? "File check failed"
      : inspection === "checking"
        ? "Checking publisher…"
        : job.path
          ? "Download ready"
          : job.error
            ? "Download stopped"
            : progressLabel(job);
  return (
    <button
      className="downloadStatus"
      onClick={show}
      title={job.slug}
      aria-label={label}
    >
      <Icon />
      <span role="status" aria-live={job.path || job.error ? "polite" : "off"}>
        {label}
      </span>
    </button>
  );
}

function progressLabel({ received, file }) {
  return received >= file.size
    ? "Checking file…"
    : "Downloading " + Math.floor((received / file.size) * 100) + "%";
}

export function DownloadProvider({ children }) {
  const [job, setJob] = useState(null);
  const [inspection, setInspection] = useState(null);
  const dialog = useRef(null);

  const active = useRef(null);

  async function transfer({ file, slug, tag, terminal, setup }) {
    if (active.current) return;
    const task = { file, slug, tag, terminal, setup, received: 0 };
    active.current = task;
    setJob(task);
    try {
      const progress = new Channel();
      progress.onmessage = (received) => {
        if (active.current === task) setJob((prev) => ({ ...prev, received }));
      };
      const path = await invoke("save_release", {
        slug,
        tag,
        file: file.name,
        size: file.size,
        digest: file.digest,
        progress,
      });
      setJob({ ...task, path });
    } catch (e) {
      setJob({ ...task, error: String(e) || "Download failed." });
    } finally {
      active.current = null;
    }
  }
  function show() {
    dialog.current.showModal();
  }
  function start(request) {
    if (!job) transfer(request);
    show();
  }
  function finish() {
    dialog.current.close();
    setJob(null);
  }
  async function cancel() {
    const task = active.current;
    if (!task) return;
    try {
      await invoke("cancel_download");
    } catch (e) {
      if (task === active.current)
        setJob((prev) => ({ ...prev, cancelError: String(e) }));
    }
  }
  return (
    <Downloads.Provider
      value={{
        job,
        start,
        show,
        dialog,
        transfer,
        cancel,
        finish,
        inspection,
        setInspection,
      }}
    >
      {children}
    </Downloads.Provider>
  );
}
export function DownloadDialog({
  savedApps,
  openApps,
  openLibrary,
  checkRelease,
}) {
  const { job, dialog, transfer, cancel, finish, setInspection } =
    useContext(Downloads);
  const recovery = job?.error ? downloadRecovery(job.error) : null;
  const [busy, setBusy] = useState(false);
  return (
    <dialog
      ref={dialog}
      className="downloadDialog"
      aria-label="Download"
      onCancel={(e) => {
        if (busy) e.preventDefault();
      }}
    >
      {job && (
        <>
          <small>
            {job.slug} · {job.tag}
          </small>
          {job.path ? (
            <DownloadedApp
              key={job.path}
              finish={finish}
              setInspection={setInspection}
              savedApps={savedApps}
              openLibrary={(path) => {
                finish();
                openLibrary(path);
              }}
              path={job.path}
              file={job.file}
              slug={job.slug}
              tag={job.tag}
              terminal={job.terminal}
              openApps={
                job.setup
                  ? (source) => {
                      finish();
                      openApps(source);
                    }
                  : undefined
              }
              busy={busy}
              setBusy={setBusy}
            />
          ) : job.error ? (
            <>
              <h3 role="alert">{recovery.title}</h3>
              <p>{recovery.message}</p>
              {recovery.action === "review" ? (
                <button
                  className="primary"
                  onClick={() => {
                    finish();
                    checkRelease(job.slug);
                  }}
                >
                  Check latest release
                </button>
              ) : (
                <button className="primary" onClick={() => transfer(job)}>
                  Retry download
                </button>
              )}
              {job.error !== recovery.title && (
                <details className="setupInfo">
                  <summary>Technical details</summary>
                  <pre>{job.error}</pre>
                </details>
              )}
            </>
          ) : (
            <>
              <h3>{progressLabel(job)}</h3>
              <progress
                aria-label="Download progress"
                max={job.file.size}
                value={job.received}
              />
              <p>
                Keep Hatch open or hide it in the tray while the file downloads.
              </p>
              {job.cancelError && <p role="alert">{job.cancelError}</p>}
              <div className="choices">
                <button onClick={cancel}>Cancel download</button>
                <button
                  className="primary"
                  onClick={() => dialog.current.close()}
                >
                  Continue in background
                </button>
              </div>
            </>
          )}
          {job.error && (
            <div className="choices">
              <button disabled={busy} onClick={finish}>
                Close
              </button>
            </div>
          )}
        </>
      )}
    </dialog>
  );
}
