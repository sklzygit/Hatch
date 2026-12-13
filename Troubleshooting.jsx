import React, { useState } from "react";
import { hint, supportReport } from "./diagnostics.js";

export default function Troubleshooting({
  stage,
  lines,
  failed = true,
  tip = hint(lines),
  children,
  outputLabel,
}) {
  const [preview, show] = useState("");
  const [status, setStatus] = useState("");

  if (!tip && !failed) return null;
  async function copy() {
    try {
      await navigator.clipboard.writeText(preview);
      setStatus("Copied. Add your own details before sharing.");
    } catch {
      setStatus("Select the report above and copy it manually.");
    }
  }
  const fallback = {
    Clone: [
      "The project couldn’t be saved",
      "Check the link and save location, then try again.",
    ],
    Setup: [
      "Setup didn’t finish",
      "Check the project again before retrying. Some files may already be installed.",
    ],
    Process: [
      "The project couldn’t run",
      "Check the project’s setup and instructions before starting again.",
    ],
  }[stage];
  const support = (
    <>
      {" "}
      {tip && !outputLabel && (
        <details>
          <summary>
            Matching output &middot; line {tip.line} in this log
          </summary>
          <code>{tip.evidence}</code>
        </details>
      )}
      <button
        type="button"
        aria-expanded={!!preview}
        onClick={() => {
          show(preview ? "" : supportReport(stage, lines));
          setStatus("");
        }}
      >
        {preview ? "Hide report" : "Preview support report"}
      </button>
      {preview && (
        <div>
          <p>
            Only the text below will be copied. Logs, paths, project names and
            settings are excluded. Nothing is sent.
          </p>
          <pre aria-label="Support report">{preview}</pre>
          <button type="button" onClick={copy}>
            Copy report
          </button>
          <span role="status">{status}</span>
        </div>
      )}
    </>
  );
  return (
    <div className="tip">
      <strong>
        {tip?.title || fallback?.[0] || "Hatch couldn't identify the cause"}
      </strong>
      <p>
        {tip?.message ||
          fallback?.[1] ||
          "Check the project instructions before trying again. You can also prepare a report for the project owner."}
      </p>
      {children}
      {outputLabel ? (
        <details className="setupInfo">
          <summary>{outputLabel}</summary>
          <pre>{lines.join("\n")}</pre>
          {support}
        </details>
      ) : (
        support
      )}
    </div>
  );
}
