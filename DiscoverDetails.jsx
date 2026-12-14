import React, { useState, useEffect, useRef } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { X, Image, RefreshCw } from "lucide-react";
import { publicRequests } from "./publicRequests.js";
import { checkRelease } from "./appUpdates.js";
import { profiles, compatibility } from "./appProfiles.js";
import AppIcon from "./AppIcon.jsx";
import { featured } from "./githubSearch.js";

export default function DiscoverDetails({
  app,
  close,
  review,
  busy,
  login,
  saved,
  toggle,
  installed,
  reveal,
}) {
  const ref = useRef(null);
  const [tip, image, alt] = featured(app.slug)
    ? profiles[app.name]
    : [app.description];
  const [photo, show] = useState("hidden"),
    [result, set] = useState(null),
    [retry, refresh] = useState(0);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEffect(() => {
    let active = true;
    async function check() {
      if (!retry && app.plan && !app.plan.tag) {
        set({ plan: app.plan, tag: app.plan.tag });
        return;
      }
      try {
        const arch = isTauri()
          ? await invoke("host_arch").catch(() => null)
          : null;
        if (!active) return;
        const release = await checkRelease(
          app.slug,
          arch,
          publicRequests(login),
        );
        if (active) set(release);
      } catch {
        if (active) set({ error: true });
      }
    }
    check();
    return () => {
      active = false;
    };
  }, [app.slug, retry]);
  return (
    <dialog
      className="discoverDetail"
      aria-labelledby="detailName"
      ref={ref}
      onCancel={close}
    >
      <div className="detailTitle">
        <AppIcon app={app} />
        <div>
          <h2 id="detailName">{app.name}</h2>
          <small>
            {app.slug}
            {installed ? " · Installed" : ""}
          </small>
        </div>
        <button aria-label="Close details" onClick={close}>
          <X />
        </button>
      </div>
      <p>{tip}</p>
      {!image ? (
        <small>
          Public GitHub project · {app.stars.toLocaleString()} stars
        </small>
      ) : photo === "hidden" || photo === "failed" ? (
        <>
          {photo === "failed" && (
            <p role="status">The screenshot couldn’t load.</p>
          )}
          <button className="photoButton" onClick={() => show("loading")}>
            <Image /> {photo === "failed" ? "Retry" : "Load screenshot"} from{" "}
            {image.split("/")[0]}
          </button>
        </>
      ) : (
        <figure>
          {photo === "loading" && <p role="status">Loading screenshot…</p>}
          <img
            referrerPolicy="no-referrer"
            src={"https://" + image}
            alt={alt}
            onLoad={() => show("ready")}
            onError={() => show("failed")}
          />
          <figcaption>
            {alt} · {image.split("/")[0]}
          </figcaption>
        </figure>
      )}
      <section className="detailChecks" aria-live="polite">
        {!result ? (
          "Checking the latest GitHub release…"
        ) : result.error ? (
          <>
            <span>Couldn’t check the release.</span>
            <button
              onClick={() => {
                set(null);
                refresh(retry + 1);
              }}
            >
              <RefreshCw />
              Try again
            </button>
          </>
        ) : (
          <>
            <strong>
              {result.plan?.state === "none"
                ? "No stable release found."
                : compatibility(result.plan)}
            </strong>
            <small>
              {result.tag ? result.tag + " · " : ""}Based on file names.
              Installation hasn’t been tested.
            </small>
          </>
        )}
        {result?.published && (
          <small>
            Released {new Date(result.published).toLocaleDateString()}
          </small>
        )}
        {result?.notes?.trim() && (
          <details>
            <summary>What’s new</summary>
            <p className="releaseNotes">{result.notes}</p>
          </details>
        )}
      </section>
      <div className="actions">
        <button
          className="primary"
          disabled={busy}
          onClick={() => {
            ref.current.close();
            close();
            review(app.slug);
          }}
        >
          {app.stars !== undefined && !result?.plan?.files.length
            ? "Review project"
            : "View downloads"}
        </button>
        {installed && (
          <button
            onClick={() => {
              close();
              reveal();
            }}
          >
            Show in Library
          </button>
        )}
        <button onClick={toggle} aria-pressed={saved}>
          {saved ? "Remove from wishlist" : "Add to wishlist"}
        </button>
        <button onClick={close}>Back to Discover</button>
      </div>
    </dialog>
  );
}
