import React, { useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export default function GitSetup({ running, setRunning, ready, slug }) {
  const [stopped, stop] = useState(false);
  const [error, fail] = useState("");
  async function check(install) {
    stop(false);
    setRunning(true);
    fail("");
    try {
      if (install) await invoke("install_git");
      if ((await invoke("git_available")) === true) ready();
      else
        fail(
          "Git wasn’t found. Finish the installer or restart Hatch and check again.",
        );
    } catch (e) {
      stop(String(e).includes("Operation cancelled"));
      fail(String(e));
    } finally {
      setRunning(false);
    }
  }
  return (
    <section className="repo simpleDownload" aria-label="Git setup">
      <small>{slug}</small>
      <h3>{running ? "Checking Git…" : "Install Git for Windows?"}</h3>
      {running ? (
        <>
          <progress aria-label="Setting up Git" />
          <p role="status">
            Check for a Windows prompt. When Git is ready, you can continue
            here.
          </p>
          <button
            onClick={() =>
              invoke("cancel_install").catch((e) => fail(String(e)))
            }
          >
            Stop setup
          </button>
        </>
      ) : (
        <>
          <p>
            Hatch needs Git to copy this project. You don’t need a GitHub
            account.
          </p>
          <p>
            WinGet will install Git on this PC. Windows may ask for
            administrator access.
          </p>
          {error && (
            <p role="alert">
              {stopped
                ? "Setup stopped. The Windows installer may still be open. Check again when it finishes."
                : "Hatch couldn’t confirm Git is ready. You can install it manually, then check again."}
            </p>
          )}
          <div className="actions">
            <button className="primary" onClick={() => check(true)}>
              {error ? "Retry installation" : "Install Git"}
            </button>
            <button onClick={() => check(false)}>Check again</button>
          </div>
          <button
            onClick={() =>
              invoke("git_download_page").catch((e) => fail(String(e)))
            }
          >
            Get Git from git-scm.com
          </button>
          <details>
            <summary>Setup details</summary>
            <p>
              Finish later saves the repository name on this PC until you import
              it, replace it or choose Forget. WinGet package Git.Git. Stopping
              setup may leave the Windows installer running.
            </p>
            {error && <pre>{error}</pre>}
          </details>
        </>
      )}
    </section>
  );
}
