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
export const hatchVersion = "0.7.0";

// Specific causes come before generic symptoms. Only fixed labels go into reports.
const rules = [
  [
    /WinGet (?:is )?unavailable/i,
    "Windows needs App Installer",
    "Open Microsoft Store and search for App Installer by Microsoft. Install or update it, then restart Hatch and continue setup from your Library.",
    "rescan",
    "runtime",
  ],

  [
    /^(?:Error: )?Destination exists\./i,
    "There’s already a folder with this name",
    "Choose another folder to keep both copies. Hatch hasn’t replaced your existing files.",
    "folder",
  ],
  [
    /^(?:Error: )?Choose an existing parent folder/i,
    "Hatch couldn’t find that folder",
    "Choose an existing folder on your PC to save the project in.",
    "folder",
  ],

  [
    /project requirements or script changed|setup requirements changed|launcher changed|python (?:environment|entry point|requirements) changed|version differs from the scan/i,
    "The project changed since the last check",
    "Rescan the project and review its current commands before continuing.",
    "rescan",
  ],
  [
    /Operation cancelled/i,
    "Setup was cancelled",
    "Check the folder for partial changes before retrying. For a cancelled clone, choose a new destination if the old folder still exists.",
  ],
  [
    /Operation timed out\./i,
    "The operation took too long",
    "Check for a Windows prompt or a download still in progress. Review any partial changes before trying again.",
    "retry",
  ],
  [
    /No matching distribution found for|Could not find a version that satisfies the requirement/i,
    "No compatible Python download was found",
    "Hatch only installs prebuilt packages. Check the project's Python version and Windows support. If a package must be built from source, follow the project's instructions.",
  ],
  [
    /ResolutionImpossible|conflicting dependencies|Python dependency check exited/i,
    "Python packages may need different versions",
    "Installation may have changed some packages. Review the conflicts in the output and compare requirements.txt with the project's setup instructions before trying again.",
  ],
  [
    /No module named [\x27"]?pip(?:[\x27"\s]|$)/i,
    "Python could not find pip",
    "The Python environment needs pip to install packages. Check the project's environment instructions before trying again.",
    "rescan",
    "python",
  ],
  [
    /ModuleNotFoundError|No module named |ImportError: cannot import name/i,
    "Python could not load a module",
    "Check the project's Python environment and declared packages. A missing import may also be a project file or a version mismatch.",
    "rescan",
    "python",
  ],
  [
    /ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND|Cannot find (module|package)/i,
    "A required file or package is missing",
    "Check the project for missing packages. If the scan finds none, the project may need a build step or a missing source file.",
    "rescan",
    "packages",
  ],
  [
    /(?:missing|required|undefined|not set) (?:environment variable|env var)|environment variable .{1,100}(?:not found|missing|not set|is required)|ImproperlyConfigured:.*SECRET_KEY/i,
    "The project needs a setting",
    "Check the project's setup guide and .env.example for required settings. Keep keys and passwords private.",
    "rescan",
    "settings",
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
    /EADDRINUSE|address already in use|port (?:\d+ )?is already in use|WinError 10048/i,
    "Another app is using this port",
    "Check Running for another copy of this project. Stop it if you started it, or use a different port as described in the README.",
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
    "retry",
  ],
  [
    /EACCES|EPERM|permission denied|access is denied|os error 5\b|WinError 5\b/i,
    "Windows blocked access",
    "Close apps using the file. Check that you can write to the project folder, or choose a folder you own. For a remote access error, check repository permissions.",
  ],
  [
    /repository .*not found|could not read Username|authentication failed/i,
    "The repository may be private or unavailable",
    "Check the link and your access on GitHub. For a private project, sign in to Hatch and choose it from your account.",
  ],
  [
    /ENOTFOUND|EAI_AGAIN|could not resolve host|ECONNRESET|ETIMEDOUT|network request failed/i,
    "Couldn’t connect to the server",
    "Check your internet connection and try again. The download site may also be unavailable.",
    "retry",
  ],
  [
    /EBADENGINE|unsupported engine|requires Node\.js version|requires Python (?:version )?\d/i,
    "The installed runtime may be incompatible",
    "Compare the required version in the project with the version in Overview. Restart Hatch after switching versions.",
    "rescan",
    "runtime",
  ],
  [
    /is not recognized as an internal|command not found/i,
    "A command could not be found",
    "Check the tool and package names in the README. After installing a missing tool, restart Hatch and rescan.",
    "rescan",
    "runtime",
  ],
  [
    /Operation timed out/i,
    "The task took too long",
    "Check the last download or installer message and look for Windows prompts before trying again.",
  ],
];

export function hint(lines) {
  const clean = lines.map(cleanLine);
  for (const [pattern, title, message, recovery, area] of rules) {
    for (let i = clean.length - 1; i >= 0; i--) {
      const at = clean[i].search(pattern);
      if (at < 0) continue;
      const start = Math.max(0, at - 45);
      return {
        title,
        message,
        recovery,
        area,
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

export function processRecovery(item) {
  if (!/^Exited (?!0$)-?\d+$/.test(item?.status) || !Array.isArray(item.lines))
    return null;
  const tip = hint(item.lines);
  const labels = {
    python: "Check Python setup",
    packages: "Check project packages",
    settings: "Check project settings",
    runtime: "Check required tools",
  };
  return {
    tip,
    area: tip?.area || "general",
    label: labels[tip?.area] || "Rescan project",
  };
}

// Suggest a project for pasted browser links only. Keep external links strict.
export function suggestedProject(input) {
  const match = input.trim().match(
    /^(https:\/\/github\.com\/[^/?#]+\/[^/?#]+)(?:\/(?:releases|blob|tree|issues|pull|wiki|discussions|commit)(?=[/?#]|$)|\/?[?#])/i,
  );
  return match ? repoSlug(match[1]) : null;
}

export function downloadRecovery(error) {
  const retry = (title, message) => ({ title, message, action: "retry" });
  const review = (title, message) => ({ title, message, action: "review" });
  if (/checksum mismatch|exceeds the size/i.test(error))
    return review("The file didn’t match GitHub’s details", "Hatch discarded the download. Check the latest release before choosing a file again.");
  if (/unsupported GitHub checksum|unavailable or changed/i.test(error))
    return review("Hatch couldn’t verify this release", "Check the latest downloads and review the file you want.");
  if (/up to 4 GiB/i.test(error))
    return review("This file is too large for Hatch", "Choose a smaller download or use Download in browser under the file details.");
  if (/download cancelled/i.test(error))
    return retry("Download cancelled.", "You can start again or close this window.");
  if (/not enough space|disk full|os error 112\b|no space left/i.test(error))
    return retry("There isn’t enough space", "Free up space on the drive containing Downloads, then try again.");
  if (/save in Downloads|Downloads? folder unavailable/i.test(error))
    return retry("Hatch couldn’t save the file", "Open Downloads in File Explorer and check that you can save files there.");
  if (/reach GitHub|interrupted|incomplete/i.test(error))
    return retry("The download didn’t finish", "Check your internet connection, then try again. The download will start from the beginning.");
  return retry("Hatch couldn’t download this file", "Try again. If it keeps happening, check the project’s release page on GitHub.");
}
