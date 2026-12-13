import React, { useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { quickKey } from "./projects.js";
import { RefreshCw } from "lucide-react";

const normalize = (path) =>
  path.replaceAll("/", "\\").replace(/\\+$/, "").toLowerCase();
const within = (path, root) =>
  normalize(path) === normalize(root) ||
  normalize(path).startsWith(normalize(root) + "\\");

export default function ProjectUpdates({
  project,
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
      if (!previous) inspect(data);
      else {
        review(data);
        if (data.status === "updated") {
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
        }
      }
    } catch (e) {
      fail(String(e));
    } finally {
      wait("");
    }
  }
  const status = plan?.status;
  return (
    <>
      <button
        className="projectCheck"
        disabled={disabled}
        onClick={() => {
          inspect(null);
          review(null);
          dialog.current.showModal();
          check();
        }}
      >
        <RefreshCw />
        Check for updates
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
            {running && (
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
            <button
              className="primary"
              disabled={running}
              onClick={() => check(info)}
            >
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
            <p>
              This updates the whole repository to {plan.target.slice(0, 8)},
              including other project folders inside it. One-click starts will
              need approval again. Hatch won't install dependencies or run the
              project.
            </p>
            {!error && (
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
        {status === "updated" && (
          <>
            <p role="status">
              Project updated. Scan the new files to check for setup changes.
            </p>
            <button
              className="primary"
              onClick={() => {
                dialog.current.close();
                open(project.path, true);
              }}
            >
              Scan updated project
            </button>
          </>
        )}
        <button disabled={!!busy} onClick={() => dialog.current.close()}>
          Close
        </button>
      </dialog>
    </>
  );
}
