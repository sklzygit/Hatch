import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import {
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
  ChevronRight,
  Box,
  Terminal,
  ShieldCheck,
  ArrowRight,
  Plus,
} from "lucide-react";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./style.css";
import Library from "./Library";
import { record, loadProjects } from "./projects";
import logo from "./brand/hatch-on-dark.svg";
import mascot from "./brand/symbol.svg";
import { Clone, Launch } from "./Onboarding";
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
function Install({ report, update }) {
  const dialog = React.useRef(null),
    log = React.useRef(null);
  const [lines, write] = useState([]),
    [state, status] = useState("review");
  const simulated = report.path === demo.path;
  const running = state === "running";
  const [choice, choose] = useState(null);
  const command = choice?.command || installCommand;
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
        output,
      });
      if (choice) {
        append(
          "WinGet finished. Restart Hatch to refresh PATH, then scan again.",
        );
        status("complete");
        return;
      }
      append("npm finished. Checking the project again...");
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
        fresh.checks.find((c) => c.name === "Project packages")?.ok
          ? "Project packages detected."
          : "No node_modules found. Review your package configuration.",
      );
      status("complete");
    } catch (e) {
      append("Rescan failed: " + String(e));
      status("failed");
    }
  }
  const ready = ["Node.js", "npm"].every((name) =>
    report.checks.some((c) => c.name === name && c.ok),
  );
  const available = report.steps.some((s) => s.command === "npm install");
  return (
    <>
      {report.steps
        .filter((s) => s.runtime)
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
            Review {step.packageId} <ArrowRight />
          </button>
        ))}
      {available && (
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
              ? "Review npm install"
              : "Resolve Node.js and npm first"}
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
              running: choice ? "Running WinGet..." : "Installing packages...",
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
            <pre>$ {command}</pre>
            <p>
              {choice
                ? "WinGet will download " +
                  choice.packageId +
                  " and run its installer on this PC. It can change PATH and may request administrator permission. Stopping WinGet may leave the installer running. Review any Windows prompts and restart Hatch afterwards."
                : simulated
                  ? "This walkthrough uses sample data. Nothing will be installed."
                  : "Only continue if you trust this project and its npm configuration. npm may contact registries, download packages and change node_modules, package.json and the lockfile. Lifecycle scripts are disabled. Some packages may require additional setup."}
            </p>
          </>
        ) : (
          <pre ref={log} role="log">
            {lines.join("\n")}
          </pre>
        )}
        <div className="choices">
          {!running && (
            <button onClick={() => dialog.current.close()}>
              {state === "review" ? "Cancel" : "Close"}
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
              {choice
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
  const [r, set] = useState(demo),
    [plan, page] = useState(false),
    [path, input] = useState(""),
    [busy, wait] = useState(false),
    [error, alert] = useState(""),
    [copied, copy] = useState(-1);

  const [projects, change] = useState(loadProjects);
  const [library, show] = useState(projects.length > 0);
  function save(next) {
    localStorage.projects = JSON.stringify(next);
    localStorage.removeItem("recent");
    change(next);
  }
  function update(data) {
    set(data);
    if (data.path !== demo.path) save(record(projects, data));
  }
  function navigate(plan) {
    show(false);
    page(plan);
    alert("");
  }

  async function open(p) {
    if (busy) return;
    wait(true);
    alert("");
    try {
      if (!isTauri())
        throw Error(
          "Open the desktop app with npm start to scan local folders.",
        );
      const path = p?.trim().replace(/^"|"$/g, "") || (await invoke("choose"));
      if (!path) return;
      const data = await invoke("scan", { path });
      update(data);
      navigate(false);
      input("");
    } catch (e) {
      alert(String(e));
    } finally {
      wait(false);
    }
  }
  const [dark, setDark] = useState(localStorage.theme === "dark");
  const n = r.steps.length;
  const sample = r.path === demo.path;
  return (
    <>
      <aside>
        <strong>
          <img width="144" src={logo} alt="Hatch" />
        </strong>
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
          Clone GitHub repo
        </button>
        <label>Workspace</label>
        <button
          className={library ? "active" : ""}
          onClick={() => {
            alert("");
            show(true);
          }}
        >
          <LibraryBig />
          Library<b>{projects.length}</b>
        </button>
        <button
          className={!library && !plan ? "active" : ""}
          onClick={() => navigate(false)}
        >
          <LayoutDashboard />
          Overview
        </button>
        <button
          className={!library && plan ? "active" : ""}
          onClick={() => navigate(true)}
        >
          <ListChecks />
          Setup plan <b>{n}</b>
        </button>
        <label>Recent projects</label>
        {projects.slice(0, 4).map(({ path: x }) => (
          <button key={x} title={x} onClick={() => open(x)}>
            <FolderOpen />
            <span className="clip">{x.split(/[\\/]/).pop()}</span>
          </button>
        ))}
        <button
          onClick={() => {
            set(demo);
            navigate(false);
            alert("");
          }}
        >
          <Box />
          Sample project
        </button>
        <button
          className="feedback"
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
        <footer>
          <ShieldCheck />
          Local scans <small>v0.3.1</small>
        </footer>
      </aside>
      <main className={dark ? "dark" : ""}>
        <Clone
          dialog={cloneDialog}
          finish={(data) => {
            update(data);
            navigate(data.steps.length > 0);
            input("");
          }}
        />
        <header>
          <Terminal /> Workspace <ChevronRight />{" "}
          <em>
            {library ? "Project library" : plan ? "Setup plan" : "Overview"}
          </em>
          <form
            onSubmit={(e) => {
              e.preventDefault();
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
          {library ? (
            <Library projects={projects} save={save} open={open} busy={busy} />
          ) : (
            <>
              <div className="hero">
                <img className="stack" src={mascot} alt="" />
                <small>{sample ? "DEMO WORKSPACE" : "LOCAL PROJECT"}</small>
                <h1 title={r.path} className="clip">
                  {r.name || r.path}
                </h1>
                <div>
                  {r.tags.map((x) => (
                    <code key={x}>{x}</code>
                  ))}
                </div>
              </div>
              <div className="heading">
                <h2>{plan ? "Setup plan" : "Environment"}</h2>
                {!busy && !sample && <Launch key={r.path} report={r} />}
                {!sample && (
                  <button onClick={() => open(r.path)} disabled={busy}>
                    <RefreshCw />
                    Rescan
                  </button>
                )}
              </div>
              {plan ? (
                <>
                  <p>
                    Check the project and its scripts before installing
                    dependencies. Runtime installers affect this PC.
                  </p>
                  {r.steps.map(({ title, command, runtime }, i) => (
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
                              alert("Select and copy the command manually.");
                            }
                          }}
                        >
                          {command === "npm install"
                            ? "Copy install command"
                            : runtime
                              ? "Copy WinGet command"
                              : command}
                          {copied === i ? <Check /> : <Copy />}
                        </button>
                      )}
                    </article>
                  ))}
                  {!busy && <Install key={r.path} report={r} update={update} />}
                  {!n && <article>All detected checks passed.</article>}
                </>
              ) : (
                <>
                  <div className="panel">
                    <div className="summary">
                      <strong>
                        {r.checks.length - n} of {r.checks.length} checks passed
                      </strong>
                      <button onClick={() => page(true)}>
                        View setup plan <ArrowRight />
                      </button>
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
                  </div>
                </>
              )}
            </>
          )}
        </section>
      </main>
    </>
  );
}
createRoot(document.querySelector("#root")).render(<App />);
