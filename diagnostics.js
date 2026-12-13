export function cleanLine(line) {
  return line.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "");
}
export function localServer(lines) {
  for (let i = lines.length - 1; i >= 0; i--) {
    const match = cleanLine(lines[i]).match(
      /\b(https?):\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]):(\d{1,5})(?=\/|\s|$)/i,
    );
    if (match && +match[2] > 0 && +match[2] <= 65535)
      return { port: +match[2], https: match[1].toLowerCase() === "https" };
  }
  return null;
}
export const hatchVersion = "0.4.0";

// Specific causes come before generic symptoms. Only fixed labels go into reports.
const rules = [
  [
    /Operation cancelled/i,
    "Setup was cancelled",
    "Check the folder for partial changes before retrying. For a cancelled clone, choose a new destination if the old folder still exists.",
  ],
  [
    /cannot find (?:any )?python|could not find (?:any )?python|gyp ERR! find Python/i,
    "The build needs Python",
    "A package needs Python to build part of the app. Check the version in its instructions, then restart Hatch after installing Python.",
  ],
  [
    /could not find (?:any )?Visual Studio|gyp ERR! find VS|Microsoft Visual C\+\+.*required|linker .?link\.exe.? not found|MSB8020|MSB8036|fatal error C1083.*windows\.h/i,
    "Windows build tools may be missing",
    "A package needs a C++ compiler or Windows SDK. Check the project's required versions in the README, then check Desktop development with C++ in Visual Studio Installer. Restart Hatch after changes.",
  ],
  [
    /ERR_PNPM_OUTDATED_LOCKFILE|YN0028|lockfile (?:would have been modified|needs to be updated|had changes)|package.json and .*lock.*in sync|frozen lockfile.*(?:outdated|changed)/i,
    "The package list and lockfile may disagree",
    "Check that the project files came from the same revision and that you have the requested package manager version. Ask the maintainer before replacing the lockfile.",
  ],
  [
    /ERESOLVE|unable to resolve dependency tree/i,
    "Two packages may need incompatible versions",
    "Check the versions in the README and use the project's preferred package manager. Ask the maintainer about the conflicting packages before forcing an install.",
  ],
  [
    /EADDRINUSE|address already in use/i,
    "Another app is using this port",
    "Check Processes for another copy of this project. Stop it if you started it, or use a different port as described in the README.",
  ],
  [
    /ENOSPC|no space left on device|not enough space on the disk/i,
    "Storage may be full",
    "Check free space on the project drive and the Windows drive used for temporary files.",
  ],
  [
    /EBUSY|being used by another process|sharing violation/i,
    "A file may still be open",
    "Stop other copies of this project and close editors using the file. Retry once the file is free.",
  ],
  [
    /EACCES|EPERM|permission denied|access is denied|os error 5\b|WinError 5\b/i,
    "Windows blocked access",
    "Close apps using the file. Check that you can write to the project folder, or choose a folder you own. For a remote access error, check repository permissions.",
  ],
  [
    /repository .*not found|could not read Username|authentication failed/i,
    "The repository may be private or unavailable",
    "Open the link in a signed-out browser. Hatch needs a public repository address without a branch or file path.",
  ],
  [
    /ENOTFOUND|EAI_AGAIN|could not resolve host|ECONNRESET|ETIMEDOUT|network request failed/i,
    "A network request failed",
    "Check your connection and whether the site shown in the output is reachable. If a proxy is required, check its settings before retrying.",
  ],
  [
    /MODULE_NOT_FOUND|Cannot find (module|package)|ModuleNotFoundError/i,
    "A required file or package is missing",
    "Check the name in the output against the README and package list. Rescan the folder. An existing packages folder can still be incomplete.",
  ],
  [
    /EBADENGINE|unsupported engine/i,
    "The installed runtime may be incompatible",
    "Compare the required version in the project with the version in Overview. Restart Hatch after switching versions.",
  ],
  [
    /is not recognized as an internal|command not found/i,
    "A command could not be found",
    "Check the tool and package names in the README. After installing a missing tool, restart Hatch and rescan.",
  ],
  [
    /Operation timed out/i,
    "The task took too long",
    "Check the last download or installer message and look for Windows prompts before trying again.",
  ],
];

export function hint(lines) {
  const clean = lines.map(cleanLine);
  for (const [pattern, title, message] of rules) {
    for (let i = clean.length - 1; i >= 0; i--) {
      const at = clean[i].search(pattern);
      if (at < 0) continue;
      const start = Math.max(0, at - 45);
      return {
        title,
        message,
        evidence: (start ? "..." : "") + clean[i].slice(start, start + 180),
        line: i + 1,
      };
    }
  }
  return null;
}

export function supportReport(stage, lines) {
  const area = ["Setup", "Clone", "Process"].includes(stage) ? stage : "Other";
  const issue = hint(lines)?.title || "No recognized pattern";
  return [
    "Hatch " + hatchVersion + " (Windows)",
    "Area: " + area,
    "Log hint: " + issue,
    "Steps to reproduce: [add details]",
    "Expected result: [add details]",
    "Actual result: [add details]",
  ].join("\n");
}
export function repoSlug(input) {
  const match = input
    .trim()
    .match(
      /^https:\/\/github\.com\/([a-z0-9][a-z0-9-]{0,38})\/([a-z0-9_.-]{1,100})\/?$/i,
    );
  if (!match) return null;
  const name = match[2].replace(/\.git$/i, "");
  return name &&
    !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(name) &&
    !name.endsWith(".") &&
    !name.endsWith(".git") &&
    !match[1].endsWith("-")
    ? match[1] + "/" + name
    : null;
}
export function projectLabel(path) {
  return path.split(/[\\/]/).filter(Boolean).pop() || path;
}
