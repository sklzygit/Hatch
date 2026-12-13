import React, { useState, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { loadGroups, commandPreview } from "./projects.js";

export default function LaunchGroups({ projects, started }) {
  const dialog = useRef(null);
  const [name, rename] = useState(""),
    [selected, select] = useState([]),
    [review, setReview] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const [, refresh] = useState(0);
  const groups = loadGroups(projects);
  function save(next) {
    localStorage.launchGroups = JSON.stringify(next);
    refresh((n) => n + 1);
  }
  function show(group) {
    rename(group?.name || "");
    select(group?.targets || []);
    setReview(null);
    fail("");
    dialog.current.showModal();
  }
  async function check() {
    wait(true);
    fail("");
    try {
      const next = [];
      for (const target of selected) {
        const data = await invoke("scan", { path: target.path });
        if (data.steps.length || !data.scripts?.length)
          throw Error(
            target.path +
              " needs setup or has no supported start command. Open it separately first.",
          );
        const preferred =
          target.script ||
          data.scripts.find((s) => s.desktop)?.name ||
          localStorage.getItem("launch:" + target.path.toLowerCase());
        const script =
          data.scripts.find((s) => s.name === preferred) || data.scripts[0];
        next.push({
          ...data,
          marker: target.marker || "",
          script,
          changed: !!target.script && target.script !== script.name,
        });
      }
      setReview(next);
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  async function submit(run) {
    wait(true);
    fail("");
    try {
      const title = name.trim();
      const targets = review.map((p) => ({
        path: p.path,
        script: p.script.name,
        marker: p.marker,
      }));
      save([
        ...groups.filter((g) => g.name !== title),
        { name: title, targets },
      ]);
      if (run)
        await invoke("start_group", {
          markers: review.map((p, i) =>
            i === review.length - 1 ? "" : p.marker.trim(),
          ),
          targets: review.map((p) => [p.path, p.script.name, p.script.body]),
        });
      dialog.current.close();
      if (run) started(review[0].path);
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  if (projects.length < 2) return null;
  return (
    <div className="launchGroups">
      <button onClick={() => show()}>New launch group</button>
      {groups.map((g) => (
        <button
          key={g.name}
          title="Review launch group"
          onClick={() => show(g)}
        >
          {g.name} ({g.targets.length})
        </button>
      ))}
      <dialog
        ref={dialog}
        aria-label="Launch group"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <h2>{review ? "Review every command" : "Launch group"}</h2>
        <label>
          Group name
          <input
            type="text"
            value={name}
            maxLength={48}
            placeholder="Website and API"
            disabled={busy}
            onChange={(e) => rename(e.target.value)}
          />
        </label>
        {review ? (
          <>
            <p>
              Only start projects you trust. These commands can download
              dependencies and run code with your permissions. Projects start in
              the order shown. Optionally wait up to 45 seconds for a message
              before starting the next one.
            </p>
            {review.map((p, i) => (
              <div className="groupTarget" key={p.path}>
                <strong>
                  {i + 1}. {p.path}
                </strong>
                {i > 0 && (
                  <button
                    disabled={busy}
                    onClick={() => {
                      const order = [...review];
                      [order[i - 1], order[i]] = [order[i], order[i - 1]];
                      setReview(order);
                    }}
                  >
                    Move up
                  </button>
                )}
                {i < review.length - 1 && (
                  <label>
                    Wait for log text (optional)
                    <input
                      type="text"
                      maxLength={100}
                      placeholder="Listening on"
                      disabled={busy}
                      value={p.marker}
                      onChange={(e) =>
                        setReview(
                          review.map((item, j) =>
                            j === i
                              ? { ...item, marker: e.target.value }
                              : item,
                          ),
                        )
                      }
                    />
                  </label>
                )}
                {p.changed && (
                  <p role="alert">
                    The saved command is missing. Check this replacement.
                  </p>
                )}
                <select
                  aria-label={"Command for " + p.name}
                  value={p.script.name}
                  disabled={busy}
                  onChange={(e) =>
                    setReview(
                      review.map((q, j) =>
                        i === j
                          ? {
                              ...q,
                              changed: false,
                              script: q.scripts.find(
                                (s) => s.name === e.target.value,
                              ),
                            }
                          : q,
                      ),
                    )
                  }
                >
                  {p.scripts.map((s) => (
                    <option key={s.name}>{s.name}</option>
                  ))}
                </select>
                <pre>{commandPreview(p.script)}</pre>
              </div>
            ))}
            <p>
              Saving keeps the folder paths and command names on this PC. A
              matching group name replaces that group.
            </p>
          </>
        ) : (
          <>
            <p>
              Choose two to eight projects. Hatch will check each folder before
              you review the commands.
            </p>
            {projects.map((p) => {
              const on = selected.some((t) => t.path === p.path);
              return (
                <label className="groupRow" key={p.path}>
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={busy || (!on && selected.length >= 8)}
                    onChange={() =>
                      select(
                        on
                          ? selected.filter((t) => t.path !== p.path)
                          : [...selected, { path: p.path, script: "" }],
                      )
                    }
                  />
                  {p.path}
                </label>
              );
            })}
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="choices">
          <button
            disabled={busy}
            onClick={() => (review ? setReview(null) : dialog.current.close())}
          >
            {review ? "Back" : "Cancel"}
          </button>
          {!review && groups.some((g) => g.name === name.trim()) && (
            <button
              disabled={busy}
              onClick={() => {
                save(groups.filter((g) => g.name !== name.trim()));
                dialog.current.close();
              }}
            >
              Forget group
            </button>
          )}
          {review && (
            <button
              disabled={busy || !name.trim()}
              onClick={() => submit(false)}
            >
              Save only
            </button>
          )}
          <button
            className="primary"
            disabled={busy || selected.length < 2 || !name.trim()}
            onClick={() => (review ? submit(true) : check())}
          >
            {busy
              ? "Checking..."
              : review
                ? "Save and start"
                : "Review commands"}
          </button>
        </div>
      </dialog>
    </div>
  );
}
