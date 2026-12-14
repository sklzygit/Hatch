import Discover from "./Discover.jsx";
import Storage from "./Storage.jsx";
import GitHubAccount, { AccountAvatar } from "./GitHubAccount.jsx";
import SetupReview from "./SetupReview.jsx";
import {
  DownloadProvider,
  DownloadCentre,
  DownloadIcon,
  DownloadStatus,
  DownloadDialog,
} from "./Downloads.jsx";
import QuickFind from "./QuickFind.jsx";
import { useSavedApps } from "./useSavedApps.js";
import EnvironmentSettings from "./EnvironmentSettings.jsx";
import FirstRunProgress from "./FirstRunProgress.jsx";
import Updates from "./Updates.jsx";
import Doctor from "./Doctor.jsx";
import Apps from "./Apps.jsx";
import { ProjectHelp } from "./Onboarding.jsx";
import { Welcome, Updates as HatchUpdates } from "./Home.jsx";
import {
  quickKey,
  approvedTarget,
  projectKind,
  setupOutcome,
} from "./projects.js";
import ProjectTerminal from "./ProjectTerminal.jsx";
import { hatchVersion, hint, repoSlug } from "./diagnostics.js";
import Troubleshooting from "./Troubleshooting.jsx";
import {
  afterSetup,
  canReviewRetry,
  folderHint,
  nextStep,
  setupQueue,
  firstRunGuide,
} from "./setup.js";
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import {
  Stethoscope,
  Star,
  Activity,
  Settings,
  PanelBottomClose,
  AppWindow,
  MessageSquare,
  GitBranch,
  Moon,
  Sun,
  LibraryBig,
  Compass,
  FolderOpen,
  LayoutDashboard,
  ListChecks,
  RefreshCw,
  Check,
  Minus,
  Copy,
  Box,
  ArrowRight,
  Plus,
} from "lucide-react";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./style.css";
import Library from "./Library";
import { runningSession, record, loadProjects, loadGroups } from "./projects";
import logo from "./brand/hatch-on-dark.svg";
import mascot from "./brand/symbol.svg";
import { Running, Launch, useRuns } from "./Workspace.jsx";
import { listen } from "@tauri-apps/api/event";
import { Clone } from "./Onboarding";
const demo = {
  name: "Orbit Studio",
  path: "Sample project",
  tags: ["React", "Vite", "Rust", "Tauri"],
  checks: [
    "Node.js",
    "npm",
    "Project packages",
    "rustc",
    "cargo",
    "Environment",
  ].map((name, i) => ({
    name,
    ok: i !== 2 && i !== 5,
    detail: [
      "22.14.0 / needs >=20",
      "10.9.2",
      "node_modules",
      "1.86.0 / needs >= 1.80",
      "1.86.0",
      ".env",
    ][i],
  })),
  steps: [
    { title: "Install project dependencies", command: "npm install" },
    { title: "Add VITE_API_URL to .env" },
  ],
};
const installCommand =
  "npm install --ignore-scripts --no-audit --no-fund --progress=false";
