const tools = {
  "Java compiler":
    "The Java Development Kit (JDK) includes the compiler that builds Java projects.",
  Maven:
    "Maven downloads libraries and builds Java projects. Some projects provide their own mvnw.cmd.",
  Gradle:
    "Gradle builds the project. Look for a gradlew.bat wrapper in the original repository.",
  ".NET CLI":
    "The .NET SDK provides the dotnet command for building and running apps.",
  PHP: "PHP runs the project's server code.",
  Composer: "Composer downloads the PHP libraries this project needs.",
  "Docker CLI":
    "Docker runs apps in containers. Check whether the project needs Docker Compose.",

  "Node.js":
    "Node.js runs JavaScript on your computer. Its installer normally includes npm, which downloads project packages.",
  Python: "Python runs the project's Python files.",
  Go: "Go turns the project's source files into a program.",
  rustc:
    "Rust builds the project. Its installer usually includes Cargo, which manages Rust packages.",
  cargo: "Cargo downloads packages and builds Rust projects.",
  npm: "npm downloads the packages listed by the project. It usually comes with Node.js.",
  pnpm: "pnpm downloads the packages this project uses.",
  yarn: "Yarn downloads the packages this project uses.",
  bun: "Bun runs JavaScript and downloads packages.",
};

export function nextStep(report, sample = false) {
  const guide = setupStep(report, sample);
  if (
    !report.launchIssue ||
    report.steps.length ||
    report.checks.some((c) => !c.ok) ||
    sample ||
    guide.action === "packages" ||
    report.missingPackages?.length
  )
    return guide;
  const advice = {
    python:
      report.pythonPackages?.manual ||
      (report.pythonPackages?.command
        ? "Review the packages in requirements.txt for this environment. If installation already succeeded, check the project's instructions for version or import problems."
        : report.pythonEnv === false
          ? "Create a separate Python environment, then follow the project's instructions for its packages."
          : "Hatch found no package list it can install. Check the project's Python setup instructions."),
    packages:
      "Hatch found no missing packages it can repair. Check the project instructions for a build step or missing files.",
    settings:
      "Hatch couldn't confirm which setting is missing. Check the project's instructions for settings beyond .env.example. Keep passwords and keys private.",
    runtime:
      "The tools Hatch checked passed. The project may need another command or a specific tool version. Check its setup instructions.",
    general:
      "The setup checks passed, but the last run failed. Review the error in Running before trying again.",
  };
  return {
    ...guide,
    title: "The last launch failed",
    text: advice[report.launchIssue] || advice.general,
  };
}
function setupStep(report, sample) {
  const { checks, steps } = report;
  const conflictVersion = checks.find(
    (c) => !c.ok && c.detail?.startsWith("Conflict"),
  );
  if (conflictVersion)
    return {
      title: "Check the requested " + conflictVersion.name + " versions",
      text:
        conflictVersion.detail +
        ". The project files disagree. Check the README or ask the maintainer which version to use before installing anything.",
    };

  for (const check of checks) {
    if (check.ok) continue;
    const options = report.runtimes?.find((r) => r.label === check.name);
    if (!options) continue;
    const [current, required] = (check.detail || "").split(" / needs ");
    const missing = current === "Missing";
    const label = check.name === "rustc" ? "Rust" : check.name;
    const alternative = options.choices.some(
      (c) =>
        c.path !== options.selected &&
        (options.selected || c.source !== "PATH" || options.choices.length > 1),
    );
    if (!required && !alternative) continue;
    const explanation = required
      ? "This project asks for " +
        label +
        " " +
        required +
        ". " +
        (missing ? "Hatch couldn't find it." : "Hatch found " + current + ".")
      : tools[check.name];
    if (alternative)
      return {
        title: "Try an installed copy of " + label,
        text:
          explanation +
          " Choose a trusted installation for this project. Hatch will check it again without changing your Windows defaults.",
        picker: options.tool,
        pickerLabel: "Choose " + label,
        runtime: steps.find((s) => s.runtime === check.name)?.runtime,
        action: "choose",
      };
    return {
      title: "Check the " + label + " version",
      text:
        explanation +
        " Follow the project's instructions to set up a compatible version, then restart Hatch and rescan.",
    };
  }
  const runtime = steps.find((s) => s.runtime);
  if (runtime)
    return {
      action: "runtime",
      runtime: runtime.runtime,
      title:
        "Set up " + (runtime.runtime === "rustc" ? "Rust" : runtime.runtime),
      text:
        tools[runtime.runtime] +
        " Windows may ask for permission to install it on this PC. Restart Hatch afterwards and scan again.",
    };
  const conflict = checks.find((c) => c.name === "Package manager" && !c.ok);
  if (conflict)
    return { title: "Check which installer to use", text: conflict.detail };
  const tool = checks.find((c) => !c.ok && Object.hasOwn(tools, c.name));
  if (tool)
    return {
      title: "Check " + tool.name,
      text:
        tools[tool.name] +
        " " +
        (tool.detail || "Hatch could not find it.") +
        ". Check the project's README for the required version. After installing or changing it, restart Hatch and scan again.",
    };
  const packages =
    report.packageInstall ||
    (steps.some((s) => s.command === "npm install") && "npm install");
  if (packages)
    return {
      action: "packages",
      title: report.launch?.desktop
        ? "Download the files " + report.name + " needs"
        : "Get the project files it depends on",
      text: sample
        ? "Try a simulated download. No files will change on your computer."
        : report.launch?.desktop
          ? "Review the download before continuing. Once setup finishes, choose Open desktop app. The first start may take a few minutes."
          : packages.split(" ")[0] +
            " downloads extra code into this project. Review the command first. Automatic installation scripts are skipped, so some packages may need more work.",
    };
  if (checks.some((c) => !c.ok && c.name === "Project packages"))
    return {
      title: "Download the project's packages manually",
      text: "Follow the installation instructions in the project's README. The command in the checklist can run code on this PC. Only use it for a project you trust, then check the project again.",
    };
  if (checks.some((c) => !c.ok && c.name === "Environment"))
    return {
      action: sample
        ? "demo"
        : report.missingSettings?.length
          ? "settings"
          : "manual",
      title: "Add the project's settings",
      text: sample
        ? "Imagine adding the website address the app needs. Finish the example to see what happens next."
        : report.missingSettings?.length
          ? "Add the missing settings from the project instructions. Hatch checks which names are present and leaves existing entries alone."
          : "Look for .env.example in the project folder. Add the missing settings to .env using the README as a guide. Keep passwords and keys private. Hatch checks names only. Check the project again when done.",
      detail: report.missingSettings?.length
        ? undefined
        : steps.find((s) => s.title?.includes(".env"))?.title,
    };
  if (steps.length)
    return {
      title: "Check the remaining steps",
      text: "Follow the checklist below, then check the project again.",
    };
  if (sample)
    return {
      title: "Practice complete",
      text: "Open a project folder or choose Import from GitHub to try this with a real project. Nothing was installed.",
    };
  if (report.missingPackages?.length)
    return {
      title: "Check missing packages",
      text: "Follow the project instructions to restore missing packages, then check again.",
    };
  if (report.pythonPackages?.packages && !report.pythonEnv)
    return {
      title: "Set up Python packages",
      text: "Create a separate Python environment for this project, then review the packages it needs.",
    };
  if (report.scripts?.length || report.launch)
    return {
      action: "launch",
      title: report.launch?.desktop
        ? "Ready to open " + report.name
        : "Ready to review the start command",
      text: report.pythonPackages?.command
        ? "If this is your first time opening the project, review its Python packages first. Only start projects you trust."
        : "Starting this project runs code with your permissions. Only approve code you trust. You can see its output and stop it in Running.",
    };
  if (
    checks.some((c) =>
      ["Java compiler", ".NET CLI", "PHP", "Docker CLI"].includes(c.name),
    )
  )
    return {
      title: "Tools found",
      text: "Hatch found the tools or project wrappers. Check the README for the required versions and startup instructions. Hatch has not run the project or tested its services.",
    };
  return {
    title: "Hatch finished its checks",
    text:
      report.pythonEnv === false
        ? "You can give this project its own Python folder so its packages stay separate. Follow the README to install packages and start the project."
        : "Check the README for instructions to start this project manually. Hatch cannot start it automatically.",
  };
}

