const vscode = require("vscode");
const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");

function activate(context) {
  const { window, workspace, commands, Uri, env } = vscode;
  function register(id, action) {
    context.subscriptions.push(
      commands.registerCommand("hatch." + id, async () => {
        try {
          await action();
        } catch (e) {
          window.showErrorMessage("Hatch: " + e.message);
        }
      }),
    );
  }
  async function choose() {
    const [file] =
      (await window.showOpenDialog({
        title: "Select your trusted Hatch application",
        filters: { "Hatch application": ["exe"] },
        canSelectMany: false,
        openLabel: "Use Hatch",
      })) || [];
    if (!file) return;
    if (
      file.scheme !== "file" ||
      !/[\\/](Hatch|hatchdesk-desktop)\.exe$/i.test(file.fsPath)
    )
      throw Error("Select Hatch.exe or hatchdesk-desktop.exe.");
    await context.globalState.update("exe", file.fsPath);
    return file.fsPath;
  }
  register("choose", choose);
  register("folder", async () => {
    if (process.platform !== "win32")
      throw Error("Local projects require Hatch for Windows.");
    const folders = workspace.workspaceFolders || [];
    const folder =
      folders.length === 1
        ? folders[0]
        : await window.showWorkspaceFolderPick();
    if (!folder) return;
    if (
      folder.uri.scheme !== "file" ||
      !/^[a-z]:[\\/]/i.test(folder.uri.fsPath)
    )
      throw Error("Choose a local Windows folder.");
    let exe = context.globalState.get("exe");
    if (!exe || !existsSync(exe)) exe = await choose();
    if (!exe) return;
    const child = spawn(exe, ["--open-folder", folder.uri.fsPath], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
    });
    child.on("error", () =>
      window.showErrorMessage(
        "Could not start Hatch. Run Hatch: Choose Desktop App.",
      ),
    );
    child.unref();
  });
  register("github", async () => {
    const editor = window.activeTextEditor;
    const selection =
      editor && !editor.selection.isEmpty
        ? editor.document.getText(editor.selection).trim()
        : "";
    const input = await window.showInputBox({
      title: "Preview a public repository in Hatch",
      placeHolder: "https://github.com/owner/repo",
      value: selection.startsWith("https://github.com/") ? selection : "",
    });
    if (!input) return;
    const match =
      /^https:\/\/github\.com\/([a-zA-Z0-9][a-zA-Z0-9-]{0,38})\/([a-zA-Z0-9_.-]{1,100})\/?$/.exec(
        input.trim(),
      );
    const name = match?.[2].replace(/\.git$/i, "");
    if (
      !name ||
      match[1].endsWith("-") ||
      name.endsWith(".") ||
      /^(con|aux|nul|prn|com\d|lpt\d)(\.|$)/i.test(name)
    )
      throw Error("Enter a public repository root URL.");
    if (
      !(await env.openExternal(
        Uri.parse("hatchdesk://open/" + match[1] + "/" + name),
      ))
    )
      throw Error("Open Hatch once on Windows, then try the link again.");
  });
}
exports.activate = activate;
