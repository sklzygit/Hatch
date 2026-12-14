import React, { useState, useRef } from "react";
import { FolderPlus, Pencil } from "lucide-react";
import { itemKey, writeGroups } from "./collections.js";
export default function Collections({ all, groups, update, current, choose }) {
  const dialog = useRef(null);
  const [original, edit] = useState(null),
    [name, rename] = useState(""),
    [items, set] = useState([]),
    [query, search] = useState(""),
    [error, fail] = useState(""),
    [removing, remove] = useState(false);
  function start(g) {
    edit(g);
    rename(g?.name || "");
    set(g?.items.filter((k) => all.some((p) => itemKey(p) === k)) || []);
    search("");
    fail("");
    remove(false);
    dialog.current.showModal();
  }
  function commit() {
    const label = name.trim();
    if (
      !removing &&
      (!label ||
        groups.some(
          (g) => g !== original && g.name.toLowerCase() === label.toLowerCase(),
        ))
    )
      return fail("Choose a unique name.");
    const entry = { name: label, items };
    const next = removing
      ? groups.filter((g) => g !== original)
      : original
        ? groups.map((g) => (g === original ? entry : g))
        : [...groups, entry];
    try {
      writeGroups(next);
    } catch {
      return fail("Couldn’t save collections on this PC.");
    }
    update(next);
    choose(removing ? null : entry);
    dialog.current.close();
  }
  return (
    <>
      {groups.length > 0 && (
        <select
          aria-label="Filter by collection"
          value={current?.name || ""}
          onChange={(e) =>
            choose(groups.find((g) => g.name === e.target.value) || null)
          }
        >
          <option value="">All collections</option>
          {groups.map((g) => (
            <option key={g.name}>{g.name}</option>
          ))}
        </select>
      )}
      {current && (
        <button
          aria-label="Edit collection"
          title="Edit collection"
          onClick={() => start(current)}
        >
          <Pencil />
        </button>
      )}
      <button
        title="New collection"
        aria-label="New collection"
        onClick={() => start(null)}
      >
        <FolderPlus />
        {!groups.length && "New collection"}
      </button>
      <dialog ref={dialog} aria-label="Collection editor">
        <h2>
          {removing
            ? "Delete this collection?"
            : original
              ? "Edit collection"
              : "New collection"}
        </h2>
        {removing ? (
          <p>Your apps, projects and files will stay where they are.</p>
        ) : (
          <>
            <input
              aria-label="Collection name"
              maxLength={40}
              placeholder="Name, e.g. Creative tools"
              value={name}
              onChange={(e) => rename(e.target.value)}
            />
            <input
              type="search"
              aria-label="Find collection items"
              placeholder="Find apps or projects"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <div className="pickList">
              {all
                .filter((p) =>
                  (p.name + " " + p.path)
                    .toLowerCase()
                    .includes(query.trim().toLowerCase()),
                )
                .map((p) => {
                  const key = itemKey(p);
                  return (
                    <label key={key}>
                      <input
                        type="checkbox"
                        checked={items.includes(key)}
                        onChange={(e) =>
                          set(
                            e.target.checked
                              ? [...items, key]
                              : items.filter((k) => k !== key),
                          )
                        }
                      />
                      <span>
                        {p.name}
                        <small>{p.path}</small>
                      </span>
                    </label>
                  );
                })}
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          {original && !removing && (
            <button onClick={() => remove(true)}>Delete collection</button>
          )}
          <button onClick={() => dialog.current.close()}>Cancel</button>
          <button className="primary" onClick={commit}>
            {removing
              ? "Confirm deletion"
              : "Save collection (" + items.length + ")"}
          </button>
        </div>
      </dialog>
    </>
  );
}
