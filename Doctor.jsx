import React, { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  Stethoscope,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
} from "lucide-react";
import { nextStep } from "./setup.js";
import { doctorResult } from "./projects.js";

export default function Doctor({
  resources,
  Install,
  projects,
  open,
  apps,
  onChecked,
  apply,
}) {
  const [selected, select] = useState(projects[0]?.path || "");
  const [result, setResult] = useState(null);
  const [checking, setChecking] = useState(false);
  const [shortcuts, setShortcuts] = useState(null);
  const [error, fail] = useState("");
  const serial = useRef(0);
  async function check(path) {
    const n = ++serial.current;
    setChecking(true);
    if (path) {
      setResult(null);
      fail("");
    }
    setShortcuts(null);
    const [appCheck, scan] = await Promise.allSettled([
      invoke("check_shortcuts"),
      path ? invoke("scan", { path }) : null,
    ]);
    if (serial.current !== n) return;
    if (appCheck.status === "fulfilled" && Array.isArray(appCheck.value))
      setShortcuts(appCheck.value);
    else setShortcuts(false);
    if (scan.status === "rejected") fail(String(scan.reason));
    else if (scan.value) {
      onChecked(scan.value);
      setResult(scan.value);
    }
    setChecking(false);
  }
  useEffect(() => {
    check("");
    return () => {
      serial.current++;
    };
  }, []);
  const outcome = result && doctorResult(result);
  const guide = result && nextStep(result);
  const missing = shortcuts && shortcuts.filter((a) => !a.ready);
  return (
    <div className="library doctor helpPage">
      <div className="libraryTitle">
        <h1>Help</h1>
      </div>
      <div className="panel">
        <h2>Project won’t start?</h2>
        <p>Check what’s missing before changing anything.</p>
        {projects.length ? (
          <>
            <div className="doctorTools">
              <select
                aria-label="Project to check"
                value={selected}
                disabled={checking}
                onChange={(e) => {
                  select(e.target.value);
                  setResult(null);
                  fail("");
                }}
              >
                {projects.map((p) => (
                  <option key={p.path} value={p.path}>
                    {projects.filter((x) => x.name === p.name).length > 1
                      ? p.name + " · " + p.path
                      : p.name}
                  </option>
                ))}
              </select>
              <button
                className="primary"
                disabled={checking}
                onClick={() => check(selected)}
              >
                <Stethoscope />
                {checking
                  ? "Checking…"
                  : result || error
                    ? "Check again"
                    : "Check project"}
              </button>
            </div>
            <details className="helpLocation">
              <summary>Folder location</summary>
              <small className="location">{selected}</small>
            </details>
          </>
        ) : (
          <button onClick={() => open()}>Choose a project folder</button>
        )}
        {error && (
          <div role="alert">
            <h3>Couldn’t check this folder</h3>
            <p>If the project moved, open its new folder.</p>
            <details>
              <summary>Check details</summary>
              <pre>{error}</pre>
            </details>
            <button onClick={() => open()}>Choose folder</button>
          </div>
        )}
        {outcome && (
          <div role="status">
            <h3>
              {outcome.ok ? <CheckCircle2 className="pass" /> : <AlertCircle />}
              {outcome.title}
            </h3>
            <p>
              {outcome.incomplete
                ? "Some files this project needs are missing. " +
                  (guide.action === "packages"
                    ? "Review the repair before launching."
                    : guide.text)
                : outcome.ok
                  ? result.scripts?.length
                    ? "You can review how to start this project."
                    : outcome.message
                  : guide.text}
            </p>
            {(outcome.incomplete || outcome.failed.length > 0) && (
              <details>
                <summary>Check details</summary>
                {outcome.incomplete && (
                  <p>
                    Missing packages (up to five) —{" "}
                    {result.missingPackages.join(", ")}
                  </p>
                )}
                {outcome.failed
                  .filter(
                    (c) => !outcome.incomplete || c.name !== "Project packages",
                  )
                  .map((c, i) => (
                    <p key={i}>
                      <strong>{c.name}</strong> {c.detail}
                    </p>
                  ))}
              </details>
            )}
            <Install
              key={result.path}
              report={result}
              guide={guide}
              update={(data) => {
                onChecked(data);
                setResult(data);
              }}
            />{" "}
            <button onClick={() => apply(result)}>
              {outcome.ok || outcome.incomplete
                ? "View project"
                : "Review setup"}
              <ArrowRight />
            </button>
          </div>
        )}
      </div>
      <div className="panel">
        <h2>Installed apps</h2>
        {checking ? (
          <p role="status">Checking shortcuts…</p>
        ) : shortcuts === false ? (
          <>
            <p role="alert">Hatch couldn’t check your shortcuts.</p>
            <button onClick={() => check("")}>Try again</button>
          </>
        ) : missing?.length ? (
          <>
            <p>
              {missing.length === 1
                ? "Hatch can’t find this app. Choose its new location."
                : "Hatch can’t find these apps. Choose the new location for each one."}
            </p>
            {missing.map((a) => (
              <div className="shortcutFix" key={a.path}>
                <div>
                  <strong>
                    {a.path
                      .split(/[\\/]/)
                      .pop()
                      .replace(/\.exe$/i, "")}
                  </strong>
                  <details>
                    <summary>Previous location</summary>
                    <small className="location">{a.path}</small>
                  </details>
                </div>
                <button onClick={() => apps(a.path)}>
                  Locate app
                  <ArrowRight />
                </button>
              </div>
            ))}
          </>
        ) : (
          <p>
            {shortcuts?.length
              ? "All saved apps were found."
              : "No apps saved yet."}
          </p>
        )}
        <button disabled={checking} onClick={() => apps(null)}>
          Manage installed apps <ArrowRight />
        </button>
      </div>
      {resources}
    </div>
  );
}
