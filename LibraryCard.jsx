import React, { useRef } from "react";
import {
  AppWindow,
  Globe,
  FolderOpen,
  Star,
  Ellipsis,
  ArrowRight,
  ArrowUpRight,
  Play,
  X,
} from "lucide-react";
import "./library.css";

function lastOpened(time) {
  if (!time) return "Ready";
  const date = new Date(time),
    today = new Date();
  if (date.toDateString() === today.toDateString()) return "Today";
  today.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Yesterday";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}),
  });
}

export default function LibraryCard({
  p,
  busy,
  status,
  toggle,
  action,
  label,
  children,
}) {
  const dialog = useRef(null);
  const web = p.kind === "Web interface";
  const Icon = web
    ? Globe
    : p.app || p.kind === "Desktop app"
      ? AppWindow
      : FolderOpen;
  const type = web ? "Web app" : p.kind || (p.app ? "Windows app" : "Project");
  const ready = ["Ready", "All checks passed"].includes(status);
  const hue = [260, 155, 215, 18, 190, 335][
    Array.from(p.name).reduce((v, c) => v + c.codePointAt(0), 0) % 6
  ];
  const favourite = p.pinned ? "Remove from favourites" : "Add to favourites";
  return (
    <div
      className="libraryTile"
      data-app-path={p.app ? p.path : undefined}
      tabIndex={p.app ? -1 : undefined}
      onDoubleClick={(e) => {
        if (!busy && !e.target.closest("button,dialog")) action();
      }}
    >
      {p.icon?.startsWith?.("data:image/png;base64,") ? (
        <img className="tileIcon" src={p.icon} alt="" />
      ) : (
        <div
          className="tileIcon"
          style={{
            background:
              "linear-gradient(145deg,hsl(" +
              hue +
              " 80% 65%),hsl(" +
              (hue + 15) +
              " 65% 37%))",
          }}
        >
          <Icon />
        </div>
      )}
      <div className="tileTools">
        <button
          title={favourite}
          aria-label={favourite + ": " + p.name}
          aria-pressed={!!p.pinned}
          disabled={busy}
          onClick={toggle}
        >
          <Star fill={p.pinned ? "currentColor" : "none"} />
        </button>
        <button
          aria-label={"More options for " + p.name}
          onClick={() => dialog.current.showModal()}
        >
          <Ellipsis />
        </button>
      </div>
      <div className="tileName">
        <h2 className="clip" title={p.name}>
          {p.name}
        </h2>
        <span>
          <Icon />
          {type}
        </span>
      </div>
      <div className="tileFoot">
        <span
          className={status === "Running" ? "pass" : ""}
          title={
            ready && p.lastLaunch
              ? new Date(p.lastLaunch).toLocaleString()
              : status
          }
        >
          {ready ? lastOpened(p.lastLaunch) : status}
        </span>
        <button
          className={label === "Finish setup" ? "primary" : ""}
          disabled={busy}
          onClick={(e) => {
            if (e.detail < 2) action();
          }}
        >
          {label}
          {label !== "Open" ? (
            <ArrowRight />
          ) : web ? (
            <ArrowUpRight />
          ) : (
            <Play fill="currentColor" />
          )}
        </button>
      </div>
      <dialog
        ref={dialog}
        aria-label={p.name + " options"}
        className="tileOptions"
      >
        <button
          style={{ float: "right" }}
          aria-label="Close"
          onClick={() => dialog.current.close()}
        >
          <X />
        </button>
        <h2>{p.name}</h2>
        <p>
          {type}
          {p.version && " · " + p.version}
        </p>
        {p.description && <p>{p.description}</p>}
        <p>
          <small>{p.path}</small>
        </p>
        {p.tags?.map((t) => (
          <code key={t}>{t}</code>
        ))}
        {children}
      </dialog>
    </div>
  );
}
