import Apps from "./Apps.jsx";
import { ProjectHelp } from "./Onboarding.jsx";
import { Welcome, Updates } from "./Home.jsx";
import { quickKey, approvedTarget, projectKind } from "./projects.js";
import ProjectTerminal from "./ProjectTerminal.jsx";
import { hatchVersion } from "./diagnostics.js";
import Troubleshooting from "./Troubleshooting.jsx";
import { folderHint, nextStep, setupQueue } from "./setup.js";
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import {
  Activity,
  Settings,
  PanelBottomClose,
  AppWindow,
  MessageSquare,
  GitBranch,
  Moon,
  Sun,
  LibraryBig,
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
import { record, loadProjects, loadGroups } from "./projects";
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
function Install({ report, update, guide }) {
  const dialog = React.useRef(null),
    log = React.useRef(null);
  const [lines, write] = useState([]),
    [state, status] = useState("review");
  const simulated = report.path === demo.path;
  const running = state === "running";
  const [choice, choose] = useState(null);
  const packages = report.packageInstall || (simulated ? installCommand : "");
  const corepack = packages.startsWith("corepack ");
  const manager = corepack
    ? packages.split(" ")[1].split("@")[0]
    : packages.split(" ")[0];
  const command = choice?.command || packages;
  const venv = choice?.runtime === "venv";
  const append = (line) => write((old) => [...old.slice(-199), line]);
  React.useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lines]);
  async function start() {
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
        preview: choice ? null : packages,
        output,
      });
      if (choice && !venv) {
        append(
          "WinGet finished. Restart Hatch to refresh PATH, then scan again.",
        );
        const fresh = await invoke("scan", { path: report.path });
        update(fresh);
        status("complete");
        return;
      }
      append("Setup finished. Checking the project again...");
    } catch (e) {
      append(String(e));
      append("Check for partial changes before retrying.");
      status("failed");
      return;
    }
    try {
      const fresh = await invoke("scan", { path: report.path });
      update(fresh);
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
      append("Rescan failed: " + String(e));
      status("failed");
    }
  }
  const ready = ["Node.js", manager].every((name) =>
    report.checks.some((c) => c.name === name && c.ok),
  );
  const available = !!packages;
  return (
    <>
      {report.steps
        .filter((s) => s.runtime && s.runtime === guide.runtime)
        .map((step) => (
          <button
            className="primary launch runtime"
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
      {report.pythonEnv === false &&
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
      {report.pythonEnv === true && <p>Python environment detected in .venv</p>}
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
          {simulated
            ? "Preview install"
            : ready
              ? report.launch?.desktop
                ? "Review download"
                : "Review " + manager + " install"
              : "Check Node.js and " + manager + " first"}
          <ArrowRight />
        </button>
      )}
      <dialog
        ref={dialog}
        aria-labelledby="install-heading"
        onCancel={(e) => {
          if (running) e.preventDefault();
        }}
      >
        <small>{simulated ? "SIMULATION" : "PROJECT SETUP"}</small>
        <h2 id="install-heading">
          {
            {
              review: "Review installation",
              running: venv
                ? "Creating .venv..."
                : choice
                  ? "Running WinGet..."
                  : "Installing packages...",
              complete: "Installation finished",
              failed: "Installation stopped",
            }[state]
          }
        </h2>
        <div className="location">
          <FolderOpen />
          {report.path}
        </div>
        {state === "review" ? (
          <>
            {!choice && corepack && (
              <p>
                Approving this step lets Corepack download and run{" "}
                {packages.split(" ")[1]} for this project. Review the version
                and project configuration first.
              </p>
            )}
            <pre>$ {command}</pre>
            <p>
              {venv
                ? "Create a new .venv folder using Python on PATH. Existing folders are never overwritten. No project dependencies will be installed."
                : choice
                  ? "WinGet will download " +
                    choice.packageId +
                    " and run its installer on this PC. It can change PATH and may request administrator permission. Stopping WinGet may leave the installer running. Review any Windows prompts and restart Hatch afterwards."
                  : simulated
                    ? "This walkthrough uses sample data. Nothing will be installed."
                    : "Only approve a project and configuration you trust. " +
                      manager +
                      " can download code, update project files and create a lockfile. Installation scripts are skipped. Packages may need additional setup."}
            </p>
          </>
        ) : (
          <>
            {running && (
              <>
                <progress aria-label="Installation in progress" />
                <p role="status">
                  {lines.length} updates received. The installer is still
                  working.
                </p>
              </>
            )}
            <pre ref={log} role="log">
              {lines.join("\n")}
            </pre>
          </>
        )}
        {state === "failed" && (
          <>
            <Troubleshooting stage="Setup" lines={lines} />
            <button
              onClick={async () => {
                try {
                  const fresh = await invoke("scan", { path: report.path });
                  update(fresh);
                  dialog.current.close();
                } catch (e) {
                  append(String(e));
                }
              }}
            >
              Check what still needs setup
            </button>
          </>
        )}
        <div className="choices">
          {!running && (
            <button onClick={() => dialog.current.close()}>
              {state === "review"
                ? "Cancel"
                : state === "complete" && !simulated
                  ? "Back to setup"
                  : "Close"}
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
              {venv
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
  const cloneDialog = React.useRef(null);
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

  const [running, see] = useState(false);
  const runs = useRuns(running);
  const started = (path) => {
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
  const [found, setFound] = useState(null);
  const recovery = React.useRef(null);
  const [issue, setIssue] = useState(null);
  async function quickStart(path) {
    if (busy) return;
    wait(true);
    alert("");
    try {
      const data = await invoke("scan", { path });
      update(data);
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
      update(data);
      navigate(
        (fromLibrary || cloned || data.launch?.desktop) &&
          data.steps.length > 0,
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
  const [dark, setDark] = useState(localStorage.theme === "dark");
  const n = r.steps.length;
  const sample = r.path === demo.path;
  const guide = nextStep(r, sample);
  const [updateAvailable, notifyUpdate] = useState(false);
  const welcome = library === true && !projects.length;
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
        {!welcome && (
          <>
            {" "}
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

        <button
          className={library === true ? "active" : ""}
          onClick={() => {
            alert("");
            show(true);
            see(false);
          }}
        >
          <LibraryBig />
          Library{!!projects.length && <b>{projects.length}</b>}
        </button>
        <button
          className={library === "apps" ? "active" : ""}
          onClick={() => {
            show("apps");
            see(false);
            alert("");
          }}
        >
          <AppWindow />
          Apps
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
              Setup plan {!!n && <b>{n}</b>}
            </button>
          </>
        )}
        <button
          className={running ? "active" : ""}
          onClick={() => {
            see(true);
            show(false);
            alert("");
          }}
        >
          <Activity />
          Processes
          {runs.items.some((x) => x.status === "Running") && (
            <b>{runs.items.filter((x) => x.status === "Running").length}</b>
          )}
        </button>
        {!!projects.length && !library && <label>Recent projects</label>}
        {!library &&
          projects.slice(0, 3).map(({ path: x }) => (
            <button key={x} title={x} onClick={() => open(x, true)}>
              <FolderOpen />
              <span className="clip">{x.split(/[\\/]/).pop()}</span>
            </button>
          ))}
        <button
          className="feedback"
          onClick={() => settings.current.showModal()}
        >
          <Settings />
          Settings{updateAvailable && <b>Update</b>}
        </button>
      </aside>
      <main className={dark ? "dark" : ""}>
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
          openApps={(source) => {
            suggestSource(source);
            cloneDialog.current.close();
            show("apps");
            see(false);
            alert("");
          }}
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
            {found?.choices.map((choice) => (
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
          {found?.partial && (
            <p>
              Some folders were skipped. Open a deeper folder to search there.
            </p>
          )}
          <button onClick={() => picker.current.close()}>Cancel</button>
        </dialog>
        <dialog ref={settings} className="settingsPanel" aria-label="Settings">
          <h2>Settings</h2>
          <label className="rememberLaunch">
            <input
              type="checkbox"
              checked={hideOnClose}
              onChange={(e) => {
                localStorage.hideOnClose = e.target.checked ? "yes" : "no";
                hide(e.target.checked);
              }}
            />
            Keep Hatch in the tray when I close the window
          </label>
          <p>
            {hideOnClose
              ? "Closing the window keeps projects running. Right-click Hatch in the tray to quit."
              : "Closing Hatch stops the projects it started. Use Hide in tray to keep them running."}{" "}
            Apps launched from Apps stay open.
          </p>
          <Updates notifyUpdate={notifyUpdate} />
          <details>
            <summary>Open by folder path</summary>{" "}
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
              <button aria-label="Scan folder" disabled={busy}>
                <ArrowRight />
              </button>
            </form>
          </details>
          <button
            onClick={() => {
              settings.current.close();
              set(demo);
              navigate(false);
            }}
          >
            <Box />
            Sample project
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

          <div className="choices">
            <small>Hatch {hatchVersion}</small>
            <button onClick={() => settings.current.close()}>Close</button>
          </div>
        </dialog>
        {trayRestart && (
          <Launch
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
            onClick={() => {
              localStorage.theme = dark ? "light" : "dark";
              setDark(!dark);
            }}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
        </header>
        <section>
          {(busy || error) && (
            <article role="status">{busy ? "Opening project…" : error}</article>
          )}
          {running ? (
            <Running open={open} runs={runs} started={started} />
          ) : library === "apps" ? (
            <Apps
              suggestion={downloadSource}
              dismiss={() => suggestSource(null)}
            />
          ) : library && !projects.length ? (
            <Welcome
              busy={busy}
              open={open}
              clone={() => cloneDialog.current.showModal()}
              sample={() => {
                set(demo);
                navigate(false);
              }}
            />
          ) : library ? (
            <Library
              quickStart={quickStart}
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
                  {sample ? "DEMO WORKSPACE" : projectKind(r).toUpperCase()}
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
                  {found.slug && !r.scripts?.length && (
                    <ProjectHelp slug={found.slug} />
                  )}
                </div>
              )}
              {!sample && !plan && projectKind(r) === "Web interface" && (
                <p className="desktopNotice">
                  Opens in your browser on this PC.
                </p>
              )}
              {r.tags.includes("Electron") && (
                <p className="desktopNotice">
                  Electron may require a separate runtime download. Hatch skips
                  install scripts. Check the project instructions if the desktop
                  app cannot start.
                </p>
              )}
              {r.launch?.desktop && (
                <p className="desktopNotice">
                  Opens in its own window. The first start can take a few
                  minutes.
                </p>
              )}
              <div className="heading">
                <h2>{plan ? "Setup plan" : "Project status"}</h2>
                {!sample && <ProjectTerminal key={r.path} path={r.path} />}
                {!busy && !sample && !plan && (
                  <Launch key={r.path} report={r} started={started} />
                )}
                {!sample && (
                  <button onClick={() => open(r.path, true)} disabled={busy}>
                    <RefreshCw />
                    Rescan
                  </button>
                )}
              </div>
              {plan ? (
                <>
                  <div className="panel setupGuide">
                    <div aria-live="polite">
                      <small>
                        {sample ? "PRACTICE" : "YOUR NEXT STEP"} &middot;{" "}
                        {r.checks.length - n} of {r.checks.length} checks passed
                      </small>
                      <progress
                        aria-label="Checks passed"
                        value={r.checks.length - n}
                        max={r.checks.length || 1}
                      />
                      <h3>{guide.title}</h3>
                      <p>{guide.text}</p>
                      {guide.detail && (
                        <p>
                          <strong>{guide.detail}</strong>
                        </p>
                      )}
                    </div>
                    {!busy && (
                      <Install
                        key={r.path}
                        report={r}
                        update={update}
                        guide={guide}
                      />
                    )}
                    {guide.action === "launch" && !busy && (
                      <Launch key={r.path} report={r} started={started} />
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
                          : "All checks passed"}
                      </strong>
                      <button onClick={() => page(true)}>
                        View setup plan <ArrowRight />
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
              {r.runtimes?.length > 0 && (
                <details className="setupChecklist runtimes">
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
              {r.suggestions?.length > 0 && (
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
createRoot(document.querySelector("#root")).render(<App />);
