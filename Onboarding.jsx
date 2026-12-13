import { releasePlan, sourceGuide, setupEstimate } from "./releases.js";
import { listen } from "@tauri-apps/api/event";
import Troubleshooting from "./Troubleshooting.jsx";
import React, { useRef, useState } from "react";
import { Channel, invoke, isTauri } from "@tauri-apps/api/core";
import { ArrowRight, FolderOpen, GitBranch } from "lucide-react";
import { repoSlug } from "./diagnostics.js";
import mascot from "./brand/symbol.svg";

export function Clone({ openApps, dialog, finish, openFolder }) {
  const [url, type] = useState(""),
    [parent, choose] = useState(""),
    [cloning, wait] = useState(false),
    [saving, setSaving] = useState(false),
    [error, fail] = useState(""),
    [lines, write] = useState([]);
  const busy = cloning || saving;
  const [info, preview] = useState(null);
  const slug = repoSlug(url);
  const [expanded, expand] = useState(false);
  const result = slug && info?.slug === slug && info.repo;
  const optionalSource =
    result &&
    (info.plan.files.length > 0 ||
      info.plan.state === "source" ||
      info.guide.kind);
  const showSource = !optionalSource || expanded;
  async function loadInfo() {
    expand(false);
    preview({ slug, loading: true });
    try {
      const get = async (suffix) => {
        const r = await fetch("https://api.github.com/repos/" + slug + suffix, {
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: AbortSignal.timeout(10000),
        });
        if (suffix === "/releases/latest" && r.status === 404) return null;
        if (!r.ok) throw Error("GitHub returned " + r.status);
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
      const plan = releasePlan(slug, release, arch),
        guide = sourceGuide(repo.description, text);
      const local = isTauri()
        ? await invoke("preview_tools", { files: markers }).catch(() => [])
        : [];
      const tools = Array.isArray(local) ? local : [];
      preview({
        slug,
        repo,
        plan,
        guide,
        markers,
        tools,
        estimate: setupEstimate(plan, guide, tools),
        excerpt: text.slice(0, 1200),
      });
    } catch (e) {
      preview({ slug, error: String(e) });
    }
  }
  const log = useRef(null);
  const name = slug?.split("/")[1];
  const [linked, markLinked] = useState(false);
  const [enabled, setEnabled] = useState(null);
  const [settingsError, setSettingsError] = useState("");
  async function configure(enable) {
    setSettingsError("");
    setEnabled(null);
    try {
      setEnabled(await invoke("link_setting", { enable }));
    } catch (e) {
      setSettingsError(String(e));
    }
  }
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
      type(pending);
      choose("");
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
      if (next) choose(next);
    } catch (e) {
      fail(String(e));
    }
  }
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
      const output = new Channel();
      output.onmessage = (message) =>
        append(message.split("\r").filter(Boolean).pop() || "");
      path = await invoke("clone_github", {
        url: url.trim(),
        parent: parent.trim().replaceAll("/", "\\"),
        output,
      });
      append("Cloned to " + path + ". Scanning project...");
      dialog.current.close();
      finish(path, slug);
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
        markLinked(false);
        fail("");
        write([]);
      }}
    >
      <img src={mascot} alt="" />

      <h2 id="clone-title">
        {linked ? "Open with Hatch" : "Import from GitHub"}
      </h2>
      {!result && (
        <p>
          {linked
            ? "A link supplied this address. Check the owner and project before continuing. Nothing has been downloaded."
            : "Paste a public project link to check for a Windows download."}
        </p>
      )}
      <label htmlFor="repo">GitHub link</label>
      <div className="field">
        <GitBranch />
        <input
          id="repo"
          disabled={busy}
          value={url}
          placeholder="https://github.com/owner/repo"
          autoComplete="off"
          onChange={(e) => {
            type(e.target.value);
            markLinked(false);
            fail("");
          }}
        />
      </div>
      {slug && (
        <button
          className={result ? "previewRepo" : "previewRepo primary"}
          disabled={busy || info?.loading}
          onClick={loadInfo}
        >
          {info?.loading ? "Loading..." : "Check for downloads"}
        </button>
      )}
      {slug && info?.slug === slug && info.error && (
        <p role="alert">{info.error}. You can still save the source code.</p>
      )}
      {slug && info?.slug === slug && info.repo && (
        <>
          {" "}
          <ReleaseChoice
            openApps={openApps}
            key={slug}
            slug={slug}
            estimate={info.estimate}
            guide={info.guide}
            plan={info.plan}
            saving={saving}
            setSaving={setSaving}
            cloning={cloning}
          />
          {info.repo.archived && <p>This project is archived.</p>}
          <details className="repo">
            <summary>
              Why this recommendation? <strong>{info.repo.full_name}</strong>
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
              {info.repo.stargazers_count} stars / {info.repo.forks_count} forks
              / {info.repo.language || "Mixed"} /{" "}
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
        </>
      )}
      {optionalSource && (
        <button
          className="sourceToggle"
          aria-expanded={expanded}
          disabled={busy}
          onClick={() => expand(!expanded)}
        >
          {expanded ? "Hide project setup" : "Work with the source code"}
        </button>
      )}
      <div hidden={!showSource}>
        {result && (
          <p>
            Save and scan copies the default branch to this PC. It won't install
            or start anything.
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
              fail("");
            }}
          />
          <button onClick={browse} disabled={busy}>
            <FolderOpen />
            Browse
          </button>
        </div>
        {url && !name && (
          <p role="alert">
            Use the main project link, like https://github.com/owner/project.
          </p>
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
        {!!lines.length && (
          <pre ref={log} role="log">
            {lines.join("\n")}
          </pre>
        )}
        {error && (
          <>
            <p role="alert">{error}</p>
            {!!lines.length && (
              <Troubleshooting
                key={error}
                stage="Clone"
                lines={[...lines, error]}
              />
            )}
          </>
        )}
      </div>
      {!busy && isTauri() && !result && (
        <details
          className="setupChecklist"
          onToggle={(e) => {
            if (e.currentTarget.open) configure(null);
          }}
        >
          <summary>Open with Hatch links</summary>
          <p>
            Let Windows open hatchdesk:// links in this copy of Hatch for your
            account. Links only fill in the repository address. Disable this
            before moving or removing this copy.
          </p>
          {settingsError ? (
            <p role="alert">{settingsError}</p>
          ) : (
            <button
              type="button"
              disabled={enabled === null}
              onClick={() => configure(!enabled)}
            >
              {enabled === null
                ? "Checking..."
                : enabled
                  ? "Disable links"
                  : "Enable links"}
            </button>
          )}
        </details>
      )}
      <div className="choices">
        {saving ? null : cloning ? (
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
            <button
              className="primary"
              disabled={!name || !parent.trim().replaceAll("/", "\\")}
              hidden={!showSource}
              onClick={clone}
            >
              Save and scan
              <ArrowRight />
            </button>
          </>
        )}
      </div>
    </dialog>
  );
}

