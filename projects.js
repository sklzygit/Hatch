function id(path) {
  return path.replaceAll("/", "\\").replace(/\\+$/, "").toLowerCase();
}
export function loadProjects(storage = localStorage) {
  try {
    const stored = JSON.parse(storage.projects || storage.recent || "[]");
    return stored
      .map((row) =>
        typeof row === "string"
          ? {
              path: row,
              name: row.split(/[\\/]/).filter(Boolean).pop() || row,
              tags: [],
            }
          : row,
      )
      .filter(
        (p) =>
          typeof p?.path === "string" &&
          p.path &&
          typeof p.name === "string" &&
          p.name &&
          Array.isArray(p.tags) &&
          p.tags.every((tag) => typeof tag === "string"),
      );
  } catch {
    return [];
  }
}
export function record(projects, report) {
  const prev = projects.find((p) => id(p.path) === id(report.path));
  const { path, name, tags } = report;
  return [
    {
      path,
      name: name || path,
      description: report.description || report.config?.description || "",
      version: report.version || "",
      icon: report.icon || null,
      tags,
      firstRun: report.firstRun ?? prev?.firstRun ?? false,
      issues: report.steps.length,
      incomplete: !!report.missingPackages?.length,
      kind: projectKind(report),
      runnable: !!report.scripts?.length,
      scanned: Date.now(),
      added: prev?.added ?? prev?.scanned ?? Date.now(),
      lastLaunch: prev?.lastLaunch,
      pinned: prev?.pinned || false,
    },
    ...projects.filter((p) => p !== prev),
  ];
}

export function loadGroups(projects, storage = localStorage) {
  try {
    const groups = JSON.parse(storage.launchGroups || "[]");
    return groups.filter(
      (group) =>
        typeof group?.name === "string" &&
        Array.isArray(group.targets) &&
        group.targets.length >= 2 &&
        group.targets.length <= 8 &&
        group.targets.every(
          (t) =>
            typeof t?.script === "string" &&
            projects.some((p) => p.path === t.path),
        ),
    );
  } catch {
    return [];
  }
}

export function webCommand(body) {
  if (typeof body !== "string") return false;
  const command = body.trim().replace(/^(?:pnpm|npm|yarn) install\s*&&\s*/, "");
  if (/[;&|\n]|\s(?:--help|--version|-h|-v)(?:\s|$)/.test(command))
    return false;
  return /^(?:vite(?: (?:dev|serve|preview))?|next (?:dev|start)|react-scripts start|nuxt (?:dev|preview)|astro (?:dev|preview)|ng serve|vue-cli-service serve|webpack serve)(?:$|\s+-)/.test(
    command,
  );
}

export function preferredLaunch(scripts, previous) {
  return (
    scripts.find((s) => s.name === previous) ??
    scripts.find((s) => isDesktop(s.name)) ??
    scripts[0]
  );
}

function pythonWeb(script) {
  return /^(?:python|\.venv\/Scripts\/python\.exe) -u (?:manage\.py runserver |-m streamlit run )/.test(
    script.body,
  );
}
export function setupOutcome(report, previous) {
  const script = preferredLaunch(report.scripts || [report.launch].filter(Boolean), previous);
  if (!script) return null;
  if (isDesktop(script.name) || script.desktop)
    return "Desktop app · Expect a separate window. The first start may take a few minutes.";
  if (pythonWeb(script) || webCommand(script.body))
    return "Website on your PC · After starting, go to Running and choose Open in browser when the link appears.";
  return "Program · Check Running for output. A separate window may not open.";
}

export function launchGuide(script) {
  if (isDesktop(script.name))
    return {
      label: "Desktop app",
      hint: "Expect a separate window. The first build can take several minutes. Leave Hatch open even if a local web address appears.",
    };
  if (pythonWeb(script)) {
    const framework = script.name === "manage.py" ? "Django" : "Streamlit";
    return {
      label: framework + " website",
      hint:
        "This opens a local " +
        framework +
        " website. Follow the project's Python setup instructions first. Hatch hasn't checked its Python packages. Once started, choose Open in browser in Running.",
    };
  }
  if (webCommand(script.body))
    return {
      label: "Browser (" + script.name + ")",
      hint: "This starts a website on your PC. In Running, choose Open in browser when the local address appears.",
    };
  if (script.name === "watch")
    return {
      label: "Watch files",
      hint: "This command usually waits for file changes. It may not open an app.",
    };
  return {
    label: script.name,
    hint: "Check Running for output. This command may not open a window.",
  };
}