export function setupQueue(report) {
  const priority = (step) =>
    step.runtime ? 0 : step.title.includes(".env") ? 3 : step.command ? 2 : 1;
  return [...report.steps].sort((a, b) => priority(a) - priority(b));
}

export function folderHint({ name, types }) {
  const leaf = name.split(/[\\/]/).pop().toLowerCase();
  if (["example", "examples", "demo", "sample"].includes(leaf))
    return "A possible starting point for trying an example.";
  if (["frontend", "client", "web", "ui"].includes(leaf))
    return "Likely the part you see in a browser.";
  if (["backend", "api", "server"].includes(leaf))
    return "Likely a service that supplies data to the app.";
  if (types.includes("Tauri"))
    return "Desktop app configuration and native code.";
  if (types.includes("Docker Compose"))
    return "Defines services that can run together in containers.";
  if (types.includes("Docker"))
    return "Instructions for building a container image.";
  if (!name) return "Start here if the README gives no folder instructions.";
  return "Check the README for instructions for this folder.";
}

export function afterSetup(report, guide, previous) {
  if (previous === "venv" && report.pythonEnv && report.pythonPackages?.command)
    return {
      message: "Your Python environment is ready.",
      label: "Review Python packages",
      action: "pip",
    };
  if (previous === "venv" && report.pythonPackages?.manual)
    return { message: report.pythonPackages.manual };
  if (previous === "venv" && !report.pythonEnv)
    return {
      message:
        "Hatch couldn't confirm the Python environment. Check the output before continuing.",
    };
  if (
    previous === "packages" &&
    report.checks.some((c) => c.name === "Project packages" && !c.ok)
  )
    return {
      message:
        "Hatch couldn't confirm the packages. Check the output before retrying.",
    };
  if (
    previous !== "packages" &&
    previous !== "venv" &&
    previous !== "pip" &&
    !report.checks.some((c) => c.name === previous && c.ok)
  )
    return {
      message:
        "Restart Hatch, then open this project again to check the new installation.",
    };
  if (guide.action === "launch" && !report.steps.length)
    return { message: guide.title, label: "Review launch", action: "launch" };
  if (guide.action === "runtime" && guide.runtime !== previous)
    return {
      message: guide.text,
      label:
        "Review " +
        (guide.runtime === "rustc" ? "Rust" : guide.runtime) +
        " installation",
      action: "runtime",
    };
  if (
    guide.action === "packages" &&
    previous !== "packages" &&
    report.packageInstall
  )
    return {
      message: guide.title,
      label: "Review package installation",
      action: "packages",
    };
  return { message: guide.title, detail: guide.text };
}

