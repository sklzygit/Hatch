import { downloadRecovery } from "./diagnostics.js";
import { activity, recentDownloads, queueAction } from "./downloadActivity.js";
import "./downloads.css";
import React, {
  useEffect,
  createContext,
  useContext,
  useRef,
  useState,
} from "react";
import { Channel, invoke } from "@tauri-apps/api/core";
import { Download, CircleCheck, CircleAlert } from "lucide-react";
import DownloadedApp from "./DownloadedApp.jsx";

export { Download as DownloadIcon };
export function DownloadCentre({ discover, review }) {
  const { job, queue, setQueue, history, setHistory, show, inspection } =
    useContext(Downloads);
  return (
    <div className="library transfers">
      <div className="libraryTitle">
        <h1>Downloads</h1>
      </div>
      {!job && !history.length && (
        <div className="panel empty">
          <h2>No downloads yet</h2>
          <p>Find an app and choose a Windows download to get started.</p>
          <button className="primary" onClick={discover}>
            Explore Discover
          </button>
        </div>
      )}
      {job && (
        <>
          <section className="panel">
            <div className="transferRow">
              <div>
                <strong>{job.slug}</strong>
                <small>{job.file.name}</small>
              </div>
              <button className="primary" onClick={show}>
                {job.error
                  ? "Download stopped"
                  : inspection === "blocked"
                    ? "File check failed"
                    : job.path
                      ? "Review file"
                      : "View progress"}
              </button>
            </div>
            {!job.path && !job.error && (
              <>
                <progress
                  aria-label={progressLabel(job)}
                  max={job.file.size}
                  value={job.received}
                />
                <small>{progressLabel(job)}</small>
              </>
            )}
          </section>
          {queue.length > 0 && (
            <section>
              <h2>Up next</h2>
              <p>
                Finish reviewing the current download to start the next one.
                Keep Hatch open while files are waiting.
              </p>
              {queue.map((item, i) => (
                <div className="transferRow" key={i}>
                  <div>
                    <strong>{item.slug}</strong>
                    <small>{item.file.name}</small>
                  </div>
                  {i > 0 && (
                    <button
                      onClick={() =>
                        setQueue([item, ...queue.filter((x) => x !== item)])
                      }
                    >
                      Make next
                    </button>
                  )}
                  <button
                    onClick={() => setQueue(queue.filter((x) => x !== item))}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </section>
          )}
        </>
      )}
      {history.length > 0 && (
        <section>
          <div className="transferRow">
            <h2>Recent projects</h2>
            <button onClick={() => setHistory([])}>Clear history</button>
          </div>
          <p>
            Check GitHub again before downloading. Clearing history leaves your
            files on this PC.
          </p>
          {history.map((item) => (
            <div className="transferRow" key={item.slug}>
              <div>
                <strong>{item.slug}</strong>
                <small>
                  {item.status} · {new Date(item.time).toLocaleString()}
                </small>
              </div>
              <button onClick={() => review(item.slug)}>Check latest</button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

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

  const [queue, setQueue] = useState([]);
  const key = "hatch.downloads.v1";
  const [history, setHistory] = useState(() => {
    try {
      return recentDownloads(JSON.parse(localStorage.getItem(key)));
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      const items = activity(job, queue, history, inspection);
      if (items.length) localStorage.setItem(key, JSON.stringify(items));
      else localStorage.removeItem(key);
    } catch {
      /* Downloads still work with storage disabled. */
    }
  }, [job?.file, job?.path, job?.error, inspection, queue, history]);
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
  const navigateQueue = useRef(null);
  function start(request) {
    const action = queueAction(job, queue, request);
    if (action === "start") transfer(request);
    if (action === "add") setQueue([...queue, request]);
    if (action !== "start" && action !== "current" && navigateQueue.current)
      navigateQueue.current();
    else show();
  }
  function finish() {
    dialog.current.close();
    if (!job || active.current) return;
    setHistory(activity(job, [], history, inspection));
    setInspection(null);
    if (queue.length) {
      setQueue(queue.slice(1));
      transfer(queue[0]);
    } else setJob(null);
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
        queue,
        setQueue,
        history,
        setHistory,
        action: (request) => queueAction(job, queue, request),
        navigateQueue,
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
  openQueue,
}) {
  const { queue, job, dialog, transfer, cancel, finish, setInspection } =
    useContext(Downloads);
  const { navigateQueue } = useContext(Downloads);
  useEffect(() => {
    navigateQueue.current = openQueue;
    return () => {
      navigateQueue.current = null;
    };
  }, [openQueue, navigateQueue]);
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
          {queue.length > 0 && (
            <button
              disabled={busy}
              className="queueLink"
              onClick={() => {
                dialog.current.close();
                openQueue();
              }}
            >
              View queue ({queue.length} waiting)
            </button>
          )}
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
