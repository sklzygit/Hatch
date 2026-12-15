import AppUpdates from "./AppUpdates.jsx";
import React from "react";
import LibraryCard from "./LibraryCard.jsx";
export default function LibraryApp({
  app,
  status,
  saved,
  manage,
  launch,
  busy,
}) {
  const { path, name, pinned, ready } = app;
  return (
    <LibraryCard
      p={app}
      status={status}
      busy={busy}
      toggle={() =>
        saved.changePrefs(path, { ...saved.prefs(path), starred: !pinned })
      }
      action={() => (ready ? launch(app) : manage(app, true))}
      label={ready ? (saved.opening === path ? "Opening…" : "Open") : "Locate"}
    >
      <button
        disabled={busy}
        onClick={(e) => {
          e.currentTarget.closest("dialog").close();
          saved.changeShortcut(app);
        }}
      >
        Remove from library
      </button>
      <button disabled={busy} onClick={() => manage(app)}>
        Manage shortcut
      </button>
      {ready && (
        <AppUpdates
          path={path}
          installedVersion={app.version}
          name={name}
          disabled={busy}
          compact
        />
      )}
    </LibraryCard>
  );
}
