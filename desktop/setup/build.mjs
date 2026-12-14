import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";

export function compileSetup(folder, fixture = false) {
  const framework = join(
    process.env.WINDIR,
    "Microsoft.NET",
    "Framework64",
    "v4.0.30319",
  );
  const src = resolve("desktop/setup");
  execFileSync(
    join(framework, "csc.exe"),
    [
      "/nologo",
      "/target:winexe",
      "/platform:x64",
      "/optimize+",
      "/codepage:65001",
      "/win32icon:" + resolve("desktop/icons/icon.ico"),
      "/out:" + join(folder, "HatchSetup.exe"),
      "/resource:" + resolve("mark.svg") + ",mark.svg",
      "/resource:" + join(src, "Setup.xaml") + ",Setup.xaml",
      ...["PresentationCore", "PresentationFramework", "WindowsBase"].map(
        (x) => "/reference:" + join(framework, "WPF", x + ".dll"),
      ),
      "/reference:System.Xaml.dll",
      "/reference:System.Windows.Forms.dll",
      join(src, "Setup.cs"),
      join(src, "Bird.cs"),
      ...(fixture
        ? ["/main:HatchSetup.Driver", join(src, "test/Driver.cs")]
        : []),
    ],
    { stdio: "inherit" },
  );
}

export function nsisCompiler() {
  const cache = join(process.env.LOCALAPPDATA, "tauri");
  const compiler = readdirSync(cache)
    .filter((n) => /^NSIS-[0-9]/i.test(n))
    .sort((a, b) => b.localeCompare(a, "en", { numeric: true }))
    .concat("NSIS")
    .map((n) => join(cache, n, "makensis.exe"))
    .find((p) => existsSync(p));
  if (!compiler) throw Error("Tauri NSIS compiler missing");
  return compiler;
}
export function bundleSetup(output) {
  const dir = resolve("target/release/nsis/x64");
  const compiler = nsisCompiler();
  compileSetup(dir);
  // Keep Tauri's generated install, uninstaller and WebView2 logic intact.
  // Fail the build if a future template moves an integration point.
  const read = (file) =>
    readFileSync(file, "utf8")
      .replace(/^\uFEFF/, "")
      .replaceAll("\r", "");
  function patch(text, anchor, replacement) {
    if (text.split(anchor).length !== 2)
      throw Error("Review updated NSIS template near " + anchor);
    return text.replace(anchor, () => replacement);
  }
  let source = read(join(dir, "installer.nsi"));
  source = patch(
    source,
    '!define OUTFILE "nsis-output.exe"',
    '!define OUTFILE "' + resolve(output).replaceAll("$", "$$$$") + '"',
  );
  source = patch(
    source,
    '!define INSTALLERICON ""',
    '!define INSTALLERICON "${TAURIDIR}\\icons\\icon.ico"',
  );
  source = patch(
    source,
    "Function .onInit",
    read("desktop/setup/bridge.nsh") + "\nFunction .onInit",
  );
  source = patch(
    source,
    "  ; Abort downgrades",
    "  Call HatchWelcome\n  ; Abort downgrades",
  );
  const file = '  File "${MAINBINARYSRCPATH}"';
  source = patch(source, file, "  !insertmacro HatchSignal files\n" + file);
  source = patch(
    source,
    "  ; Create start menu shortcut",
    "  !insertmacro HatchSignal links\n  ; Create start menu shortcut",
  );
  source = patch(
    source,
    "    Call CreateOrUpdateDesktopShortcut",
    String.raw`    StrCmp $HatchUI 1 0 +2
    IfFileExists "$PLUGINSDIR\desktop" 0 +2
    Call CreateOrUpdateDesktopShortcut`,
  );
  source = patch(
    source,
    "Function .onInstSuccess",
    "Function .onInstSuccess\n  StrCmp $HatchUI 1 0 +3\n  Call HatchDone\n  Return",
  );
  const processes = patch(
    read(join(dir, "process.nsh")),
    "        IfSilent kill_",
    "        StrCmp $HatchUI 1 kill_failed_${UniqueID}\n        IfSilent kill_",
  );
  // The process macro is shared with the uninstaller. Its variables default to empty.
  source = patch(source, '!include "process.nsh"', processes);
  writeFileSync(join(dir, "hatch.nsi"), source);
  execFileSync(
    compiler,
    [
      "/V2",
      "/INPUTCHARSET",
      "UTF8",
      "/DADDITIONALPLUGINSPATH=" + dir,
      "hatch.nsi",
    ],
    { cwd: dir, stdio: "inherit" },
  );
}
