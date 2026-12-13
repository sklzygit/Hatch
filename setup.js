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
      text: "Follow the installation instructions in the project's README. The command in the checklist can run code on this PC. Only use it for a project you trust, then select Rescan.",
    };
  if (checks.some((c) => !c.ok && c.name === "Environment"))
    return {
      action: sample ? "demo" : "manual",
      title: "Add the project's settings",
      text: sample
        ? "Imagine adding the website address the app needs. Finish the example to see what happens next."
        : "Look for .env.example in the project folder. Add the missing settings to .env using the README as a guide. Keep passwords and keys private. Hatch checks names only. Select Rescan when done.",
      detail: steps.find((s) => s.title?.includes(".env"))?.title,
    };
  if (steps.length)
    return {
      title: "Check the remaining steps",
      text: "Follow the checklist below and select Rescan when done.",
    };
  if (sample)
    return {
      title: "Practice complete",
      text: "Open a project folder or choose Import from GitHub to try this with a real project. Nothing was installed.",
    };
  if (report.scripts?.length || report.launch)
    return {
      action: "launch",
      title: report.launch?.desktop
        ? "Ready to open " + report.name
        : "Ready to review the start command",
      text: "Starting this project runs code with your permissions. Only approve code you trust. You can see its output and stop it in Processes.",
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
