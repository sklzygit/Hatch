import React, { useEffect, useState } from "react";
import { isTauri, invoke } from "@tauri-apps/api/core";
import { GitBranch, FolderOpen, ArrowRight, Bell } from "lucide-react";
import mascot from "./brand/symbol.svg";
import { repoSlug, suggestedProject, hatchVersion } from "./diagnostics.js";
import { newerRelease } from "./projects.js";
import { watchReleases, retryAt } from "./updateSchedule.js";

export function Welcome({
  check,
  open,
  find,
  sample,
  busy,
  draft,
  forget,
  resume,
}) {
  const [link, type] = useState("");
  const [error, fail] = useState(false);
  const suggestion = suggestedProject(link);
  function submit(e) {
    e.preventDefault();
    const slug = repoSlug(link);
    if (!slug) {
      fail(true);
      e.currentTarget.elements.link.focus();
      return;
    }
    check(slug);
  }
  return (
    <div className="welcome">
      <img width="82" src={mascot} alt="" />
      <h1>What would you like to open?</h1>
      <p>Paste a GitHub link to find out if there’s a Windows app.</p>
      <form className="welcomeLink" onSubmit={submit}>
        <GitBranch />
        <input
          name="link"
          aria-label="GitHub link"
          aria-invalid={error}
          aria-describedby="linkHint"
          placeholder="https://github.com/owner/project"
          value={link}
          autoComplete="off"
          spellCheck={false}
          disabled={busy}
          onChange={(e) => {
            type(e.target.value);
            fail(false);
          }}
        />
        <button className="primary" disabled={busy}>
          Check link <ArrowRight />
        </button>
      </form>
      <div id="linkHint" role="status">
        {suggestion ? (
          <button
            disabled={busy}
            onClick={() => {
              fail(false);
              type("https://github.com/" + suggestion);
              check(suggestion);
            }}
          >
            Check the latest release of {suggestion} <ArrowRight />
          </button>
        ) : error ? (
          "Use the project’s main link, like https://github.com/owner/project."
        ) : (
          "No account needed. Nothing downloads until you choose."
        )}
      </div>
      {draft && (
        <div className="actions">
          <strong>{draft}</strong>
          <button onClick={resume} disabled={busy}>
            Resume import <ArrowRight />
          </button>
          <button disabled={busy} onClick={forget}>
            Forget
          </button>
        </div>
      )}
      <div className="welcomeActions">
        <button disabled={busy} onClick={() => open()}>
          <FolderOpen />
          Open a folder
        </button>
        <button disabled={busy} onClick={find}>
          Find installed apps <ArrowRight />
        </button>
      </div>
      <div className="learn">
        New to GitHub?{" "}
        <button disabled={busy} onClick={sample}>
          Try an example <ArrowRight />
        </button>
      </div>
    </div>
  );
}

export function Updates(props) {
  if (import.meta.env.VITE_HATCH_STORE === "1") {
    return (
      <details className="updates">
        <summary><Bell /> Hatch updates</summary>
        <p>Microsoft Store manages this copy. Open the Store and check for updates in Library.</p>
      </details>
    );
  }
  return <GitHubUpdates {...props} />;
}

function GitHubUpdates({ notifyUpdate, blocked }) {
  const [auto, toggle] = useState(
    localStorage.checkUpdates !== "no" && isTauri(),
  );
  const [message, say] = useState(""),
    [latest, set] = useState(localStorage.lastUpdateTag || "");
  const [busy, wait] = useState(false);
  const [ready, setReady] = useState("");
  const [portable, setPortable] = useState(false);
  const active = React.useRef(false);
  const retry = React.useRef(0);
  const staged = React.useRef("");
  async function restart() {
    if (blocked || busy || active.current) return;
    active.current = true;
    wait(true);
    say("Restarting Hatch…");
    try {
      await invoke("install_hatch_update", { version: ready });
    } catch (e) {
      say(String(e));
    } finally {
      active.current = false;
      wait(false);
    }
  }
  const available = newerRelease(hatchVersion, latest);
  useEffect(() => {
    notifyUpdate?.(ready || available);
  }, [available, ready, notifyUpdate]);
  async function check(automatic = false) {
    if (active.current) return;
    if (Date.now() < retry.current) {
      if (!automatic) say("GitHub is busy. Try again later.");
      return;
    }
    active.current = true;
    if (!staged.current) say("Checking for updates…");
    wait(true);
    try {
      const r = await fetch(
        "https://api.github.com/repos/sklzygit/Hatch/releases/latest",
        {
          credentials: "omit",
          cache: "no-cache",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.timeout(9000),
        },
      );
      if (r.status === 429 || r.status === 403)
        retry.current = retryAt(r.headers);
      if (!r.ok) throw Error();
      const data = await r.json();
      if (
        data.draft ||
        data.prerelease ||
        !/^v?\d+\.\d+\.\d+$/.test(data.tag_name)
      )
        throw Error();
      if (automatic && localStorage.checkUpdates === "no") return;
      const version = data.tag_name.replace(/^v/, "");
      if (staged.current === version) return;
      if (staged.current) {
        staged.current = "";
        setReady("");
      }
      localStorage.lastUpdateTag = data.tag_name;

      set(data.tag_name);
      if (isTauri() && newerRelease(hatchVersion, data.tag_name)) {
        say("Downloading and verifying Hatch " + version + "…");
        try {
          if (await invoke("prepare_hatch_update", { version })) {
            staged.current = version;
            setReady(version);
            say("Update verified. Restart when you’re ready.");
          } else {
            setPortable(true);
            say("Use the portable ZIP to update this copy.");
          }
        } catch (e) {
          say(String(e));
        }
        return;
      }
      say(
        newerRelease(hatchVersion, data.tag_name)
          ? "A new version is available."
          : "Hatch is up to date.",
      );
    } catch {
      if (!staged.current)
        say("Could not reach GitHub or verify the release. Try again later.");
    } finally {
      active.current = false;
      wait(false);
    }
  }
  useEffect(() => {
    if (auto) return watchReleases(() => check(true));
  }, [auto]);
  return (
    <details className="updates" open={available || undefined}>
      <summary>
        <Bell />
        {available ? "Hatch " + latest + " available" : "Hatch updates"}
      </summary>
      <p>
        Installed copies download verified updates from GitHub. You choose when
        to restart.
      </p>
      <label className="rememberLaunch">
        <input
          type="checkbox"
          checked={auto}
          onChange={(e) => {
            toggle(e.target.checked);
            localStorage.checkUpdates = e.target.checked ? "yes" : "no";
          }}
        />
        Automatically check for and download updates
      </label>
      <div className="actions">
        {ready ? (
          <button
            className="primary"
            disabled={busy || blocked}
            onClick={restart}
          >
            Restart to update
          </button>
        ) : (
          <button disabled={busy} onClick={() => check()}>
            {busy ? "Checking..." : "Check now"}
          </button>
        )}
        {available && (portable || !isTauri()) && (
          <button
            onClick={() =>
              isTauri()
                ? invoke("open_releases").catch(() =>
                    say("Visit github.com/sklzygit/Hatch/releases"),
                  )
                : window.open(
                    "https://github.com/sklzygit/Hatch/releases/latest",
                    "_blank",
                    "noopener,noreferrer",
                  )
            }
          >
            View release
          </button>
        )}
      </div>
      {message && (
        <p role="status">
          {ready && blocked
            ? "Finish active tasks and stop running projects before updating."
            : message}
        </p>
      )}
    </details>
  );
}
