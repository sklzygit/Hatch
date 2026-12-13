import React, { useRef, useState, useEffect } from "react";
import { invoke, Channel } from "@tauri-apps/api/core";
import "@xterm/xterm/css/xterm.css";

export default function ProjectTerminal({ path }) {
  const dialog = useRef(null),
    box = useRef(null),
    cleanup = useRef(null);
  const [state, set] = useState("review"),
    [error, fail] = useState("");
  const control = (action, params = {}) =>
    invoke("terminal_control", { action, ...params }).catch((e) =>
      fail(String(e)),
    );
  useEffect(() => () => cleanup.current?.(), []);
  async function start() {
    set("opening");
    fail("");
    try {
      const [{ Terminal }, { FitAddon }] = await Promise.all([
        import("@xterm/xterm"),
        import("@xterm/addon-fit"),
      ]);
      const term = new Terminal({
        fontSize: 14,
        screenReaderMode: true,
        scrollback: 1000,
        theme: { background: "#151514" },
      });
      const fit = new FitAddon();
      term.loadAddon(fit);
      term.open(box.current);
      fit.fit();
      let closed = false;
      const observer = new ResizeObserver(() => {
        if (!closed && box.current?.clientWidth) fit.fit();
      });
      cleanup.current = () => {
        closed = true;
        observer.disconnect();
        term.dispose();
        cleanup.current = null;
      };
      const output = new Channel();
      output.onmessage = (bytes) => {
        if (!closed) {
          if (bytes.length) term.write(new Uint8Array(bytes));
          else set("ended");
        }
      };
      term.onData((data) => control("write", { data }));
      await invoke("terminal_open", {
        path,
        cols: term.cols,
        rows: term.rows,
        output,
      });
      const dispose = cleanup.current;
      cleanup.current = () => {
        dispose();
        control("close");
      };
      term.onResize(({ cols, rows }) => control("resize", { cols, rows }));
      observer.observe(box.current);
      set("active");
      term.focus();
    } catch (e) {
      cleanup.current?.();
      set("review");
      fail(String(e));
    }
  }
  return (
    <>
      <button
        onClick={() => {
          set("review");
          fail("");
          dialog.current.showModal();
        }}
      >
        Terminal
      </button>
      <dialog
        className="projectTerminal"
        ref={dialog}
        aria-label="Project terminal"
        onCancel={(e) => {
          if (state === "opening") e.preventDefault();
        }}
        onClose={() => cleanup.current?.()}
      >
        <h2>Project terminal</h2>
        <p>{path}</p>
        {state === "review" && (
          <p>
            Open Windows Command Prompt in this folder. Commands run with your
            permissions. Only use a project you trust. Closing this window ends
            its terminal processes. The Processes tab remains read-only.
          </p>
        )}
        <div
          ref={box}
          hidden={state === "review"}
          className="termBox"
          onKeyDownCapture={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              dialog.current.querySelector(".closeTerminal").focus();
            }
          }}
        />
        {state === "active" && (
          <small>
            Press Escape to move focus to Close. Ctrl+C interrupts a command.
          </small>
        )}
        {state === "ended" && <p>Terminal exited.</p>}
        {error && <p role="alert">{error}</p>}
        <div className="choices">
          <button
            className="closeTerminal"
            disabled={state === "opening"}
            onClick={() => dialog.current.close()}
          >
            Close
          </button>
          {state === "review" && (
            <button className="primary" onClick={start}>
              Open terminal
            </button>
          )}
          {state === "active" && (
            <button onClick={() => control("interrupt")}>Interrupt</button>
          )}
        </div>
      </dialog>
    </>
  );
}
