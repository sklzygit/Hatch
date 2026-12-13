import React, { useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { quickKey, record } from "./projects.js";
import { RefreshCw } from "lucide-react";

const normalize = (path) =>
  path.replaceAll("/", "\\").replace(/\\+$/, "").toLowerCase();
const within = (path, root) =>
  normalize(path) === normalize(root) ||
  normalize(path).startsWith(normalize(root) + "\\");

export default function ProjectUpdates({
  project,
  ref,
  invalidate,
  projects,
  sessions,
  save,
  disabled,
  open,
}) {
  const dialog = useRef(null);
  const [info, inspect] = useState(null),
    [plan, review] = useState(null);
  const [busy, wait] = useState(""),
    [error, fail] = useState("");
  const running =
    info &&
    sessions.some((s) => s.status === "Running" && within(s.path, info.root));
  async function check(previous = null, approval = null) {
    wait(
      !previous
        ? "Reading local Git history..."
        : approval
          ? "Updating project..."
          : "Checking GitHub...",
    );
    fail("");
    try {
      const data = await invoke("project_update", {
        path: project.path,
        previous,
        approval,
      });
      if (!previous) {
        inspect(data);
        return data;
      } else {
        review(data);
        if (data.status === "updated") {
          invalidate?.(previous.root, project.path);
          const next = projects.map((p) => {
            if (!within(p.path, previous.root)) return p;
            localStorage.removeItem(quickKey(p.path));
            return {
              ...p,
              issues: undefined,
              scanned: undefined,
              runnable: false,
            };
          });
          save(next);
          wait("Checking the updated project…");
          let scan;
          try {
            scan = await invoke("scan", { path: project.path });
          } catch {
            review({ ...data, scanFailed: true });
            return;
          }
          const [fresh] = record(next, scan);
          save(next.map((p) => (p.path === project.path ? fresh : p)));
          review({
            ...data,
            checked: true,
            needsSetup:
              fresh.issues > 0 ||
              fresh.incomplete ||
              scan.checks.some((c) => !c.ok),
          });
        }
      }
      return data;
    } catch (e) {
      fail(String(e));
    } finally {
      wait("");
    }
  }
  function reset() {
    inspect(null);
    review(null);
    fail("");
  }
  React.useImperativeHandle(ref, () => ({
    async check(cache, stopped) {
      reset();
      const local = await check();
      if (!local || stopped()) return;
      const key = JSON.stringify(local);
      if (cache.has(key)) review(cache.get(key));
      else {
        const result = await check(local);
        if (result) cache.set(key, result);
      }
      return cache.get(key)?.status;
    },
    invalidate(root) {
      if (within(project.path, root)) reset();
    },
  }));
  const status = plan?.status;
  const blocked = !!plan?.local?.length;
  return (
    <>
      <button
        className="projectCheck"
        disabled={disabled}
        onClick={() => {
          dialog.current.showModal();
          if (ref && plan && !error) return;
          reset();
          check();
        }}
      >
        <RefreshCw />
        {(ref &&
          (busy ||
            (error
              ? "Retry check"
              : status === "available" && blocked
                ? "Update paused"
                : {
                    available: "Review update",
                    updated: "Updated",
                    current: "Up to date",
                    diverged: "Review changes",
                    ahead: "Local commits",
                  }[status]))) ||
          "Check for updates"}
      </button>
      <dialog
        className="gitReview"
        aria-label="Project updates"
        ref={dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <small>PROJECT UPDATES</small>
        <h2>{project.name} on GitHub</h2>
        {info && (
          <>
            <p>
              {info.slug} / {info.branch}
            </p>
            <small>{info.root}</small>
            {status !== "updated" && (
              <p>Current commit {info.head.slice(0, 8)}</p>
            )}
            {running && status === "available" && (
              <p role="alert">
                Stop running projects in this folder before updating.
              </p>
            )}
          </>
        )}
        {busy && <p role="status">{busy}</p>}
        {error && <p role="alert">{error}</p>}
        {!busy && !error && info && !plan && (
          <>
            <p>
              Check this branch on GitHub for changes. This refreshes Git
              history without changing your project files.
            </p>
            <button className="primary" onClick={() => check(info)}>
              Check GitHub now
            </button>
          </>
        )}
        {status === "current" && <p>Your project is up to date.</p>}
        {status === "ahead" && (
          <p>
            You have local commits and no incoming changes. Nothing was
            uploaded.
          </p>
        )}
        {status === "diverged" && (
          <p>
            Both copies have new commits. Use your Git client to combine them.
            Hatch left your files alone.
          </p>
        )}
        {blocked && (
          <div role="status">
            <p>
              {status === "available"
                ? "Update paused. You have local changes. Save them in Git or move new files outside this folder, then check again."
                : "You also have local changes. Hatch left them untouched."}
            </p>
            <details>
              <summary>Local changes</summary>
              <pre>
                {plan.local.slice(0, 15).join("\n")}
                {plan.local.length > 15 ? "\n…" : ""}
              </pre>
            </details>
            {status === "available" && (
              <button
                disabled={!!busy}
                onClick={() => {
                  inspect(null);
                  review(null);
                  check();
                }}
              >
                Check again
              </button>
            )}
          </div>
        )}
        {status === "available" && (
          <>
            <h3>
              {plan.count} incoming {plan.count === "1" ? "commit" : "commits"}
            </h3>
            {Number(plan.count) > 10 && (
              <small>Showing the 10 most recent commits</small>
            )}
            <pre>{plan.commits}</pre>
            <details>
              <summary>Changed files (up to 15)</summary>
              <pre>{plan.files || "No file changes"}</pre>
            </details>
            {!blocked && (
              <p>
                This updates the whole repository to {plan.target.slice(0, 8)},
                including other project folders inside it. One-click starts will
                need approval again. Hatch won't install dependencies or run the
                project.
              </p>
            )}
            {!blocked && !error && (
              <button
                className="primary"
                disabled={!!busy || running}
                onClick={() => check(info, plan)}
              >
                Update project
              </button>
            )}
          </>
        )}
        {status === "updated" && !busy && (
          <>
            <p role="status">
              {plan.scanFailed
                ? "Project updated, but Hatch couldn’t check the new files. Try scanning again."
                : plan.needsSetup
                  ? "Project updated. Review setup before launching."
                  : "Project updated. Setup checks passed."}
            </p>
            <button
              className="primary"
              onClick={() => {
                dialog.current.close();
                open(project.path, true);
              }}
            >
              {plan.checked
                ? plan.needsSetup
                  ? "Review setup"
                  : "View project"
                : "Retry scan"}
            </button>
          </>
        )}
        {ref && status && !busy && !blocked && (
          <button
            onClick={() => {
              reset();
              check();
            }}
          >
            Check again
          </button>
        )}
        <button disabled={!!busy} onClick={() => dialog.current.close()}>
          Close
        </button>
      </dialog>
    </>
  );
}
