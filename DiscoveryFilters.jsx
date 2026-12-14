import React, { useState, useRef } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import {
  activeFilters,
  defaults,
  labels,
  options,
} from "./discoveryFilters.js";
export default function DiscoveryFilters({
  filters,
  apply,
  state,
  sort,
  back,
}) {
  const dialog = useRef(null);
  const [draft, set] = useState(filters);
  const active = activeFilters(filters);
  const windows = filters.format === "windows";
  return (
    <>
      <div className="searchTools">
        <button onClick={back}>Back to featured</button>
        {!state.exact && (
          <select
            aria-label="Sort GitHub results"
            value={state.sort}
            onChange={(e) => sort(e.target.value)}
          >
            <option value="best">Best match</option>
            <option value="stars">Most stars</option>
            <option value="updated">Recently updated</option>
          </select>
        )}
        <button
          aria-pressed={windows}
          onClick={() =>
            apply({ ...filters, format: windows ? "" : "windows" })
          }
        >
          Windows files only
        </button>
        <button
          aria-label="Filters"
          onClick={() => {
            set(filters);
            dialog.current.showModal();
          }}
        >
          <SlidersHorizontal />
          Filters{active.length > 0 ? " (" + active.length + ")" : ""}
        </button>
      </div>
      {active.length > 0 && (
        <div className="activeDiscovery">
          {active
            .filter(([key]) => key !== "format" || !windows)
            .map(([key, label]) => (
              <button
                key={key}
                aria-label={"Remove " + label}
                onClick={() => apply({ ...filters, [key]: defaults[key] })}
              >
                {label}
                <X />
              </button>
            ))}
          {(active.length > 1 || !windows) && (
            <button onClick={() => apply(defaults)}>Clear filters</button>
          )}
        </div>
      )}
      <dialog
        ref={dialog}
        className="discoveryOptions"
        aria-label="Filter results"
      >
        <div className="detailTitle">
          <h2>Filters</h2>
          <button
            aria-label="Close filters"
            onClick={() => dialog.current.close()}
          >
            <X />
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            dialog.current.close();
            apply(draft);
          }}
        >
          <div className="filterFields">
            {Object.entries(options)
              .filter(([key]) => !state.exact || key === "format")
              .map(([key, values]) => (
                <label key={key}>
                  {
                    {
                      format: "Download type",
                      stars: "GitHub stars",
                      days: "Last code change",
                    }[key]
                  }
                  <select
                    value={draft[key]}
                    onChange={(e) =>
                      set({
                        ...draft,
                        [key]:
                          key === "format"
                            ? e.target.value
                            : Number(e.target.value),
                      })
                    }
                  >
                    {values.map(([value, label]) => (
                      <option value={value} key={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
          </div>
          {Object.entries(labels).map(([key, label]) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={draft[key]}
                onChange={(e) => set({ ...draft, [key]: e.target.checked })}
              />
              {label}
            </label>
          ))}
          <p>
            Download filters use the files Hatch has checked so far. Choose
            Check more downloads to include more projects.
          </p>
          <div className="actions">
            <button type="button" onClick={() => set(defaults)}>
              Reset
            </button>
            <button type="submit" className="primary">
              Apply filters
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
