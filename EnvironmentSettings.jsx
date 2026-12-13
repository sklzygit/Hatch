import React, { useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowRight } from "lucide-react";

export default function EnvironmentSettings({
  report,
  update,
  visible = true,
}) {
  const dialog = useRef(null),
    form = useRef(null);
  const [stage, setStage] = useState("idle"),
    [error, fail] = useState("");
  const missing = report.missingSettings || [];
  const busy = stage === "checking" || stage === "saving";
  const request = (values) =>
    invoke("environment_settings", { path: report.path, missing, values });
  async function begin() {
    fail("");
    setStage("checking");
    dialog.current.showModal();
    try {
      await request(null);
      setStage("review");
    } catch (e) {
      fail(String(e));
      setStage("blocked");
    }
  }
  async function refresh() {
    setStage("saving");
    fail("");
    try {
      const fresh = await invoke("scan", { path: report.path });
      update(fresh);
      setStage("saved");
    } catch {
      setStage("retry");
      fail(
        "Settings saved. Hatch couldn't check the project again. Retry the check without saving again.",
      );
    }
  }
  async function save(e) {
    e.preventDefault();
    const fields = form.current.querySelectorAll("input");
    const values = missing
      .map((key, i) => [key, fields[i].value])
      .filter(([, value]) => value.trim().length);
    if (!values.length) {
      fail("Enter at least one setting or choose Cancel.");
      return;
    }
    fail("");
    setStage("saving");
    try {
      await request(values);
    } catch (e) {
      fail(String(e));
      setStage("review");
      return;
    }
    form.current?.reset();
    await refresh();
  }
  return (
    <>
      {visible && !!missing.length && (
        <button className="primary launch" onClick={begin}>
          Add settings <ArrowRight />
        </button>
      )}
      <dialog
        ref={dialog}
        className="envDialog"
        aria-labelledby="envTitle"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => {
          form.current?.reset();
          setStage("idle");
          fail("");
        }}
      >
        <h2 id="envTitle">
          {stage === "saved" ? "Settings saved" : "Add project settings"}
        </h2>
        <small className="location">{report.path}</small>
        {busy && (
          <p role="status">
            {stage === "checking"
              ? "Checking the project folder…"
              : "Saving and checking the project…"}
          </p>
        )}
        {stage === "saved" && (
          <p role="status">
            {missing.length
              ? missing.length + " still missing. You can add them later."
              : "The project now has all the names listed in .env.example. Hatch hasn’t tested the values."}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {(stage === "review" || stage === "saving") && (
          <form ref={form} hidden={busy} autoComplete="off" onSubmit={save}>
            <p>
              Use the project instructions to find these values. Leave a field
              blank to skip it.
            </p>
            <p>
              Hatch saves these values as plain text in <code>.env</code>. Only
              enter secrets for a project you trust. The project can read them
              when it runs.
            </p>
            {missing.map((key) => (
              <label key={key}>
                <strong>{key}</strong>
                {/^(?:VITE_|NEXT_PUBLIC_|REACT_APP_|PUBLIC_|NUXT_PUBLIC_|EXPO_PUBLIC_|GATSBY_)/i.test(
                  key,
                ) && (
                  <small>
                    This may be visible to visitors. Don’t enter a secret.
                  </small>
                )}
                <input
                  type="password"
                  autoComplete="new-password"
                  autoCapitalize="off"
                  spellCheck={false}
                  maxLength={4096}
                  aria-label={key}
                />
              </label>
            ))}
            <div className="choices">
              <button type="button" onClick={() => dialog.current.close()}>
                Cancel
              </button>
              <button className="primary" type="submit">
                Save to .env
              </button>
            </div>
          </form>
        )}
        {!busy && stage !== "review" && (
          <div className="choices">
            <button onClick={() => dialog.current.close()}>Close</button>
            {stage === "retry" && (
              <button className="primary" onClick={refresh}>
                Retry check
              </button>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
