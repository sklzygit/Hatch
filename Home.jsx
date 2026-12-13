import React, { useEffect, useState } from "react";
import { isTauri, invoke } from "@tauri-apps/api/core";
import { GitBranch, FolderOpen, ArrowRight, Bell } from "lucide-react";
import mascot from "./brand/symbol.svg";
import { hatchVersion } from "./diagnostics.js";
import { newerRelease } from "./projects.js";

export function Welcome({ clone, open, sample, busy }) {
  return (
    <div className="welcome">
      <div className="welcomeHero">
        <div>
          <h1>What would you like to open?</h1>
          <p>Hatch will guide you through setup.</p>
        </div>
        <img src={mascot} alt="" />
      </div>
      <div className="welcomeActions">
        <button className="panel" disabled={busy} onClick={clone}>
          <GitBranch />
          <strong>Import from GitHub</strong>
          <span>Paste a link to a public project.</span>
          <ArrowRight />
        </button>
        <button className="panel" disabled={busy} onClick={() => open()}>
          <FolderOpen />
          <strong>Open a folder</strong>
          <span>Use a project on this PC.</span>
          <ArrowRight />
        </button>
      </div>
      <p>Hatch asks before installing or running code.</p>
      <button className="practiceLink" onClick={sample}>
        Try a sample <ArrowRight />
      </button>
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
      say("Latest public release: " + data.tag_name);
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
        {available ? "Hatch " + latest + " available" : "Updates"}
      </summary>
      <p>
        Hatch {hatchVersion}. Checks contact GitHub. No automatic downloads.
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
        Check daily when Hatch opens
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
      <p role="status">{message}</p>
    </details>
  );
}