function Install({
  report,
  update,
  guide,
  launchButton,
  guided = false,
  reviewedPython,
}) {
  const dialog = React.useRef(null),
    log = React.useRef(null);
  const [lines, write] = useState([]),
    [state, status] = useState("review");
  const simulated = report.path === demo.path;
  const running = state === "running";
  const checking = state === "checking";
  const [scanError, setScanError] = useState("");
  const [retry, setRetry] = useState(false);
  const [choice, choose] = useState(null);
  const packages = report.packageInstall || (simulated ? installCommand : "");
  const corepack = packages.startsWith("corepack ");
  const manager = corepack
    ? packages.split(" ")[1].split("@")[0]
    : packages.split(" ")[0];
  const command = choice?.command || packages;
  const venv = choice?.runtime === "venv";
  const pip = choice?.runtime === "pip";
  const pythonStep = report.pythonPackages?.command
    ? {
        runtime: "pip",
        command: report.pythonPackages.command,
        packages: report.pythonPackages.packages,
      }
    : null;
  const append = (line) => write((old) => [...old.slice(-199), line]);
  React.useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lines]);
  async function start() {
    setScanError("");
    setRetry(false);
    status("running");
    write(["$ " + command]);
    if (simulated) {
      await new Promise((resolve) => setTimeout(resolve, 550));
      append("Demo complete. No files changed.");
      update({
        ...report,
        checks: report.checks.map((c) =>
          c.name === "Project packages" ? { ...c, ok: true } : c,
        ),
        steps: report.steps.filter((s) => s.command !== "npm install"),
      });
      status("complete");
      return;
    }
    const output = new Channel();
    output.onmessage = append;
    try {
      await invoke("install", {
        path: report.path,
        runtime: choice?.runtime ?? null,
        preview: pip ? command : choice ? null : packages,
        output,
      });
      append(
        choice && !venv && !pip
          ? "WinGet finished. Restart Hatch to refresh PATH, then scan again."
          : "Setup finished. Checking the project again...",
      );
    } catch (e) {
      append(String(e));
      append("Check for partial changes before retrying.");
      status("failed");
      return;
    }
    try {
      const fresh = await invoke("scan", { path: report.path });
      if (pip && fresh.pythonPackages?.command === command)
        reviewedPython?.(command);
      update(fresh);
      if (!choice || venv)
        append(
          venv
            ? fresh.pythonEnv
              ? "Environment created in .venv."
              : "Verify the environment manually."
            : fresh.checks.find((c) => c.name === "Project packages")?.ok
              ? "Project packages detected."
              : "Package files were not detected. Review the installation output.",
        );
      status("complete");
    } catch (e) {
      setScanError(String(e));
      status("scanFailed");
    }
  }
  const ready = ["Node.js", manager].every((name) =>
    report.checks.some((c) => c.name === name && c.ok),
  );
  const available = !!packages;
  const next =
    state === "complete" && !simulated
      ? pip && report.pythonPackages?.command !== command
        ? {
            message:
              "The requirements or environment changed during setup. Review them again before starting.",
          }
        : afterSetup(report, guide, choice?.runtime || "packages")
      : null;
  const retryable =
    state === "failed" && !choice && hint(lines)?.recovery === "retry";
  async function recover() {
    const installed = state === "scanFailed";
    status("checking");
    setScanError("");
    try {
      const fresh = await invoke("scan", { path: report.path });
      if (installed && pip && fresh.pythonPackages?.command === command)
        reviewedPython?.(command);
      update(fresh);
      if (installed) {
        status("complete");
        return;
      }
      if (retryable && canReviewRetry(fresh, command)) {
        setRetry(true);
        status("review");
        dialog.current.scrollTop = 0;
        return;
      }
      if (
        !choice &&
        fresh.checks.some((c) => c.name === "Project packages" && c.ok)
      ) {
        status("partial");
        return;
      }
      dialog.current.close();
    } catch (e) {
      setScanError(String(e));
      status(installed ? "scanFailed" : "failed");
    }
  }
  function proceed() {
    if (next.action === "launch") {
      dialog.current.close();
      launchButton.current?.click();
      return;
    }
    const step =
      next.action === "pip"
        ? pythonStep
        : next.action === "runtime"
          ? report.steps.find((s) => s.runtime === guide.runtime)
          : null;
    if (!step && next.action === "runtime") return;
    choose(step);
    write([]);
    status("review");
    dialog.current.scrollTop = 0;
    dialog.current.focus();
  }
  return (
    <>
      <EnvironmentSettings
        visible={!guided || guide.action === "settings"}
        report={report}
        update={update}
      />
      {report.steps
        .filter((s) => s.runtime && s.runtime === guide.runtime)
        .map((step) => (
          <button
            className={
              guide.picker ? "launch runtime" : "primary launch runtime"
            }
            key={step.runtime}
            onClick={() => {
              choose(step);
              status("review");
              dialog.current.showModal();
            }}
          >
            Review {step.runtime === "rustc" ? "Rust" : step.runtime}{" "}
            installation <ArrowRight />
          </button>
        ))}
      {(!guided || guide.action === "venv") &&
        report.pythonEnv === false &&
        !report.pythonPackages?.blocked &&
        report.checks.some((c) => c.name === "Python" && c.ok) && (
          <button
            className="primary launch runtime"
            onClick={() => {
              choose({ runtime: "venv", command: "python -I -m venv .venv" });
              status("review");
              dialog.current.showModal();
            }}
          >
            Create Python environment
          </button>
        )}
      {(!guided || guide.action === "pip") && pythonStep ? (
        <button
          className="primary launch"
          onClick={() => {
            choose(pythonStep);
            status("review");
            dialog.current.showModal();
          }}
        >
          Review Python packages <ArrowRight />
        </button>
      ) : (!guided || guide.action === "launch") &&
        report.pythonPackages?.manual ? (
        <p>{report.pythonPackages.manual}</p>
      ) : (
        !guided &&
        report.pythonEnv === true && <p>Python environment detected in .venv</p>
      )}
      {available && guide.action === "packages" && (
        <button
          className="primary launch"
          disabled={!ready}
          onClick={() => {
            choose(null);
            status("review");
            dialog.current.showModal();
          }}
        >
          {report.missingPackages?.length
            ? "Review package repair"
            : simulated
              ? "Preview install"
              : ready
                ? guided || report.launch?.desktop
                  ? "Review download"
                  : "Review " + manager + " install"
                : "Check Node.js and " + manager + " first"}
          <ArrowRight />
        </button>
      )}
      <dialog
        ref={dialog}
        aria-labelledby="install-heading"
        onClose={() => {
          status("idle");
          setRetry(false);
          setScanError("");
        }}
        onCancel={(e) => {
          if (running || checking) e.preventDefault();
        }}
      >
        <small>{simulated ? "SIMULATION" : "PROJECT SETUP"}</small>
        <h2 id="install-heading">
          {
            {
              review: pip
                ? "Review Python packages"
                : retry
                  ? "Try installing the packages again?"
                  : choice || simulated
                    ? "Review installation"
                    : "Install project packages?",
              checking: "Checking the project…",
              scanFailed: "Installation finished, but the project check failed",
              running: pip
                ? "Installing and checking Python packages…"
                : venv
                  ? "Creating .venv..."
                  : choice
                    ? "Installing the required tool…"
                    : "Installing packages...",
              complete: pip
                ? "Python packages installed and checked"
                : "Installation finished",
              partial: "Packages may be incomplete",
              failed: "Installation stopped",
            }[state]
          }
        </h2>

        <strong className="setupName">{report.name || report.path}</strong>
        {state === "review" ? (
          <SetupReview
            report={report}
            command={command}
            choice={choice}
            manager={manager}
            corepack={corepack}
            simulated={simulated}
            retry={retry}
          />
        ) : (
          <>
            {running && (
              <>
                <progress aria-label="Installation in progress" />
                <p role="status">
                  {choice && !venv && !pip
                    ? "Check for a Windows setup prompt."
                    : "This can take a few minutes. Leave Hatch open."}
                </p>
              </>
            )}
            {checking ? (
              <p role="status">Scanning the project folder…</p>
            ) : state === "failed" ||
              state === "scanFailed" ||
              state === "partial" ? (
              <>
                {state === "partial" ? (
                  <p role="status">
                    Setup stopped after downloading some files. Check the
                    project instructions before starting the app.
                  </p>
                ) : state === "failed" ? (
                  <Troubleshooting
                    stage="Setup"
                    lines={lines}
                    outputLabel="Installation output and support"
                  />
                ) : (
                  <p>
                    Retry the check to see what’s ready. Hatch won’t install
                    anything again.
                  </p>
                )}
                {scanError && (
                  <>
                    <p role="alert">
                      Hatch couldn’t check this folder. Make sure it’s still
                      available.
                    </p>
                    <details>
                      <summary>Project check error</summary>
                      <pre>{scanError}</pre>
                    </details>
                  </>
                )}
                {state !== "failed" && (
                  <details>
                    <summary>Installation output</summary>
                    <pre>{lines.join("\n")}</pre>
                  </details>
                )}
              </>
            ) : next ? (
              <>
                <p role="status">
                  <strong>{next.message}</strong>
                </p>
                {next.detail && <p>{next.detail}</p>}
                <details>
                  <summary>Installation output</summary>
                  <pre>{lines.join("\n")}</pre>
                </details>
              </>
            ) : (
              <details className="setupInfo">
                <summary>Installation output</summary>
                <pre ref={log} role="log">
                  {lines.join("\n")}
                </pre>
              </details>
            )}
          </>
        )}
        <div className="choices">
          {!running && !checking && (
            <button
              className={guided && next && !next.action ? "primary" : undefined}
              onClick={() => dialog.current.close()}
            >
              {state === "review"
                ? "Cancel"
                : state === "complete" && !simulated
                  ? launchButton
                    ? guided && guide.action === "settings"
                      ? "Continue to settings"
                      : "Back to setup"
                    : "Back to Help"
                  : "Close"}
            </button>
          )}
          {(state === "failed" || state === "scanFailed") && (
            <button className="primary" onClick={recover}>
              {state === "scanFailed"
                ? "Retry project check"
                : retryable
                  ? "Check before retrying"
                  : "Check what still needs setup"}
            </button>
          )}
          {next?.action && (launchButton || next.action !== "launch") && (
            <button className="primary" onClick={proceed}>
              {next.label}
              <ArrowRight />
            </button>
          )}
          {running && !simulated && (
            <button
              onClick={async () => {
                try {
                  await invoke("cancel_install");
                } catch (e) {
                  append(String(e));
                }
              }}
            >
              Stop install
            </button>
          )}
          {state === "review" && (
            <button className="primary" onClick={start}>
              {pip
                ? "Install Python packages"
                : venv
                  ? "Create .venv"
                  : choice
                    ? "Install with WinGet"
                    : simulated
                      ? "Run demo"
                      : "Install packages"}
            </button>
          )}
        </div>
      </dialog>
    </>
  );
}
function App() {
  const findOnOpen = React.useRef(false);
  const locateApp = React.useRef(null);
  const cloneDialog = React.useRef(null);
  const [draft, setDraft] = useState(() => {
    const saved = localStorage.getItem("pendingSource");
    return saved && repoSlug("https://github.com/" + saved) === saved
      ? saved
      : "";
  });
  function rememberSource(value) {
    if (value) localStorage.setItem("pendingSource", value);
    else localStorage.removeItem("pendingSource");
    setDraft(value);
  }
  const repoPicker = React.useRef(null);
  const [profile, setProfile] = useState(null);
  const resumeSearch = React.useRef(null);

  const login = profile?.login;
  React.useEffect(() => {
    if (isTauri())
      invoke("github_profile")
        .then((data) => {
          if (data?.login) setProfile(data);
        })
        .catch(() => {});
  }, []);
  const folderRequest = React.useRef(null);
  const [external, setExternal] = useState("");
  const requestFolder = React.useCallback((folder) => {
    setExternal(folder);
    folderRequest.current.showModal();
  }, []);
  const [r, set] = useState(demo),
    [plan, page] = useState(false),
    [path, input] = useState(""),
    [busy, wait] = useState(false),
    [error, alert] = useState(""),
    [copied, copy] = useState(-1);

  const [projects, change] = useState(loadProjects);
  const [downloadSource, suggestSource] = useState(null);
  const [library, show] = useState(true);
  React.useEffect(() => {
    if (!["discover", "discover-login"].includes(library))
      resumeSearch.current = null;
  }, [library]);

  const [revealApp, reveal] = useState(null);
  const savedApps = useSavedApps(library);
  const [appFilter, filterApp] = useState("");
  const [lastRemoved, setLastRemoved] = React.useState(null);
  const count = projects.length + savedApps.apps.length;
  function manage(app, locate = false) {
    locateApp.current = locate ? app.path : null;
    filterApp(locate ? "" : app.path);
    show("apps");
    see(false);
    alert("");
  }
  async function launchSaved(app) {
    try {
      await savedApps.launch(app.path);
      alert("Asked Windows to open " + app.name + ".");
    } catch (e) {
      alert(String(e));
    }
  }
  const [running, see] = useState(false);
  React.useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [library, running]);
  const runs = useRuns(running);
  function finishFirstRun(path) {
    if (projects.some((p) => p.path === path && p.firstRun))
      save(
        projects.map((p) => (p.path === path ? { ...p, firstRun: false } : p)),
      );
  }
  const started = (path) => {
    const latest = loadProjects();
    if (latest.some((p) => p.path === path))
      save(
        latest.map((p) =>
          p.path === path
            ? { ...p, firstRun: false, lastLaunch: Date.now() }
            : p,
        ),
      );
    runs.select(path.toLowerCase());
    see(true);
    show(false);
    alert("");
  };
  const opener = React.useRef();
  opener.current = open;
  React.useEffect(() => {
    if (!isTauri()) return;
    const off = listen("tauri://drag-drop", (event) => {
      if (
        !document.querySelector("dialog[open]") &&
        event.payload.paths?.length === 1
      )
        opener.current(event.payload.paths[0]);
    }).catch(() => null);
    return () => {
      off.then((fn) => fn?.());
    };
  }, []);
  function save(next) {
    setLastRemoved(!next.length && count === 1 ? projects[0] : null);
    for (const project of projects) {
      if (
        !next.some((p) => p.path.toLowerCase() === project.path.toLowerCase())
      ) {
        localStorage.removeItem("launch:" + project.path.toLowerCase());
        localStorage.removeItem(quickKey(project.path));
      }
    }
    localStorage.launchGroups = JSON.stringify(loadGroups(next));
    localStorage.projects = JSON.stringify(next);
    localStorage.removeItem("recent");
    change(next);
  }
  function update(data) {
    set(data);
    if (data.path !== demo.path) save(record(projects, data));
  }
  function navigate(plan) {
    see(false);
    show(false);
    page(plan);
    alert("");
  }

  const picker = React.useRef(null);
  const [showSupporting, expandSupporting] = useState(false);
  const [found, setFound] = useState(null);
  const recovery = React.useRef(null);
  const [issue, setIssue] = useState(null);
  const [launchReview, review] = useState(null);
  function viewSession(session) {
    runs.select(session.id);
    see(true);
    show(false);
    alert("");
  }
  const favourites = [...projects, ...savedApps.rows].filter((p) => p.pinned);
  async function quickStart(path, reviewOnly = false) {
    if (busy) return;
    wait(true);
    alert("");
    try {
      const data = await invoke("scan", { path });
      update(data);
      if (data.missingPackages?.length) {
        localStorage.removeItem(quickKey(path));
        navigate(false);
        return;
      }
      if (reviewOnly) {
        if (data.steps.length || !data.scripts?.length)
          navigate(data.steps.length > 0);
        else review(data);
        return;
      }
      const target = await approvedTarget(data);
      if (!target) {
        localStorage.removeItem(quickKey(path));
        navigate(data.steps.length > 0);
        alert(
          "This project changed. Review its setup and start command again.",
        );
        return;
      }
      await invoke("start_project", {
        path,
        script: target.name,
        preview: target.body,
      });
      started(path);
    } catch (e) {
      alert(String(e));
    } finally {
      wait(false);
    }
  }
  async function open(
    p,
    exact = false,
    cloned = false,
    slug = null,
    fromLibrary = false,
    launchIssue = null,
  ) {
    if (busy) return;
    wait(true);
    alert("");
    let path;
    try {
      if (!isTauri())
        throw Error(
          "Open the desktop app with npm start to scan local folders.",
        );
      path = p?.trim().replace(/^"|"$/g, "") || (await invoke("choose"));
      if (!path) return;
      if (!exact) {
        const result = await invoke("find_projects", { path });
        expandSupporting(false);
        setFound({ ...result, path, cloned, slug });
        if (!result.choices.length) {
          setIssue({ path, slug, cloned, partial: result.partial });
          recovery.current.showModal();
          return;
        }
        const preferred = Number.isInteger(result.recommended)
          ? result.choices[result.recommended]
          : null;
        if (preferred) {
          path = preferred.path;
        } else if (result.choices.length === 1) {
          path = result.choices[0].path;
        } else {
          picker.current.showModal();
          return;
        }
      }
      const data = await invoke("scan", { path });
      if (cloned) data.firstRun = slug || true;
      update(launchIssue ? { ...data, launchIssue } : data);
      navigate(
        cloned ||
          !!projects.find((p) => p.path === data.path)?.firstRun ||
          !!launchIssue ||
          ((fromLibrary || data.launch?.desktop) && data.steps.length > 0),
      );
      input("");
    } catch (e) {
      if (path) {
        setIssue({ path, slug, cloned, error: String(e) });
        recovery.current.showModal();
      } else alert(String(e));
    } finally {
      wait(false);
    }
  }
  const recoverProject = (path) => open(path, true, false, null, true);
  const [dark, setDark] = useState(localStorage.theme === "dark");
  function changeTheme(next) {
    localStorage.theme = next ? "dark" : "light";
    setDark(next);
  }
  const n = r.steps.length;
  const sample = r.path === demo.path;
  const launchButton = React.useRef(null);
  const toolPicker = React.useRef(null);
  const source = projects.find((p) => p.path === r.path)?.firstRun;
  const guided = !!source && plan && !sample;
  const [pythonReview, markPython] = useState(null);
  const reviewedPython = (command) => markPython({ path: r.path, command });
  const outcome = guided
    ? setupOutcome(r, localStorage.getItem("launch:" + r.path.toLowerCase()))
    : null;
  const guide = guided
    ? firstRunGuide(
        r,
        pythonReview?.path === r.path &&
          pythonReview.command === r.pythonPackages?.command,
      )
    : nextStep(r, sample);
  const [updateAvailable, notifyUpdate] = useState(false);
  const welcome =
    library === true && !count && !savedApps.loading && !savedApps.error;
  const settings = React.useRef(null);
  const [hideOnClose, hide] = useState(localStorage.hideOnClose === "yes");
  const [trayRestart, requestRestart] = useState(null);
  React.useEffect(() => {
    if (!isTauri()) return;
    invoke("close_to_tray", { enabled: hideOnClose }).catch(() =>
      alert("Could not change window behavior."),
    );
  }, [hideOnClose]);
  React.useEffect(() => {
    if (!isTauri()) return;
    const off = listen("tray-project", ({ payload: { action, item } }) => {
      if (document.querySelector("dialog[open]")) {
        alert("Finish the open dialog and try the tray action again.");
        return;
      }
      runs.select(item.id);
      show(false);
      see(true);
      alert("");
      if (action === "restart") requestRestart(item);
    }).catch(() => null);
    return () => {
      off.then((fn) => fn?.());
    };
  }, []);

  return (
    <>
      <aside>
        <strong>
          <img width="144" src={logo} alt="Hatch" />
        </strong>
        {!welcome && library !== true && (
          <>
            <button className="primary" disabled={busy} onClick={() => open()}>
              <Plus />
              Open project
            </button>
            <button
              className="clone"
              disabled={busy}
              onClick={() => cloneDialog.current.showModal()}
            >
              <GitBranch />
              Import from GitHub
            </button>
          </>
        )}

        <QuickFind
          review={(slug) => repoPicker.current({ slug, private: false })}
          apps={savedApps.rows}
          projects={projects}
          sessions={runs.items}
          dark={dark}
          disabled={busy || savedApps.editing || !!savedApps.opening}
          choose={(p, session) =>
            p.app
              ? p.ready
                ? launchSaved(p)
                : manage(p, true)
              : session
                ? viewSession(session)
                : open(p.path, true)
          }
          actions={{
            "Import from GitHub": () => cloneDialog.current.showModal(),
            "Open project folder": () => open(),
            Settings: () => settings.current.showModal(),
            ...Object.fromEntries(
              [
                ["Library", true],
                ["Discover", "discover"],
                ["Installed apps", "apps"],
                ["Downloads", "downloads"],
                ["Updates", "updates"],
                ["GitHub account", "github"],
                ["Help", "doctor"],
              ].map(([label, page]) => [
                label,
                () => {
                  see(false);
                  alert("");
                  filterApp("");
                  show(page);
                },
              ]),
            ),
          }}
        />
        <button
          className={library === true ? "active" : ""}
          onClick={() => {
            alert("");
            show(true);
            see(false);
          }}
        >
          <LibraryBig />
          Library{!!count && <b>{count}</b>}
        </button>
        <button
          disabled={busy}
          className={library === "discover" ? "active" : ""}
          onClick={() => {
            show("discover");
            see(false);
            alert("");
          }}
        >
          <Compass />
          Discover
        </button>
        <button
          className={library === "apps" ? "active" : ""}
          onClick={() => {
            filterApp("");
            show("apps");
            see(false);
            alert("");
          }}
        >
          <AppWindow />
          Installed apps
        </button>
        <button
          className={library === "downloads" ? "active" : ""}
          onClick={() => {
            show("downloads");
            see(false);
            alert("");
          }}
        >
          <DownloadIcon />
          Downloads
        </button>
        {(!sample || (!running && !library)) && (
          <>
            {" "}
            <button
              className={!running && !library && !plan ? "active" : ""}
              onClick={() => navigate(false)}
            >
              <LayoutDashboard />
              Overview
            </button>
            <button
              className={!running && !library && plan ? "active" : ""}
              onClick={() => navigate(true)}
            >
              <ListChecks />
              {source ? "First run" : "Setup plan"} {!!n && <b>{n}</b>}
            </button>
          </>
        )}
        {(!welcome || runs.items.length > 0) && (
          <button
            className={running ? "active" : ""}
            onClick={() => {
              see(true);
              show(false);
              alert("");
            }}
          >
            <Activity />
            Running
            {runs.items.some((x) => x.status === "Running") && (
              <b>{runs.items.filter((x) => x.status === "Running").length}</b>
            )}
          </button>
        )}
        <button
          className={library === "updates" ? "active" : ""}
          disabled={busy}
          onClick={() => {
            show("updates");
            see(false);
            alert("");
          }}
        >
          <RefreshCw />
          Updates
        </button>
        <button
          className={library === "doctor" ? "active" : ""}
          disabled={busy}
          onClick={() => {
            show("doctor");
            see(false);
            alert("");
          }}
        >
          <Stethoscope />
          Help
        </button>
        {!!favourites.length && (
          <div className="favourites">
            <label>Favourites</label>
            {favourites.map((p) => {
              const session = runningSession(p, runs.items);
              return (
                <button
                  key={(p.app ? "app:" : "project:") + p.path}
                  disabled={busy || !!savedApps.opening}
                  title={p.path}
                  onClick={() =>
                    p.app
                      ? p.ready
                        ? launchSaved(p)
                        : manage(p, true)
                      : session
                        ? viewSession(session)
                        : open(p.path, true, false, null, true)
                  }
                >
                  <Star fill="currentColor" />
                  <span className="clip">{p.name}</span>
                  {session && <span className="liveDot" aria-label="Running" />}
                </button>
              );
            })}
          </div>
        )}
        {!library && projects.some((p) => !p.pinned) && (
          <label>Recent projects</label>
        )}
        {!library &&
          projects
            .filter((p) => !p.pinned)
            .slice(0, 3)
            .map(({ path: x }) => (
              <button
                className="recent"
                key={x}
                title={x}
                onClick={() => open(x, true)}
              >
                <FolderOpen />
                <span className="clip">{x.split(/[\\/]/).pop()}</span>
              </button>
            ))}
        <div className="sidebarBottom">
          <button
            disabled={busy}
            className={library === "github" ? "active" : ""}
            title={login || "Sign in with GitHub"}
            onClick={() => {
              show("github");
              see(false);
              alert("");
            }}
          >
            <AccountAvatar profile={profile} />
            <span className="clip">{login ? "@" + login : "Sign in"}</span>
          </button>
          <button onClick={() => settings.current.showModal()}>
            <Settings />
            Settings{updateAvailable && <b>Update</b>}
          </button>
        </div>
      </aside>
      <main className={dark ? "dark" : ""}>
        <DownloadDialog
          openQueue={() => {
            show("downloads");
            see(false);
            alert("");
          }}
          checkRelease={(slug) =>
            repoPicker.current({ slug, private: false, fresh: true })
          }
          openLibrary={(path) => {
            alert("");
            see(false);
            show(true);
            reveal(path);
          }}
          savedApps={savedApps}
          openApps={(source) => {
            suggestSource(source);
            filterApp("");
            show("apps");
            see(false);
            alert("");
          }}
        />
        {launchReview && (
          <Launch
            report={launchReview}
            started={started}
            onRescan={recoverProject}
            autoClose={() => review(null)}
          />
        )}
        <dialog ref={folderRequest} aria-label="Open project folder">
          <h2>Open this folder in Hatch?</h2>
          <p className="location">{external}</p>
          <p>Hatch will scan the folder without starting the app.</p>
          <div className="choices">
            <button onClick={() => folderRequest.current.close()}>
              Cancel
            </button>
            <button
              disabled={busy}
              className="primary"
              onClick={() => {
                folderRequest.current.close();
                open(external);
              }}
            >
              Scan project
            </button>
          </div>
        </dialog>
        <dialog ref={recovery} aria-label="Import help">
          <small>{issue?.cloned ? "DOWNLOAD COMPLETE" : "PROJECT CHECK"}</small>
          <h2>
            {issue?.error
              ? "Hatch couldn't finish the check"
              : "No supported app found here"}
          </h2>
          <p className="location">{issue?.path}</p>
          {issue?.error ? (
            <p role="alert">{issue.error}</p>
          ) : (
            <p>
              This folder might contain documentation, a library, or a project
              with its own setup steps. Look for a README or a ready-made
              download from the author.
            </p>
          )}
          {issue?.partial && (
            <p>
              Some subfolders were skipped. Try opening a folder closer to the
              app.
            </p>
          )}
          {issue?.slug && <ProjectHelp slug={issue.slug} />}
          <div className="choices">
            <button onClick={() => recovery.current.close()}>Close</button>
            <button
              className="primary"
              onClick={() => {
                recovery.current.close();
                open();
              }}
            >
              Choose another folder
            </button>
          </div>
        </dialog>
        <Clone
          login={login}
          draft={draft}
          rememberSource={rememberSource}
          repoPicker={repoPicker}
          openFolder={requestFolder}
          dialog={cloneDialog}
          finish={(folder, slug) => open(folder, false, true, slug)}
        />
        <dialog
          ref={picker}
          aria-labelledby="pick-title"
          className="projectPicker"
        >
          <h2 id="pick-title">Choose a part of this project</h2>
          <p>
            {found?.cloned ? "Saved to " : ""}
            {found?.path}
          </p>
          <p>
            This repository has several parts. For a website, start with the web
            interface. You can open another part later.
          </p>
          <div className="choices">
            {found?.choices
              .filter(
                (choice) =>
                  showSupporting ||
                  !choice.auxiliary ||
                  found.choices.every((c) => c.auxiliary),
              )
              .map((choice) => (
                <button
                  key={choice.path}
                  onClick={() => {
                    picker.current.close();
                    open(choice.path, true, found.cloned, found.slug);
                  }}
                >
                  <span>
                    <strong>{choice.name || "Main folder"}</strong>
                    <span className="folderHint">
                      {choice.auxiliary
                        ? "Supporting files or example. Usually not needed to start."
                        : choice.role === "project" || choice.role === "app"
                          ? folderHint(choice)
                          : choice.hint || folderHint(choice)}
                    </span>
                  </span>
                  <small>{choice.types.join(" + ")}</small>
                </button>
              ))}
          </div>
          {found?.choices.some((c) => c.auxiliary) &&
            found.choices.some((c) => !c.auxiliary) && (
              <button
                aria-expanded={showSupporting}
                onClick={() => expandSupporting(!showSupporting)}
              >
                {showSupporting
                  ? "Hide supporting folders"
                  : "Show supporting folders and examples"}
              </button>
            )}
          {found?.partial && (
            <p>
              Some folders were skipped. Open a deeper folder to search there.
            </p>
          )}
          <button onClick={() => picker.current.close()}>Cancel</button>
        </dialog>
        <dialog ref={settings} className="settingsPanel" aria-label="Settings">
          <h2>Settings</h2>
          <div className="themeChoice" role="group" aria-label="Appearance">
            <strong>Appearance</strong>
            <button aria-pressed={!dark} onClick={() => changeTheme(false)}>
              <Sun />
              Light
            </button>
            <button aria-pressed={dark} onClick={() => changeTheme(true)}>
              <Moon />
              Dark
            </button>
          </div>

          <label className="rememberLaunch">
            <input
              type="checkbox"
              checked={hideOnClose}
              onChange={(e) => {
                localStorage.hideOnClose = e.target.checked ? "yes" : "no";
                hide(e.target.checked);
              }}
            />
            Keep Hatch running when I close the window
          </label>
          <p>
            {hideOnClose
              ? "Projects keep running. To quit, right-click Hatch in the system tray."
              : "Closing Hatch stops running projects. Choose Hide in tray to keep them running."}{" "}
            Installed apps stay open.
          </p>
          <HatchUpdates
            notifyUpdate={notifyUpdate}
            blocked={busy || runs.items.some((x) => x.status === "Running")}
          />
          <Storage saved={savedApps} />
          <details>
            <summary>Open a folder by path</summary>{" "}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                settings.current.close();
                open(path);
              }}
            >
              <input
                placeholder="Paste a project path"
                aria-label="Project path"
                value={path}
                onChange={(e) => input(e.target.value)}
              />
              <button aria-label="Scan folder" disabled={busy || !path.trim()}>
                <ArrowRight />
              </button>
            </form>
          </details>
          <div className="choices">
            <small>Hatch {hatchVersion}</small>
            <button
              className="primary"
              onClick={() => settings.current.close()}
            >
              Done
            </button>
          </div>
        </dialog>
        {trayRestart && (
          <Launch
            onRescan={recoverProject}
            key={trayRestart.pid}
            autoClose={() => requestRestart(null)}
            restart={trayRestart}
            started={started}
            report={{
              path: trayRestart.path,
              steps: [],
              scripts: [
                { name: trayRestart.script, body: trayRestart.preview },
              ],
            }}
          />
        )}
        <header>
          <DownloadStatus />
          {typeof updateAvailable === "string" && (
            <button
              className="downloadStatus"
              onClick={() => settings.current.showModal()}
            >
              <RefreshCw /> Update ready
            </button>
          )}
          <button
            className="trayHide"
            title="Keep running in the system tray"
            onClick={() =>
              invoke("hide_window").catch(() => alert("Could not hide Hatch."))
            }
          >
            <PanelBottomClose />
            Hide in tray
          </button>
          <button
            aria-label={dark ? "Light mode" : "Dark mode"}
            title={dark ? "Light mode" : "Dark mode"}
            onClick={() => changeTheme(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </header>
        <section>
          {(savedApps.removed || savedApps.editError) && (
            <article className="removalNotice" role="status">
              <span>
                {savedApps.editError ||
                  savedApps.removed.name +
                    " removed from Hatch. Files kept on this PC."}
              </span>
              {savedApps.removed && (
                <button
                  disabled={savedApps.editing || !!savedApps.opening}
                  onClick={() =>
                    savedApps.changeShortcut(savedApps.removed, true)
                  }
                >
                  Undo
                </button>
              )}
              <button
                disabled={savedApps.editing}
                onClick={savedApps.dismissRemoval}
              >
                Dismiss
              </button>
            </article>
          )}
          {(busy || error) && (
            <article role="status">{busy ? "Opening project…" : error}</article>
          )}
          {running ? (
            <Running
              library={() => {
                see(false);
                show(true);
                alert("");
              }}
              recover={(path, area) =>
                open(path, true, false, null, true, area)
              }
              busy={busy}
              open={open}
              runs={runs}
              started={started}
            />
          ) : library === "downloads" ? (
            <DownloadCentre
              discover={() => show("discover")}
              review={(slug) =>
                repoPicker.current({ slug, private: false, fresh: true })
              }
            />
          ) : library === "discover" ? (
            <Discover
              projects={projects}
              key={login || "guest"}
              login={login}
              resume={resumeSearch}
              signIn={(search) => {
                resumeSearch.current = search;
                show("discover-login");
              }}
              apps={savedApps.rows}
              busy={busy}
              review={(slug) => repoPicker.current({ slug, private: false })}
              reveal={(path) => {
                reveal(path);
                show(true);
              }}
            />
          ) : library === "github" || library === "discover-login" ? (
            <GitHubAccount
              profile={profile}
              setProfile={(user) => {
                setProfile(user);
                if (user && library === "discover-login") show("discover");
              }}
              back={() =>
                show(library === "discover-login" ? "discover" : true)
              }
              pick={(repo) => repoPicker.current(repo)}
            />
          ) : library === "updates" ? (
            <Updates
              locate={(app) => manage(app, true)}
              library={() => {
                see(false);
                show(true);
                alert("");
              }}
              projects={projects}
              sessions={runs.items}
              save={save}
              open={open}
              disabled={busy}
            />
          ) : library === "doctor" ? (
            <Doctor
              resources={
                <div className="helpLinks">
                  <button
                    onClick={() => {
                      set(demo);
                      navigate(true);
                    }}
                  >
                    <Box />
                    Try a sample project
                  </button>
                  <button
                    title="Open GitHub feedback forms in your browser"
                    onClick={async () => {
                      if (!isTauri()) {
                        window.open(
                          "https://github.com/sklzygit/Hatch/issues/new/choose",
                          "_blank",
                          "noopener,noreferrer",
                        );
                        return;
                      }
                      try {
                        await invoke("open_feedback");
                      } catch {
                        alert(
                          "Visit github.com/sklzygit/Hatch/issues/new/choose to leave feedback.",
                        );
                      }
                    }}
                  >
                    <MessageSquare />
                    Give feedback
                  </button>
                </div>
              }
              projects={projects}
              open={open}
              Install={Install}
              apps={(path) => {
                locateApp.current = path;
                filterApp("");
                show("apps");
              }}
              onChecked={(data) => save(record(projects, data))}
              apply={(data) => {
                set(data);
                navigate(
                  data.steps.length > 0 || data.checks.some((c) => !c.ok),
                );
              }}
            />
          ) : library === "apps" ? (
            <Apps
              key={appFilter}
              saved={savedApps}
              filter={appFilter}
              locateApp={locateApp}
              findOnOpen={findOnOpen}
              suggestion={downloadSource}
              dismiss={() => suggestSource(null)}
            />
          ) : library && !count && savedApps.loading ? (
            <p role="status">Loading library…</p>
          ) : welcome ? (
            <>
              {" "}
              {lastRemoved && (
                <article role="status">
                  Removed {lastRemoved.name} from the library.{" "}
                  <button onClick={() => save([lastRemoved])}>Undo</button>
                </article>
              )}
              <Welcome
                busy={busy}
                open={open}
                check={(slug) => repoPicker.current({ slug, private: false })}
                draft={draft}
                forget={() => rememberSource("")}
                resume={() =>
                  repoPicker.current({
                    slug: draft,
                    private: false,
                    resuming: true,
                  })
                }
                find={() => {
                  findOnOpen.current = true;
                  filterApp("");
                  alert("");
                  show("apps");
                }}
                sample={() => {
                  set(demo);
                  navigate(true);
                }}
              />
            </>
          ) : library ? (
            <Library
              revealApp={revealApp}
              reveal={reveal}
              importRepo={() => cloneDialog.current.showModal()}
              findApps={() => {
                findOnOpen.current = true;
                filterApp("");
                alert("");
                show("apps");
              }}
              saved={savedApps}
              manage={manage}
              launch={launchSaved}
              quickStart={quickStart}
              viewSession={viewSession}
              review={(path) => quickStart(path, true)}
              sessions={runs.items}
              started={started}
              projects={projects}
              save={save}
              open={open}
              busy={busy}
            />
          ) : (
            <>
              <div className="hero">
                <img className="stack" src={mascot} alt="" />
                <small>
                  {sample
                    ? "DEMO WORKSPACE"
                    : guided
                      ? "PROJECT SETUP"
                      : projectKind(r).toUpperCase()}
                </small>
                <h1 title={r.path} className="clip">
                  {r.name || r.path}
                </h1>
              </div>
              {found?.choices.some((c) => c.path === r.path) && (
                <div className="importContext">
                  {found.choices.length > 1 && (
                    <>
                      <span>
                        Selected{" "}
                        {found.choices.find((c) => c.path === r.path)?.name ||
                          "the main folder"}
                      </span>
                      <button onClick={() => picker.current.showModal()}>
                        Change folder
                      </button>
                    </>
                  )}
                  {!guided && found.slug && !r.scripts?.length && (
                    <ProjectHelp slug={found.slug} />
                  )}
                </div>
              )}
              {!sample && !plan && projectKind(r) === "Web interface" && (
                <p className="desktopNotice">
                  Opens in your browser on this PC.
                </p>
              )}
              {!guided && r.tags.includes("Electron") && (
                <p className="desktopNotice">
                  Electron may require a separate runtime download. Hatch skips
                  install scripts. Check the project instructions if the desktop
                  app cannot start.
                </p>
              )}
              {!guided && r.launch?.desktop && (
                <p className="desktopNotice">
                  Opens in its own window. The first start can take a few
                  minutes.
                </p>
              )}
              {!guided && !!r.missingPackages?.length && (
                <p role="alert">
                  Hatch couldn’t find {r.missingPackages.join(", ")}. Review the
                  project instructions before starting.
                </p>
              )}
              {guided ? (
                outcome && <p className="setupOutcome">{outcome}</p>
              ) : (
                <div className="heading">
                  <h2>{plan ? "Setup plan" : "Project status"}</h2>
                  {!sample && (
                    <ProjectTerminal key={"terminal:" + r.path} path={r.path} />
                  )}
                  {!busy && !sample && !plan && (
                    <Launch
                      onRescan={recoverProject}
                      key={"launch:" + r.path}
                      report={r}
                      started={started}
                    />
                  )}
                  {!sample && (
                    <button onClick={() => open(r.path, true)} disabled={busy}>
                      <RefreshCw />
                      Rescan
                    </button>
                  )}
                </div>
              )}
              {plan ? (
                <>
                  <div className="panel setupGuide">
                    <div aria-live="polite">
                      {guided ? (
                        <FirstRunProgress report={r} guide={guide} />
                      ) : (
                        <>
                          <small>
                            {sample ? "PRACTICE" : "YOUR NEXT STEP"} &middot;{" "}
                            {r.checks.length - n} of {r.checks.length} checks
                            passed
                          </small>
                          <progress
                            aria-label="Checks passed"
                            value={r.checks.length - n}
                            max={r.checks.length || 1}
                          />
                        </>
                      )}
                      <h3>{guide.title}</h3>
                      <p>{guide.text}</p>
                      {guide.detail && (
                        <p>
                          <strong>{guide.detail}</strong>
                        </p>
                      )}
                    </div>
                    {guided &&
                      guide.action === "packages" &&
                      r.tags.includes("Electron") && (
                        <p>
                          Some desktop apps need extra setup after this
                          download.
                        </p>
                      )}
                    {guide.picker && !busy && (
                      <button
                        className="primary"
                        onClick={() => {
                          const panel = toolPicker.current;
                          panel.open = true;
                          const select = panel.querySelector(
                            '[data-tool="' + guide.picker + '"]',
                          );
                          select?.focus();
                          select?.scrollIntoView({ block: "center" });
                        }}
                      >
                        {guide.pickerLabel}
                        <ArrowRight />
                      </button>
                    )}
                    {!busy && (
                      <Install
                        key={"setup:" + r.path}
                        report={r}
                        update={update}
                        guide={guide}
                        guided={guided}
                        reviewedPython={reviewedPython}
                        launchButton={launchButton}
                      />
                    )}
                    {guide.action === "launch" && !busy && (
                      <Launch
                        onRescan={recoverProject}
                        trigger={launchButton}
                        guided={guided}
                        key={"start:" + r.path}
                        report={r}
                        started={started}
                      />
                    )}
                    {guided && !busy && (
                      <>
                        {guide.action === "pip" && (
                          <button
                            onClick={() =>
                              reviewedPython(r.pythonPackages.command)
                            }
                          >
                            Already installed
                          </button>
                        )}
                        {typeof source === "string" &&
                          (!guide.action ||
                            guide.action === "instructions" ||
                            guide.action === "manual" ||
                            guide.action === "settings") && (
                            <ProjectHelp slug={source} instructionsOnly />
                          )}
                        <div className="firstRunFooter">
                          <button
                            disabled={busy}
                            onClick={() => open(r.path, true)}
                          >
                            <RefreshCw />
                            Check again
                          </button>
                          <button onClick={() => show(true)}>
                            Finish later
                          </button>
                          <button
                            onClick={() => {
                              finishFirstRun(r.path);
                              page(false);
                            }}
                          >
                            Use project overview
                          </button>
                        </div>
                      </>
                    )}
                    {guide.action === "demo" && (
                      <button
                        className="primary"
                        onClick={() =>
                          update({
                            ...r,
                            steps: [],
                            checks: r.checks.map((c) => ({ ...c, ok: true })),
                          })
                        }
                      >
                        Finish example
                      </button>
                    )}
                    {sample && !n && (
                      <button onClick={() => update(demo)}>Try again</button>
                    )}
                  </div>
                  {guided &&
                    !!r.missingPackages?.length &&
                    guide.action !== "packages" && (
                      <details className="setupChecklist">
                        <summary>Missing packages</summary>
                        <p>{r.missingPackages.join(", ")}</p>
                      </details>
                    )}
                  {n > 0 && (
                    <details className="setupChecklist">
                      <summary>Setup order and commands ({n})</summary>
                      {setupQueue(r).map(({ title, command, runtime }, i) => (
                        <article key={i}>
                          {i + 1}. {title}
                          {command && (
                            <button
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(
                                    command === "npm install"
                                      ? installCommand
                                      : command,
                                  );
                                  copy(i);
                                  setTimeout(() => copy(-1), 1400);
                                } catch {
                                  alert(
                                    "Select and copy the command manually.",
                                  );
                                }
                              }}
                            >
                              {command === "npm install" ||
                              command === r.packageInstall
                                ? "Copy install command"
                                : runtime
                                  ? "Copy WinGet command"
                                  : command}
                              {copied === i ? <Check /> : <Copy />}
                            </button>
                          )}
                        </article>
                      ))}
                    </details>
                  )}
                </>
              ) : (
                <>
                  <div className="panel">
                    <div className="summary">
                      <strong>
                        {n
                          ? n +
                            " setup " +
                            (n === 1 ? "step" : "steps") +
                            " remaining"
                          : r.missingPackages?.length
                            ? "Check packages"
                            : "All checks passed"}
                      </strong>
                      <button onClick={() => page(true)}>
                        {source ? "Continue setup" : "View setup plan"}{" "}
                        <ArrowRight />
                      </button>
                    </div>
                    <details className="checksFold">
                      <summary>Technical details</summary>
                      <div className="tags">
                        {r.tags.map((t) => (
                          <code key={t}>{t}</code>
                        ))}
                      </div>
                      {r.checks.map((c) => (
                        <div className="row" key={c.name}>
                          <i className={c.ok ? "" : "warn"}>
                            {c.ok ? <Check /> : <Minus />}
                          </i>
                          {c.name}
                          <small>{c.detail || "—"}</small>
                          <em className={c.ok ? "" : "warn"}>
                            {c.ok ? "Ready" : "Needs setup"}
                          </em>
                        </div>
                      ))}
                    </details>
                  </div>
                </>
              )}
              {(!guided || guide.picker) && r.runtimes?.length > 0 && (
                <details ref={toolPicker} className="setupChecklist runtimes">
                  <summary>Choose project tools</summary>
                  <p>
                    Choose an installed tool for this folder until Hatch closes.
                    Windows defaults stay unchanged. A project .venv takes
                    precedence for Python launches.
                  </p>
                  {r.runtimes.map((runtime) => (
                    <label key={runtime.tool}>
                      {runtime.label}
                      <select
                        disabled={busy}
                        data-tool={runtime.tool}
                        value={runtime.selected || ""}
                        onChange={async (e) => {
                          const dir = e.target.value || null;
                          wait(true);
                          try {
                            await invoke("select_runtime", {
                              path: r.path,
                              tool: runtime.tool,
                              dir,
                            });
                            update(await invoke("scan", { path: r.path }));
                            alert("");
                          } catch (err) {
                            alert(String(err));
                          } finally {
                            wait(false);
                          }
                        }}
                      >
                        <option value="">Windows default</option>
                        {runtime.choices.map((c) => (
                          <option key={c.path} value={c.path}>
                            {c.source} / {c.path}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </details>
              )}
              {!guided && r.suggestions?.length > 0 && (
                <details className="setupChecklist">
                  <summary>
                    Other tools this project may use ({r.suggestions.length})
                  </summary>
                  <p>
                    Check the README to see which tools you need. These checks
                    do not block startup.
                  </p>
                  {r.suggestions.map((item) => (
                    <article key={item.name}>
                      {item.name} &middot; {item.detail}
                    </article>
                  ))}
                </details>
              )}
            </>
          )}
        </section>
      </main>
    </>
  );
}
createRoot(document.querySelector("#root")).render(
  <DownloadProvider>
    <App />
  </DownloadProvider>,
);