export function ProjectHelp({ slug }) {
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
      <button onClick={() => visit(false)}>Read instructions</button>
      <button onClick={() => visit(true)}>Check GitHub releases</button>
      {error && <span role="alert">{error}</span>}
    </div>
  );
}

export function ReleaseChoice({
  estimate,
  guide,
  openApps,
  slug,
  plan,
  saving,
  setSaving,
  cloning,
}) {
  const { state, files, tag } = plan;
  const [selection, select] = useState(state === "match" ? files[0].name : "");
  const [error, fail] = useState("");
  const chosen = files.find((f) => f.name === selection);
  const [received, update] = useState(0);
  const [saved, complete] = useState("");
  async function save() {
    setSaving(true);
    update(0);
    fail("");
    try {
      const progress = new Channel();
      progress.onmessage = update;
      complete(
        await invoke("save_release", {
          slug,
          tag,
          file: chosen.name,
          size: chosen.size,
          digest: chosen.digest,
          progress,
        }),
      );
    } catch (e) {
      fail(String(e));
    } finally {
      setSaving(false);
    }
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
  const heading = {
    source: "Source code only",
    match: "Likely Windows match",
    review: "Check which file you need",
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
      {files.length ? (
        <>
          {state === "review" && (
            <p>Check the author's instructions before choosing a file.</p>
          )}
          {(files.length > 1 || state === "review") && (
            <select
              disabled={saving || cloning}
              aria-label="Windows file"
              value={selection}
              onChange={(e) => {
                select(e.target.value);
                complete("");
                fail("");
              }}
            >
              <option value="">Choose a file</option>
              {files.map((f) => (
                <option key={f.name} value={f.name}>
                  {f.name}
                </option>
              ))}
            </select>
          )}
          {chosen && (
            <>
              <p>
                <code>{chosen.name}</code>
              </p>
              <small>
                {chosen.kind} / {chosen.cpu || "Processor unspecified"} /{" "}
                {(chosen.size / 1048576).toFixed(1)} MiB
              </small>
              {saved ? (
                <div role="status">
                  <p>
                    {chosen.digest
                      ? "SHA-256 matches GitHub."
                      : "File size matches. GitHub supplied no checksum."}{" "}
                    Nothing has been launched.
                  </p>
                  <p>{saved}</p>
                  <button
                    onClick={() =>
                      invoke("show_download").catch((e) => fail(String(e)))
                    }
                  >
                    Show in Downloads
                  </button>
                  {openApps && (
                    <>
                      <p>
                        Once installed, save the program in Apps for next time.
                      </p>
                      <button onClick={() => openApps({ slug, tag })}>
                        Go to Apps
                      </button>
                    </>
                  )}
                </div>
              ) : saving ? (
                <div>
                  <progress
                    aria-label="Download progress"
                    max={chosen.size}
                    value={received}
                  />
                  <p>
                    {received === chosen.size
                      ? "Checking file..."
                      : Math.floor((received / chosen.size) * 100) +
                        "% downloaded"}
                  </p>
                  <button
                    onClick={() =>
                      invoke("cancel_download").catch((e) => fail(String(e)))
                    }
                  >
                    Cancel download
                  </button>
                </div>
              ) : (
                <>
                  <p>
                    Only download from publishers you trust.{" "}
                    {chosen.digest
                      ? "Hatch checks the file against GitHub's checksum."
                      : "GitHub supplied no checksum. Hatch can only check the file size."}
                  </p>
                  <div className="actions">
                    {isTauri() && (
                      <button
                        disabled={cloning}
                        className="primary"
                        onClick={save}
                      >
                        Save to Downloads
                      </button>
                    )}
                    <button disabled={cloning} type="button" onClick={download}>
                      Download in browser
                    </button>
                  </div>
                </>
              )}
              {error && <p role="alert">{error}</p>}
            </>
          )}
        </>
      ) : guidance ? (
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
    </section>
  );
}
