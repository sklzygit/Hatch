import React from "react";

export default function SetupReview({
  report,
  choice,
  command,
  manager,
  corepack,
  simulated,
  retry,
}) {
  const pip = choice?.runtime === "pip";
  const venv = choice?.runtime === "venv";
  const repair = !choice && !!report.missingPackages?.length;
  return (
    <>
      {simulated ? (
        <p>This is a practice run. Nothing will be installed.</p>
      ) : pip ? (
        <p>
          Hatch will install{" "}
          {choice.packages.length === 1
            ? "one Python package"
            : choice.packages.length + " Python packages"}{" "}
          from PyPI in this project’s environment and check for conflicts.
          Packages can run code and replace existing versions.
        </p>
      ) : venv ? (
        <p>
          Hatch will use Python on this PC to create a separate folder for this
          project. Existing folders are left alone. No packages will be
          installed yet.
        </p>
      ) : choice ? (
        <p>
          Windows will install{" "}
          <strong>
            {choice.runtime === "rustc" ? "Rust" : choice.runtime}
          </strong>{" "}
          using WinGet ({choice.packageId}). This can change system settings and
          may ask for administrator access. The installer may keep running if
          you stop setup.
        </p>
      ) : (
        <>
          <p>
            {repair ? "Hatch will try to restore the missing files. " : ""}
            {manager} will download code and may change files in this project.
            Hatch skips automatic install scripts, so some projects need extra
            setup.
          </p>
          {corepack && (
            <p>
              Corepack may also download and run{" "}
              <strong>{command.split(" ")[1]}</strong>.
            </p>
          )}
        </>
      )}
      {retry && (
        <p>
          The previous attempt may have changed some files. Check the folder
          before trying again.
        </p>
      )}
      {!simulated && !venv && (
        <p>
          <strong>
            Only continue if you trust{" "}
            {choice && !pip ? "the installer" : "this project and its packages"}
            .
          </strong>
        </p>
      )}
      <details className="setupInfo">
        <summary>
          {pip ? "Package list and commands" : "Installation details"}
        </summary>
        <p className="location">{report.path}</p>
        {repair && (
          <p>Missing packages · {report.missingPackages.join(", ")}</p>
        )}
        {pip && (
          <>
            <p>From requirements.txt</p>
            <pre>{choice.packages.join("\n")}</pre>
          </>
        )}
        <pre>{command}</pre>
      </details>
    </>
  );
}
