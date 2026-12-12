import React, { useRef, useState } from "react";
import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import { ArrowRight, FolderOpen, GitBranch, Play } from "lucide-react";
import mascot from "./brand/mascot.png";

export function Clone({ dialog, finish }) {
  const [url, type] = useState(""),
    [parent, choose] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [lines, write] = useState([]);
  const log = useRef(null);
  const name = url
    .trim()
    .match(/^https:\/\/github\.com\/[a-zA-Z0-9-]+\/([a-zA-Z0-9_.-]+)\/?$/)?.[1]
    .replace(/\.git$/, "");
  const append = (line) => write((previous) => [...previous.slice(-50), line]);
  React.useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lines]);
  async function browse() {
    if (!isTauri()) {
      fail("Use the desktop app to choose a folder.");
      return;
    }
    try {
      const next = await invoke("choose");
      if (next) choose(next);
    } catch (e) {
      fail(String(e));
    }
  }
  async function clone() {
    if (!isTauri()) {
      fail("Cloning requires the Hatch desktop app.");
      return;
    }
    wait(true);
    fail("");
    write(["Connecting to GitHub..."]);
    let path;
    try {
      const output = new Channel();
      output.onmessage = (message) =>
        append(message.split("\r").filter(Boolean).pop() || "");
      path = await invoke("clone_github", {
        url: url.trim(),
        parent: parent.trim().replaceAll("/", "\\"),
        output,
      });
      append("Cloned to " + path + ". Scanning project...");
      const data = await invoke("scan", { path });
      finish(data);
      dialog.current.close();
      type("");
      write([]);
    } catch (e) {
      fail(
        (path
          ? "Saved to " + path + ". Open a supported subfolder if needed. "
          : "") + String(e),
      );
    } finally {
      wait(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="onboarding"
      aria-labelledby="clone-title"
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      onClose={() => {
        fail("");
        write([]);
      }}
    >
      <img src={mascot} alt="" />
      <small>GITHUB IMPORT</small>
      <h2 id="clone-title">Clone a project</h2>
      <p>
        Start with a public GitHub repository. Hatch checks the default branch
        without installing packages or running scripts.
      </p>
      <label htmlFor="repo">Repository URL</label>
      <div className="field">
        <GitBranch />
        <input
          id="repo"
          disabled={busy}
          value={url}
          placeholder="https://github.com/owner/repo"
          autoComplete="off"
          onChange={(e) => {
            type(e.target.value);
            fail("");
          }}
        />
      </div>
      <label htmlFor="parent">Parent folder</label>
      <div className="field">
        <input
          id="parent"
          disabled={busy}
          value={parent}
          placeholder="Choose a folder or paste its path"
          onChange={(e) => {
            choose(e.target.value);
            fail("");
          }}
        />
        <button onClick={browse} disabled={busy}>
          <FolderOpen />
          Browse
        </button>
      </div>
      {url && !name && (
        <p role="alert">
          Use the HTTPS repository root without credentials, branches or query
          parameters.
        </p>
      )}
      {name && parent.trim().replaceAll("/", "\\") && (
        <div className="target">
          New folder{" "}
          <code>
            {parent
              .trim()
              .replaceAll("/", "\\")
              .replace(/[\\/]+$/, "") +
              "\\" +
              name}
          </code>
        </div>
      )}
      {!!lines.length && (
        <pre ref={log} role="log">
          {lines.join("\n")}
        </pre>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="choices">
        {busy ? (
          <button
            onClick={async () => {
              try {
                await invoke("cancel_install");
              } catch (e) {
                fail(String(e));
              }
            }}
          >
            Stop clone
          </button>
        ) : (
          <>
            <button onClick={() => dialog.current.close()}>Cancel</button>
            <button
              className="primary"
              disabled={!name || !parent.trim().replaceAll("/", "\\")}
              onClick={clone}
            >
              Clone and scan
              <ArrowRight />
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}

export function Launch({ report }) {
  const dialog = useRef(null);
  const [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [started, mark] = useState(false);
  const script = report.launch;
  if (!script || report.steps.length > 0) return null;
  async function run() {
    wait(true);
    try {
      await invoke("start_project", {
        path: report.path,
        script: script.name,
        preview: script.body,
      });
      mark(true);
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <button
        className="primary run"
        onClick={() => {
          fail("");
          mark(false);
          dialog.current.showModal();
        }}
      >
        <Play />
        Review launch
      </button>
      <dialog ref={dialog} aria-labelledby="start-title">
        <small>PROJECT SCRIPT</small>
        <h2 id="start-title">
          {started ? "Terminal opened" : "Run this project?"}
        </h2>
        <div className="location">{report.path}</div>
        <pre>
          npm --ignore-scripts run {script.name}
          {"\n\n"}
          {script.body}
        </pre>
        <p>
          {started
            ? "Check the new terminal for output. Press Ctrl+C there to stop the process."
            : "Only continue if you trust this code and its dependencies. The selected script runs with your permissions in a separate terminal. npm skips pre and post scripts."}
        </p>
        {error && <p role="alert">{error}</p>}
        <div className="choices">
          <button onClick={() => dialog.current.close()}>
            {started ? "Close" : "Cancel"}
          </button>
          {!started && (
            <button className="primary" disabled={busy} onClick={run}>
              Run in terminal
            </button>
          )}
        </div>
      </dialog>
    </>
  );
}
