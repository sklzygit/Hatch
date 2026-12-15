import { RefreshCw, Link2 } from "lucide-react";
import React, { useState, useRef, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { catalogue } from "./discover.js";
import { suggestedProgram } from "./releases.js";
import { pendingSource } from "./installSource.js";
import { repoSlug } from "./diagnostics.js";
import { ReleaseChoice } from "./Onboarding.jsx";
import {
  sourceFor,
  saveSource,
  validVersion,
  checkRelease,
  compareVersions,
} from "./appUpdates.js";

export default function AppUpdates({
  path,
  name,
  suggestion,
  installedVersion,
  disabled,
  onLinked,
  onStatus,
  compact = false,
  ref,
}) {
  const dialog = useRef(null);
  const [link, setLink] = useState(() => sourceFor(path));
  const [url, type] = useState(""),
    [version, record] = useState(""),
    [auto, toggle] = useState(false);
  const [editing, edit] = useState(false),
    [result, show] = useState(null),
    [error, fail] = useState(link?.failure || "");
  const [checking, wait] = useState(false);
  const busy = checking;
  const slug = repoSlug(url);
  const latest = result?.tag || link?.latest;
  const status = latest
    ? compareVersions(link.version, latest)
    : "Ready to check";
  const state = !link
    ? "unlinked"
    : error
      ? "failed"
      : latest
        ? status
        : "unchecked";
  const publish = () => onStatus?.("app:" + path, state);
  useEffect(() => {
    if (!checking && !dialog.current?.open) publish();
  }, [checking, state, path, onStatus]);
  function persist(next) {
    saveSource(path, next);
    setLink(next);
  }
  function configure() {
    const known =
      pendingSource(path) ||
      catalogue.find((app) => suggestedProgram([path], app.slug));
    type(
      link
        ? "https://github.com/" + link.slug
        : known
          ? "https://github.com/" + known.slug
          : suggestion
            ? "https://github.com/" + suggestion.slug
            : "",
    );
    record(
      link?.version || (validVersion(installedVersion) ? installedVersion : ""),
    );
    toggle(!!link?.auto);
    edit(true);
    if (!link) fail("");
  }
  function open() {
    if (link) edit(false);
    else configure();
    dialog.current.showModal();
  }
  async function check(source) {
    wait(true);
    fail("");
    show(null);
    try {
      const attempted = Date.now();
      persist({ ...source, attempted });
      const arch = await invoke("host_arch").catch(() => null);
      const data = await checkRelease(source.slug, arch);
      const current = sourceFor(path);
      if (source.slug !== current?.slug || current.version !== source.version)
        return;
      persist({
        ...current,
        latest: data.tag,
        failure: null,
        checked: Date.now(),
      });
      show(data);
      return compareVersions(source.version, data.tag);
    } catch (e) {
      const reason =
        e instanceof Error && e.name === "Error"
          ? e.message
          : "Could not check GitHub. Check your connection and retry.";
      fail(reason);
      const current = sourceFor(path);
      if (current?.slug === source.slug && current.version === source.version)
        persist({ ...current, failure: reason });
    } finally {
      wait(false);
    }
  }
  React.useImperativeHandle(ref, () => ({ check: () => link && check(link) }));
  useEffect(() => {
    if (
      !ref &&
      !compact &&
      link?.auto &&
      (!link.attempted || Date.now() - link.attempted >= 86400000)
    )
      check(link);
  }, []);
  function submit(event) {
    event.preventDefault();
    if (!slug || !validVersion(version.trim())) return;
    try {
      const next = {
        ...(slug === link?.slug ? link : {}),
        slug,
        version: version.trim(),
        auto,
      };
      persist(next);
      show(null);
      edit(false);
      fail(next.failure || "");
      onLinked?.();
    } catch {
      fail("Could not save this link on this PC.");
    }
  }
  return (
    <div className="appUpdates">
      {link && !compact && (
        <small>
          {link.slug} / {link.version}
        </small>
      )}
      <button
        className={compact ? "projectCheck" : undefined}
        disabled={disabled || checking}
        onClick={open}
      >
        {compact && (link ? <RefreshCw /> : <Link2 />)}
        {onStatus
          ? checking
            ? "Checking…"
            : !link
              ? "Set up checks"
              : error
                ? "Review problem"
                : status === "Update available"
                  ? "Review update"
                  : latest
                    ? "Details"
                    : "Check for updates"
          : !link
            ? "Link GitHub repo"
            : checking
              ? "Checking GitHub..."
              : error
                ? "Check failed"
                : latest
                  ? status + " / " + latest
                  : "Check for updates"}
      </button>
      <dialog
        ref={dialog}
        onClose={publish}
        className="releaseReview"
        aria-label={"Updates for " + name}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <small>APP UPDATES</small>
        <h2>Updates for {name}</h2>
        <details>
          <summary>App location</summary>
          <small>{path}</small>
        </details>
        {error && <p role="alert">{error}</p>}
        {editing ? (
          <form onSubmit={submit}>
            <label>
              Public GitHub repository
              <input
                placeholder="https://github.com/owner/repo"
                value={url}
                onChange={(e) => type(e.target.value)}
              />
            </label>
            <label>
              Installed version
              <input
                placeholder="e.g. 1.2.3"
                maxLength={100}
                value={version}
                onChange={(e) => record(e.target.value)}
              />
            </label>
            <p>
              Check the app's About screen.{" "}
              {suggestion &&
                slug === suggestion.slug &&
                "The download was " + suggestion.tag + ". "}
              Only enter a version you've installed.
            </p>
            {url && !slug && (
              <p role="alert">Use the main GitHub repository URL.</p>
            )}
            {version && !validVersion(version.trim()) && (
              <p role="alert">Enter a version like 1.2.3 or v2.0-beta.</p>
            )}
            <label>
              <input
                type="checkbox"
                checked={auto}
                onChange={(e) => toggle(e.target.checked)}
              />{" "}
              Check once a day when I open Installed apps
            </label>
            <p>
              Checks contact GitHub for this repository. Your file path and
              installed version stay on this PC.
            </p>
            <div className="actions">
              <button
                className="primary"
                disabled={!slug || !validVersion(version.trim())}
              >
                Save tracking
              </button>
              {link && (
                <button
                  type="button"
                  onClick={() => {
                    persist(null);
                    if (ref) onLinked();
                    show(null);
                    fail("");
                    dialog.current.close();
                  }}
                >
                  Unlink repository
                </button>
              )}
            </div>
          </form>
        ) : (
          link && (
            <>
              <p>{link.slug}</p>
              <strong>
                {checking
                  ? "Checking GitHub..."
                  : error
                    ? "Check failed"
                    : status}
              </strong>
              <p>
                Installed {link.version}
                {latest && " / Latest known " + latest}
              </p>
              {link.checked && (
                <small>
                  Last checked {new Date(link.checked).toLocaleString()}
                </small>
              )}
              <div className="actions">
                <button
                  disabled={busy}
                  className="primary"
                  onClick={() => check(link)}
                >
                  Check GitHub now
                </button>
                <button disabled={busy} onClick={configure}>
                  Edit tracking
                </button>
              </div>
              {latest &&
                !result &&
                !error &&
                !checking &&
                status === "Update available" && (
                  <p>
                    Check GitHub now to load the latest release notes and
                    download options.
                  </p>
                )}
              {result && (
                <>
                  {result.notes && (
                    <details>
                      <summary>Release notes for {result.tag}</summary>
                      <pre>{result.notes}</pre>
                    </details>
                  )}
                  {["Update available", "Compare manually"].includes(
                    status,
                  ) && (
                    <>
                      <p>
                        Review the release before updating. Downloads go into a
                        separate folder. After installing, use Edit tracking to
                        confirm the new version.
                      </p>
                      <ReleaseChoice
                        slug={link.slug}
                        plan={result.plan}
                        dialog={dialog}
                      />
                    </>
                  )}
                </>
              )}
            </>
          )
        )}
        <button disabled={busy} onClick={() => dialog.current.close()}>
          {editing ? "Cancel" : "Close"}
        </button>
      </dialog>
    </div>
  );
}
