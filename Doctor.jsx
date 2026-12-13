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
    setResult(null);
    fail("");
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
    <div className="library doctor">
      <h1>Hatch Doctor</h1>
      <p>
        Check a project and your saved app shortcuts. Checks only read files.
        Review each fix before it runs.
      </p>
      <div className="panel">
        <h2>Project setup</h2>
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
                    {p.name}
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
            <small className="location">{selected}</small>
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
                ? "Some required packages could not be found. " +
                  (guide.action === "packages"
                    ? "Review the repair before launching."
                    : guide.text)
                : outcome.ok
                  ? outcome.message
                  : guide.text}
            </p>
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
        <h2>App shortcuts</h2>
        {checking ? (
          <p role="status">Checking saved paths…</p>
        ) : shortcuts === false ? (
          <p>Couldn’t read saved shortcuts.</p>
        ) : missing?.length ? (
          <>
            <p>
              {missing.length} unavailable. Locate a moved program to reconnect
              it.
            </p>
            {missing.map((a) => (
              <div key={a.path}>
                <small className="location">{a.path}</small>
                <button onClick={() => apps(a.path)}>Locate program</button>
              </div>
            ))}
          </>
        ) : (
          <p>
            {shortcuts?.length
              ? "All saved programs were found."
              : "No saved apps yet."}
          </p>
        )}
        <button disabled={checking} onClick={() => apps(null)}>
          Open Apps
          <ArrowRight />
        </button>
      </div>
    </div>
  );
}