export function canReviewRetry(fresh, command) {
  if (
    !command ||
    fresh.packageInstall !== command ||
    nextStep(fresh).action !== "packages"
  )
    return false;
  const manager = command.startsWith("corepack ")
    ? command.split(" ")[1].split("@")[0]
    : command.split(" ")[0];
  return (
    ["Node.js", manager].every((name) =>
      fresh.checks.some((c) => c.name === name && c.ok),
    ) && fresh.checks.some((c) => c.name === "Project packages" && !c.ok)
  );
}

export function firstRunGuide(report, pythonReviewed = false) {
  const guide = nextStep(report);

  if (guide.action === "runtime")
    return {
      ...guide,
      text:
        (tools[guide.runtime]?.split(". ")[0].replace(/\.$/, "") ||
          "This project needs another tool") +
        ". Review the installer to see what will change on your PC.",
    };
  if (guide.action === "packages") {
    const repair = !!report.missingPackages?.length;
    return {
      ...guide,
      title: repair
        ? "Some project files are missing"
        : "Get the files this project needs",
      text: repair
        ? "Hatch can try to restore them in the project folder."
        : "The download adds missing software to the project folder. You can review it before anything is installed.",
    };
  }
  if (guide.action === "settings")
    return {
      ...guide,
      text: "Use the project instructions to fill in the missing settings. Your existing settings stay as they are.",
    };
  if (guide.action === "launch" && report.checks.some((c) => !c.ok))
    return {
      action: "manual",
      title: "One more check needs attention",
      text: "Open the project overview to see what’s missing, then check the project instructions.",
    };
  if (
    report.steps.length ||
    report.launchIssue ||
    report.checks.some((c) => !c.ok) ||
    report.missingPackages?.length
  )
    return guide;
  if (report.pythonPackages?.manual && !pythonReviewed)
    return {
      action: "manual",
      title: "Follow the Python setup instructions",
      text: report.pythonPackages.manual,
    };
  if (!pythonReviewed && report.pythonPackages?.packages && !report.pythonEnv)
    return {
      action: "venv",
      title: "Give this project its own Python environment",
      text: "This keeps its packages separate from your other projects.",
    };
  if (!pythonReviewed && report.pythonPackages?.command)
    return {
      action: "pip",
      title: "Review Python packages",
      text: "Hatch can install the files this project needs in its own Python environment.",
    };
  if (guide.action === "launch")
    return {
      ...guide,
      title: "Ready to start",
      text: "Review what will run on your PC. Only start projects you trust.",
    };
  return {
    ...guide,
    action: "instructions",
    title: "Check the project instructions",
    text: "Hatch couldn’t find a way to start this project. Check its instructions to see how to use it.",
  };
}
