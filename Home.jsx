import React, { useEffect, useState } from "react";
import { isTauri, invoke } from "@tauri-apps/api/core";
import { GitBranch, FolderOpen, ArrowRight, Bell } from "lucide-react";
import mascot from "./brand/symbol.svg";
import { repoSlug, suggestedProject, hatchVersion } from "./diagnostics.js";
import { newerRelease } from "./projects.js";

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

export function Updates({ notifyUpdate }) {
  const [auto, toggle] = useState(localStorage.checkUpdates === "yes");
  const [message, say] = useState(""),
    [latest, set] = useState(localStorage.lastUpdateTag || "");
  const [busy, wait] = useState(false);
  const available = newerRelease(hatchVersion, latest);
  useEffect(() => {
    notifyUpdate?.(available);
  }, [available, notifyUpdate]);
  async function check() {
    wait(true);
    try {
      const r = await fetch(
        "https://api.github.com/repos/sklzygit/Hatch/releases/latest",
        {
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.timeout(9000),
        },
      );
      if (!r.ok) throw Error();
      const data = await r.json();
      if (
        data.draft ||
        data.prerelease ||
        !/^v?\d+\.\d+\.\d+$/.test(data.tag_name)
      )
        throw Error();
      localStorage.lastUpdateTag = data.tag_name;
      localStorage.lastUpdateCheck = String(Date.now());
      set(data.tag_name);
      say(
        newerRelease(hatchVersion, data.tag_name)
          ? "A new version is available."
          : "Hatch is up to date.",
      );
    } catch {
      say("Could not reach GitHub or verify the release. Try again later.");
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (
      auto &&
      Date.now() - Number(localStorage.lastUpdateCheck || 0) > 86400000
    )
      check();
  }, [auto]);
  return (
    <details className="updates" open={available || undefined}>
      <summary>
        <Bell />
        {available ? "Hatch " + latest + " available" : "Hatch updates"}
      </summary>
      <p>Hatch checks GitHub for new versions. You choose when to download.</p>
      <label className="rememberLaunch">
        <input
          type="checkbox"
          checked={auto}
          onChange={(e) => {
            toggle(e.target.checked);
            localStorage.checkUpdates = e.target.checked ? "yes" : "no";
          }}
        />
        Check once a day when Hatch opens
      </label>
      <div className="actions">
        <button disabled={busy} onClick={check}>
          {busy ? "Checking..." : "Check now"}
        </button>
        {available && (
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
      {message && <p role="status">{message}</p>}
    </details>
  );
}
