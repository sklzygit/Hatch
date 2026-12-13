import React, { useState } from "react";
import { hint, supportReport } from "./diagnostics.js";

export default function Troubleshooting({
  stage,
  lines,
  failed = true,
  tip = hint(lines),
  children,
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
  return (
    <div className="tip">
      <strong>{tip?.title || "Hatch couldn't identify the cause"}</strong>
      <p>
        {tip?.message ||
          "Check the first error in the output and compare it with the project's setup instructions. You can prepare a report for the maintainer below."}
      </p>
      {tip && (
        <details>
          <summary>
            Matching output &middot; line {tip.line} in this log
          </summary>
          <code>{tip.evidence}</code>
        </details>
      )}
      {children}{" "}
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
    </div>
  );
}
