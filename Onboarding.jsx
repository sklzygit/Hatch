import GitSetup from "./GitSetup.jsx";
import { Downloads } from "./Downloads.jsx";
import {
  downloadAction,
  fileChoice,
  previewGuide,
  terminalDownload,
  releasePlan,
  sourceGuide,
  setupEstimate,
  sourcePreview,
} from "./releases.js";
import { listen } from "@tauri-apps/api/event";
import Troubleshooting from "./Troubleshooting.jsx";
import React, { useRef, useState } from "react";
import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import { ArrowRight, FolderOpen, GitBranch } from "lucide-react";
import { hint, repoSlug, suggestedProject } from "./diagnostics.js";
import mascot from "./brand/symbol.svg";

import { publicRequests } from "./publicRequests.js";
export function Clone({
  login,
  draft,
  rememberSource,
  dialog,
  finish,
  openFolder,
  repoPicker,
}) {
  const [url, type] = useState(""),
    [customFolder, choose] = useState(null),
    [cloning, wait] = useState(false),
    [error, fail] = useState(""),
    [lines, write] = useState([]);
  const [gitMissing, setGitMissing] = useState(false);
  const [defaultFolder, setDefaultFolder] = useState("");
  const parent = customFolder ?? defaultFolder;
  React.useEffect(() => {
    if (isTauri())
      invoke("project_folder", { create: false })
        .then((path) => {
          if (typeof path === "string") setDefaultFolder(path);
        })
        .catch(() => {});
  }, []);
  const [installingGit, setInstallingGit] = useState(false);
  React.useImperativeHandle(repoPicker, () => pickRepository);
  const [privateRepo, markPrivate] = useState(false);
  function pickRepository(repo) {
    resetPreview();
    dialog.current.showModal();
    choose(null);
    fail("");
    write([]);
    type("https://github.com/" + repo.slug);
    markPrivate(repo.private);
    if (!repo.private) loadInfo(repo.slug, !!repo.resuming, !repo.fresh);
  }
  const busy = cloning || installingGit;
  const request = useRef(0);
  function pause() {
    rememberSource(slug);
    type("");
    choose(null);
    dialog.current.close();
  }
  function resume() {
    type("https://github.com/" + draft);
    choose(null);
    fail("");
    loadInfo(draft, true);
  }
  const [info, preview] = useState(null);
  const slug = repoSlug(url);
  const suggestion = suggestedProject(url);
  const [expanded, expand] = useState(false);
  const result = slug && info?.slug === slug && info.repo;
  const hasFiles = result && info.plan.files.length > 0;
  function resetPreview() {
    request.current++;
    setGitMissing(false);
    preview(null);
    expand(false);
  }
  const optionalSource = result && info.plan.state !== "offline";
  const gitSetup = gitMissing && (!optionalSource || expanded);
  const showSource =
    !!slug &&
    !info?.loading &&
    !gitSetup &&
    (privateRepo || expanded || (result && !optionalSource));
  function gitReady() {
    setGitMissing(false);
    if (result) {
      const tools = info.tools.map(([name, found]) => [
        name,
        name === "Git" || found,
      ]);
      preview({
        ...info,
        tools,
        preview: sourcePreview(info.plan, info.guide, tools),
        estimate: setupEstimate(info.plan, info.guide, tools),
      });
    }
  }
  async function loadInfo(slug, resuming = false, reuse = false) {
    const id = ++request.current;
    expand(false);
    preview({ slug, loading: true });
    try {
      const get = async (suffix) => {
        const r = await publicRequests(login)(
          "https://api.github.com/repos/" + slug + suffix,
          {
            credentials: "omit",
            referrerPolicy: "no-referrer",
            signal: AbortSignal.timeout(10000),
            cache: reuse ? "default" : "reload",
          },
        );
        if (suffix === "/releases/latest" && r.status === 404) return null;
        if (!r.ok)
          throw Object.assign(new Error("GitHub returned " + r.status), {
            status: r.status,
            limited:
              r.status === 429 ||
              r.headers.get("x-ratelimit-remaining") === "0",
          });
        return r.json();
      };
      const [repo, files, readme, release, arch] = await Promise.all([
        get(""),
        get("/contents").catch(() => []),
        get("/readme").catch(() => null),
        get("/releases/latest").catch(() => undefined),
        isTauri() ? invoke("host_arch").catch(() => null) : null,
      ]);
      const text = readme?.content
        ? new TextDecoder().decode(
            Uint8Array.from(
              atob(readme.content.replace(/\s/g, "").slice(0, 64000)),
              (c) => c.charCodeAt(0),
            ),
          )
        : "";
      const markers = files
        .filter(
          (f) =>
            [
              "package.json",
              "Cargo.toml",
              "go.mod",
              "pyproject.toml",
              "requirements.txt",
              "manage.py",
              "streamlit_app.py",
              "main.py",
              "app.py",
              "Dockerfile",
              "compose.yaml",
              "compose.yml",
              "docker-compose.yaml",
              "docker-compose.yml",
              "composer.json",
              "pom.xml",
              "build.gradle",
              "build.gradle.kts",
              "settings.gradle",
              "settings.gradle.kts",
            ].includes(f.name) ||
            /\.(slnx?|csproj|vbproj|fsproj)$/i.test(f.name),
        )
        .map((f) => f.name);
      const plan = releasePlan(slug, release, arch);
      const guide = await previewGuide(
        sourceGuide(repo.description, text),
        files,
        plan,
        get,
      );
      const local = isTauri()
        ? await invoke("preview_tools", { files: markers }).catch(() => [])
        : [];
      const tools = Array.isArray(local) ? local : [];
      if (id !== request.current) return;
      if (resuming) expand(true);
      setGitMissing(tools.some(([name, found]) => name === "Git" && !found));
      preview({
        slug,
        repo,
        plan,
        guide,
        markers,
        tools,
        preview: sourcePreview(plan, guide, tools),
        estimate: setupEstimate(plan, guide, tools),
        excerpt: text.slice(0, 1200),
      });
    } catch (e) {
      if (id !== request.current) return;
      const message = e.limited
        ? "GitHub has paused checks. Try again later."
        : e.status === 404
          ? "GitHub couldn’t find a public project here. Check the link. For a private project, sign in and select it from your GitHub account."
          : e.status === 403
            ? "GitHub blocked this request. Check your access or try again later."
            : e.name === "TimeoutError"
              ? "GitHub took too long to respond. Try again."
              : e.status
                ? "GitHub couldn’t check this project. Try again later."
                : "Couldn’t load the project. Check your connection and try again.";
      preview({ slug, error: message });
    }
  }
  const log = useRef(null);
  const name = slug?.split("/")[1];
  const [linked, markLinked] = useState(false);
  const [linkError, setLinkError] = useState("");
  React.useEffect(() => {
    if (isTauri()) invoke("link_status").catch((e) => setLinkError(String(e)));
  }, []);
  React.useEffect(() => {
    if (!isTauri()) return;
    let disposed = false;
    let pending = null;
    function present() {
      if (disposed || !pending || document.querySelector("dialog[open]"))
        return;
      if (/^[a-z]:[\\/]/i.test(pending)) {
        const path = pending;
        pending = null;
        openFolder(path);
        return;
      }
      resetPreview();
      type(pending);
      choose(null);
      preview(null);
      fail("");
      write([]);
      markLinked(true);
      pending = null;
      dialog.current.showModal();
    }
    async function receive() {
      const incoming = await invoke("pending_repository");
      if (
        typeof incoming === "string" &&
        (repoSlug(incoming) || /^[a-z]:[\\/]/i.test(incoming))
      ) {
        pending = incoming;
        present();
      }
    }
    const off = listen("repository-pending", () => receive().catch(() => {}));
    off.then(receive).catch(() => {});
    const afterClose = () => setTimeout(present, 0);
    document.addEventListener("close", afterClose, true);
    return () => {
      disposed = true;
      document.removeEventListener("close", afterClose, true);
      off.then((fn) => fn()).catch(() => {});
    };
  }, [dialog]);
  const append = (line) => write((previous) => [...previous.slice(-50), line]);
  React.useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lines]);
  async function browse() {
    if (!isTauri()) {
      fail("Use the desktop app to choose a folder.");
      return;
    }
    try {
      const next = await invoke("choose");
      if (next) {
        choose(next);
        fail("");
        write([]);
      }
    } catch (e) {
      fail(String(e));
    }
  }
  const chooseFolder = !!error && hint([error])?.recovery === "folder";
  async function clone() {
    if (!isTauri()) {
      fail("Cloning requires the Hatch desktop app.");
      return;
    }
    wait(true);
    fail("");
    write(["Connecting to GitHub..."]);
    let path;
    try {
      if ((await invoke("git_available")) === false) {
        setGitMissing(true);
        write([]);
        return;
      }
      const output = new Channel();
      const destination = parent.trim().replaceAll("/", "\\");
      if (destination === defaultFolder) {
        const created = await invoke("project_folder", { create: true });
        if (created !== destination) {
          setDefaultFolder(created);
          throw new Error(
            "Your Documents folder changed. Check the location and try again.",
          );
        }
      }
      output.onmessage = (message) =>
        append(message.split("\r").filter(Boolean).pop() || "");
      path = privateRepo
        ? await invoke("clone_private", {
            slug,
            parent: destination,
          })
        : await invoke("clone_github", {
            url: url.trim(),
            parent: destination,
            output,
          });
      if (draft === slug) rememberSource("");
      append("Cloned to " + path + ". Scanning project...");
      dialog.current.close();
      finish(path, privateRepo ? null : slug);
      type("");
      write([]);
    } catch (e) {
      fail(
        (path
          ? "Saved to " + path + ". Open a supported subfolder if needed. "
          : "") + String(e),
      );
    } finally {
      wait(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="onboarding"
      aria-labelledby="clone-title"
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      onClose={() => {
        choose(null);
        if (privateRepo) {
          type("");
          markPrivate(false);
        }
        resetPreview();
        markLinked(false);
        fail("");
        write([]);
      }}
    >
      <img src={mascot} alt="" />

      <h2 id="clone-title">
        {linked ? "Open with Hatch" : "Import from GitHub"}
      </h2>
      {draft && !url && !linked && (
        <div className="repo pendingSource">
          <strong>{draft}</strong>
          <div className="actions">
            <button className="primary" onClick={resume}>
              Resume import
            </button>
            <button onClick={() => rememberSource("")}>Forget</button>
          </div>
        </div>
      )}
      {privateRepo ? (
        <>
          <p>
            Private repository · <strong>{slug}</strong>
          </p>
          <p>
            Save a local copy to scan. Signing out leaves this copy on your PC.
          </p>
          <button
            disabled={busy}
            onClick={() => {
              dialog.current.close();
            }}
          >
            Change repository
          </button>
        </>
      ) : optionalSource ? (
        <button className="changeRepo" disabled={busy} onClick={resetPreview}>
          Change project
        </button>
      ) : (
        <>
          {!result && (
            <p>
              {linked
                ? "A link supplied this address. Check the owner and project before continuing. Nothing has been downloaded."
                : "Paste a GitHub link to find a Windows download."}
            </p>
          )}
          <label htmlFor="repo">GitHub link</label>
          <div className="field">
            <GitBranch />
            <input
              id="repo"
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  slug &&
                  !busy &&
                  !info?.loading &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  loadInfo(slug);
                }
              }}
              disabled={busy}
              value={url}
              placeholder="https://github.com/owner/repo"
              autoComplete="off"
              onChange={(e) => {
                type(e.target.value);
                resetPreview();
                markLinked(false);
                fail("");
              }}
            />
          </div>
          {suggestion ? (
            <button
              className="previewRepo primary"
              disabled={busy}
              onClick={() => {
                type("https://github.com/" + suggestion);
                loadInfo(suggestion);
              }}
            >
              Check the latest release of {suggestion}
            </button>
          ) : (
            url &&
            !slug && (
              <p role="alert">
                Open the project on GitHub and copy the address from your
                browser.
              </p>
            )
          )}
          {slug && (
            <button
              className={result ? "previewRepo" : "previewRepo primary"}
              disabled={busy || info?.loading}
              onClick={() => loadInfo(slug)}
            >
              {info?.loading
                ? "Checking…"
                : info?.error
                  ? "Try again"
                  : "Check for downloads"}
            </button>
          )}
        </>
      )}
      {slug && info?.slug === slug && info.error && (
        <p role="alert">{info.error}</p>
      )}
      {!gitSetup && slug && info?.slug === slug && info.repo && (
        <>
          {" "}
          <ReleaseChoice
            dialog={dialog}
            setup
            key={slug}
            slug={slug}
            sourceInfo={info.preview}
            expanded={expanded}
            toggleSource={() => expand(!expanded)}
            estimate={info.estimate}
            guide={info.guide}
            plan={info.plan}
            cloning={cloning}
          >
            {" "}
            <details className={hasFiles ? "projectExtras" : "repo"}>
              <summary>
                {hasFiles ? "About this project" : "Why this recommendation?"}
              </summary>
              <p>{info.estimate.reason}</p>
              {info.tools.length > 0 && (
                <>
                  <strong>For source code only</strong>
                  {info.tools.map(([tool, found]) => (
                    <p key={tool}>
                      {tool} {found ? "found" : "not found on PATH"}
                    </p>
                  ))}
                  <p>
                    These are clues from the main folder. Versions and
                    compatibility are unverified.
                  </p>
                </>
              )}
              <p>{info.repo.description}</p>
              <small>
                {info.repo.stargazers_count} stars / {info.repo.forks_count}{" "}
                forks / {info.repo.language || "Mixed"} /{" "}
                {info.repo.license?.spdx_id || "License unknown"}
              </small>
              <p>
                Last push {info.repo.pushed_at?.slice(0, 10)}{" "}
                {info.repo.archived ? "(archived)" : ""}
              </p>
              {info.markers.map((x) => (
                <code key={x}>{x}</code>
              ))}
              {info.excerpt && (
                <details>
                  <summary>README excerpt</summary>
                  <pre>{info.excerpt}</pre>
                </details>
              )}
            </details>
          </ReleaseChoice>
          {info.repo.archived && <p>This project is archived.</p>}
        </>
      )}
      {(hasFiles || (slug && !privateRepo && !result && !info?.loading)) && (
        <button
          className="sourceToggle"
          aria-expanded={expanded}
          disabled={busy}
          onClick={() => expand(!expanded)}
        >
          {expanded ? "Hide project setup" : "Get the source code"}
        </button>
      )}
      {gitSetup && (
        <GitSetup
          running={installingGit}
          setRunning={setInstallingGit}
          ready={gitReady}
          slug={slug}
        />
      )}
      <div hidden={!showSource}>
        {result && (
          <p>
            Hatch will copy the project’s default branch and check what it
            needs. Nothing will be installed or started.
          </p>
        )}
        <label htmlFor="parent">Save project in</label>
        <div className="field">
          <input
            id="parent"
            disabled={busy}
            value={parent}
            placeholder="Choose a folder or paste its path"
            onChange={(e) => {
              choose(e.target.value);
              write([]);
              fail("");
            }}
          />
          <button onClick={browse} disabled={busy}>
            <FolderOpen />
            Browse
          </button>
        </div>

        {customFolder !== null && defaultFolder && (
          <button
            disabled={busy}
            onClick={() => {
              choose(null);
              fail("");
            }}
          >
            Use default folder
          </button>
        )}
        {name && parent.trim().replaceAll("/", "\\") && (
          <div className="target">
            New folder{" "}
            <code>
              {parent
                .trim()
                .replaceAll("/", "\\")
                .replace(/[\\/]+$/, "") +
                "\\" +
                name}
            </code>
          </div>
        )}
        {!!lines.length && !error && (
          <pre ref={log} role="log">
            {lines.join("\n")}
          </pre>
        )}
        {error && (
          <>
            {!lines.length ? (
              <p role="alert">{error}</p>
            ) : (
              <Troubleshooting
                key={error}
                stage="Clone"
                outputLabel="Download details and support"
                tip={
                  privateRepo &&
                  /Access denied|Choose this repository again|Git exited with/i.test(
                    error,
                  )
                    ? {
                        title: "Couldn’t download this private project",
                        message:
                          "Check that you still have access on GitHub. Choose Change repository and select the project again from your account.",
                      }
                    : undefined
                }
                lines={[...lines, error]}
              />
            )}
          </>
        )}
      </div>
      {linkError && !result && <p role="status">{linkError}</p>}
      <div className="choices">
        {installingGit ? null : cloning ? (
          <button
            onClick={async () => {
              try {
                await invoke("cancel_install");
              } catch (e) {
                fail(String(e));
              }
            }}
          >
            Stop download
          </button>
        ) : (
          <>
            <button onClick={() => dialog.current.close()}>Cancel</button>
            {gitSetup && slug && !privateRepo && (
              <button onClick={pause}>Finish later</button>
            )}
            <button
              className="primary"
              disabled={
                info?.loading || !name || !parent.trim().replaceAll("/", "\\")
              }
              hidden={!showSource}
              onClick={chooseFolder ? browse : clone}
            >
              {chooseFolder ? "Choose another folder" : "Save and scan"}
              <ArrowRight />
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}

export function ProjectHelp({
  slug,
  instructionsOnly = false,
  releasesOnly = false,
}) {
  const [error, fail] = useState("");
  async function visit(releases) {
    try {
      if (isTauri()) await invoke("project_help", { slug, releases });
      else
        window.open(
          "https://github.com/" + slug + (releases ? "/releases" : "#readme"),
          "_blank",
          "noopener,noreferrer",
        );
    } catch (e) {
      fail(String(e));
    }
  }
  return (
    <div className="actions">
      {!releasesOnly && (
        <button onClick={() => visit(false)}>Read instructions</button>
      )}
      {!instructionsOnly && (
        <button onClick={() => visit(true)}>Check GitHub releases</button>
      )}
      {error && <span role="alert">{error}</span>}
    </div>
  );
}

export function ReleaseChoice({
  children,
  dialog,
  setup = false,
  sourceInfo,
  expanded,
  toggleSource,
  estimate,
  guide,
  slug,
  plan,
  cloning,
}) {
  const downloads = React.useContext(Downloads);
  const { state, files, tag } = plan;
  const { initial, warning } = fileChoice(plan);
  const [selection, select] = useState(initial);
  const [error, fail] = useState("");
  const chosen = files.find((f) => f.name === selection);
  const terminal = terminalDownload(guide, chosen);
  const action = downloads.action({ file: chosen, slug, tag });
  function save() {
    dialog.current.close();
    downloads.start({ file: chosen, slug, tag, terminal, setup });
  }
  async function download() {
    try {
      if (isTauri())
        await invoke("download_release", { slug, tag, file: chosen.name });
      else window.open(chosen.url, "_blank", "noopener,noreferrer");
    } catch (e) {
      fail(String(e));
    }
  }
  async function source(zip) {
    const anchor = guide?.anchor || "readme";
    try {
      if (isTauri())
        await invoke("source_page", { slug, tag: zip ? tag : null, anchor });
      else
        window.open(
          "https://github.com/" +
            slug +
            (zip ? "/archive/refs/tags/" + tag + ".zip" : "#" + anchor),
          "_blank",
          "noopener,noreferrer",
        );
    } catch (e) {
      fail(String(e));
    }
  }
  const guidance =
    state === "source" || (!files.length && guide?.kind && state !== "offline");
  if (files.length) {
    const installer = downloadAction(chosen || files[0]) === "setup";
    const suggested = state === "match" && selection === initial;

    function pick(name) {
      select(name);
      fail("");
    }
    const picker =
      files.length > 1 &&
      (initial ? (
        <select
          disabled={cloning}
          aria-label="Windows file"
          value={selection}
          onChange={(e) => pick(e.target.value)}
        >
          {files.map((f) => (
            <option key={f.name} value={f.name}>
              {state === "match" && f.name === initial ? "Suggested - " : ""}
              {f.label} / {f.cpu || "Processor unknown"} - {f.name}
            </option>
          ))}
        </select>
      ) : (
        <fieldset
          className="fileChoices"
          disabled={cloning}
          aria-label="Windows file"
        >
          {files.map((f) => {
            const ambiguous = files.some(
              (other) => other.name !== f.name && other.label === f.label,
            );
            return (
              <label key={f.name}>
                <input
                  type="radio"
                  name="releaseFile"
                  value={f.name}
                  checked={selection === f.name}
                  onChange={() => pick(f.name)}
                />
                <span>
                  {f.label === "Installer (EXE)" &&
                  files.some(
                    (other) => other.label === "Installer for your account",
                  )
                    ? "Standard installer"
                    : f.label}
                  {ambiguous && <small>{f.name}</small>}
                </span>
              </label>
            );
          })}
        </fieldset>
      ));
    return (
      <section
        className="repo downloads simpleDownload"
        aria-label="Windows downloads"
      >
        <small>
          {slug} {tag && " · " + tag}
        </small>
        <h3>
          {!chosen
            ? "Choose a download"
            : terminal
              ? "Command-line tool"
              : installer
                ? suggested
                  ? "Windows installer recommended"
                  : "Windows installer"
                : chosen.label}
        </h3>
        {!initial && (
          <>
            {!chosen && <p>{warning}</p>}
            {picker}
          </>
        )}
        {chosen && (
          <>
            {terminal ? (
              <p>This runs in a terminal and may have no app window.</p>
            ) : installer ? (
              <p>Save the installer first. You decide when to run it.</p>
            ) : (
              <p>{chosen.hint}</p>
            )}
            {initial && warning && <p>{warning}</p>}
            {!initial && !plan.arch && chosen.cpu && (
              <p>
                Check that your PC supports {chosen.cpu} before downloading.
              </p>
            )}
            {!chosen.cpu && (!initial || !warning?.includes("processor")) && (
              <p>
                The file name doesn’t specify a processor. Check compatibility
                first.
              </p>
            )}
            {initial && !suggested && files.length > 1 && (
              <code>{chosen.name}</code>
            )}
            {action === "full" ? (
              <p>Queue full. Remove a file to add another.</p>
            ) : action === "queued" ? (
              <p>Already in your queue.</p>
            ) : action === "current" ? null : (
              <p className="trustNote">
                Only download from a publisher you trust.
                {!chosen.digest && " Hatch can only check the file size."}
              </p>
            )}
            <button
              className="primary"
              disabled={cloning}
              onClick={isTauri() ? save : download}
            >
              {action === "current" ? (
                "View current download"
              ) : action === "full" || action === "queued" ? (
                "View downloads"
              ) : (
                <>
                  {" "}
                  {action === "add"
                    ? "Add to queue"
                    : installer && !terminal
                      ? "Download installer"
                      : "Download file"}{" "}
                  · {(chosen.size / 1000000).toFixed(1)} MB
                </>
              )}
            </button>
          </>
        )}
        <details>
          <summary>
            {initial && files.length > 1
              ? "Other downloads and details"
              : "Download details"}
          </summary>
          {initial && picker}
          {chosen && (
            <>
              {(!initial || files.length === 1) && <code>{chosen.name}</code>}
              <p>
                {chosen.label} · {chosen.cpu || "Processor unknown"}
              </p>
              {isTauri() && (
                <button disabled={cloning} onClick={download}>
                  Download in browser
                </button>
              )}
            </>
          )}
          <ProjectHelp slug={slug} />
          {children}
        </details>
        {error && <p role="alert">{error}</p>}
      </section>
    );
  }
  if (sourceInfo) {
    const { title, text, requirements, canScan } = sourceInfo;
    const guideButton = (
      <button
        disabled={cloning}
        className={canScan ? "" : "primary"}
        onClick={() => source(false)}
      >
        Read instructions
      </button>
    );
    const scanButton = (
      <button
        disabled={cloning}
        className={canScan && !expanded ? "primary" : ""}
        aria-expanded={expanded}
        onClick={toggleSource}
      >
        {expanded
          ? "Back"
          : sourceInfo.needsGit
            ? "Set up Git"
            : canScan
              ? "Set up with Hatch"
              : "Save source code"}
      </button>
    );
    return (
      <section
        className="repo downloads simpleDownload"
        aria-label="Project setup"
      >
        <small>{slug}</small>
        <h3>{title}</h3>
        {!expanded && (
          <>
            <p>
              {state === "source"
                ? "This release contains source code only. "
                : "Hatch found no Windows download. "}
              {text}
            </p>
            {requirements && <p>{requirements}</p>}
          </>
        )}
        <div className="actions">
          {canScan ? scanButton : guideButton}
          {canScan ? guideButton : scanButton}
        </div>
        {!expanded && (
          <details>
            <summary>Project details</summary>
            {state === "source" && (
              <button disabled={cloning} onClick={() => source(true)}>
                Download source ZIP · {tag}
              </button>
            )}
            <ProjectHelp slug={slug} releasesOnly />
            {children}
          </details>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
    );
  }
  const heading = {
    source: "Source code only",
    manual: "No clear Windows download",
    none: "No stable release found",
    offline: "Could not check releases",
  }[state];
  return (
    <section className="repo downloads" aria-label="Windows downloads">
      {estimate && <small className="estimate">{estimate.label}</small>}
      <strong>{(guidance && guide?.kind) || heading}</strong>
      <p>
        {slug}
        {tag && " / " + tag}
      </p>
      {guidance ? (
        <>
          <p>
            {state === "source"
              ? "The ZIP and tar.gz contain project files. This release has no Windows installer."
              : "Hatch found no Windows installer."}{" "}
            {estimate?.next ||
              (guide?.kind
                ? "Follow the project's setup guide to use it."
                : "")}
          </p>
          <div className="actions">
            <button className="primary" onClick={() => source(false)}>
              Open {guide?.section || "setup guide"}
            </button>
            {state === "source" && (
              <button onClick={() => source(true)}>Download source ZIP</button>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
        </>
      ) : (
        <p>
          {estimate?.next ||
            "Check the project's instructions for other ways to install it."}
        </p>
      )}
      {!guidance && <ProjectHelp slug={slug} />}
      {children}
    </section>
  );
}