export function commandPreview(script) {
  return isDesktop(script.name) ||
    [
      "manage.py",
      "streamlit_app.py",
      "main.py",
      "app.py",
      "Go",
      "Rust",
    ].includes(script.name)
    ? script.body
    : "npm --ignore-scripts run " + script.name + "\n\n" + script.body;
}

export function isDesktop(name) {
  return [
    "Desktop",
    "tauri:dev",
    "desktop:dev",
    "Desktop (dev)",
    "Desktop (start)",
    "electron:dev",
    "electron:start",
  ].includes(name);
}
export function projectKind(report) {
  if (report.scripts?.some((s) => isDesktop(s.name))) return "Desktop app";
  if (
    report.tags?.some((t) =>
      ["Vite", "React", "Next.js", "Django", "Streamlit"].includes(t),
    )
  )
    return "Web interface";
  if (report.scripts?.length) return "Program";
  return "Project";
}
export function quickKey(path) {
  return "quick:" + path.toLowerCase();
}
export async function fingerprint(path, script) {
  const bytes = new TextEncoder().encode(
    JSON.stringify([path.toLowerCase(), script.name, script.body]),
  );
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export async function approvedTarget(report, storage = localStorage) {
  if (report.steps.length || report.missingPackages?.length) return null;
  const target = report.scripts?.find(
    (s) => s.name === storage.getItem("launch:" + report.path.toLowerCase()),
  );
  if (
    !target ||
    storage.getItem(quickKey(report.path)) !==
      (await fingerprint(report.path, target))
  )
    return null;
  return target;
}

export function newerRelease(current, tag) {
  const parse = (v) =>
    /^v?\d+\.\d+\.\d+$/.test(v)
      ? v.replace(/^v/, "").split(".").map(Number)
      : null;
  const now = parse(current),
    next = parse(tag);
  if (!now || !next) return false;
  const i = next.findIndex((n, i) => n !== now[i]);
  return i !== -1 && next[i] > now[i];
}

export function runningSession(project, sessions) {
  return sessions.find(
    (s) => s.status === "Running" && id(s.path) === id(project.path),
  );
}

export function appRows(apps, preferences) {
  return apps.map(({ path, product, icon, version, ready, inHatchFolder }) => {
    const pref = preferences[path.toLowerCase()];
    return {
      path,
      name:
        product ||
        path
          .split(/[\\/]/)
          .pop()
          .replace(/\.exe$/i, ""),
      icon,
      version,
      ready,
      app: true,
      kind: inHatchFolder ? "Portable app" : "Windows app",
      tags: [],
      pinned: !!pref?.starred,
      lastLaunch: pref?.lastLaunch,
    };
  });
}

export function libraryRows(projects, sessions, query, sort) {
  const terms = query.trim().toLowerCase().split(/\s+/);
  const rows = projects
    .map((p) => {
      const session = p.app ? null : runningSession(p, sessions);
      const status = p.app
        ? p.ready
          ? "Ready"
          : "Missing file"
        : session
          ? "Running"
          : p.firstRun
            ? "First run"
            : !p.scanned
              ? "Awaiting scan"
              : p.issues
                ? p.issues + " setup " + (p.issues === 1 ? "step" : "steps")
                : p.incomplete
                  ? "Check packages"
                  : "All checks passed";
      const text = [
        p.name,
        p.path,
        p.kind,
        p.description,
        p.version,
        ...p.tags,
        status,
        p.pinned ? "favourite favorite pinned" : "",
      ]
        .join(" ")
        .toLowerCase();
      return { p, session, status, text };
    })
    .filter((row) => terms.every((term) => row.text.includes(term)));
  return rows.sort((a, b) => {
    if (sort === "name")
      return a.p.name.localeCompare(b.p.name, undefined, {
        numeric: true,
        sensitivity: "base",
      });
    if (sort === "running" && !!a.session !== !!b.session)
      return a.session ? -1 : 1;
    if (sort === "pinned" && !!a.p.pinned !== !!b.p.pinned)
      return a.p.pinned ? -1 : 1;
    const recent = (p) => p.lastLaunch || p.added || p.scanned || 0;
    return recent(b.p) - recent(a.p);
  });
}

export function doctorResult(report) {
  const failed = report.checks.filter((c) => !c.ok);
  const incomplete = !!report.missingPackages?.length;
  const ok = !incomplete && !failed.length && !report.steps.length;
  return {
    failed,
    incomplete,
    ok,
    title: incomplete
      ? "Package installation may be incomplete"
      : ok
        ? "Setup checks passed"
        : "Setup needs attention",
    message: report.scripts?.length
      ? "A launch command is available for review. Checks cannot verify every installed file."
      : "No launch command was found. Check the project instructions.",
  };
}
