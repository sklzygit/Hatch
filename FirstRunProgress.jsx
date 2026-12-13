import React from "react";
import { Check } from "lucide-react";
export default function FirstRunProgress({ report, guide }) {
  const final = guide.action === "launch" || guide.action === "instructions";
  const current = final ? 2 : 1;
  const last =
    report.scripts?.length || report.launch ? "Launch" : "Instructions";
  return (
    <ol aria-label="First run progress" className="firstRunSteps">
      {["Imported", "Setup", last].map((label, i) => (
        <li
          key={label}
          className={i < current ? "done" : ""}
          aria-current={i === current ? "step" : undefined}
        >
          {i < current ? <Check aria-label="Complete" /> : i + 1 + ". "}
          {label}
        </li>
      ))}
    </ol>
  );
}
