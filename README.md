![Hatch. From clone to first run.](brand/banner.png)

# Hatch

[![Windows checks](https://github.com/sklzygit/Hatch/actions/workflows/check.yml/badge.svg)](https://github.com/sklzygit/Hatch/actions/workflows/check.yml) [![Release](https://img.shields.io/github/v/release/sklzygit/Hatch?color=e65319)](https://github.com/sklzygit/Hatch/releases/latest) [![License](https://img.shields.io/badge/license-MIT-211f1d)](LICENSE)

Clone a public GitHub repository, check your Windows development tools and review the steps to get a project running. Hatch combines a React desktop interface with a Rust scanner and standalone CLI.

**[Download Hatch for Windows x64](https://github.com/sklzygit/Hatch/releases/latest)** | [Website and demo](https://sklzygit.github.io/Hatch/) | [Quick start](docs/guide.md)

[Desktop setup](#run-the-desktop-app) | [CLI](#use-the-cli) | [Project library](#project-library) | [Brand kit](brand/README.md)

## Start with GitHub

![Importing a public repository in Hatch](clone.png)

1. Install Git for Windows if needed. Select **Clone GitHub repo** and paste a public URL such as `https://github.com/expressjs/express`.
2. Choose an existing parent folder. Check the new folder name and select **Clone and scan**. Hatch refuses existing destinations. A stopped clone can leave a partial folder.
3. Review the setup plan. Each installation requires confirmation. For a monorepo, open the app subfolder if the root has no supported manifest.
4. When all checks pass for an npm project, **Review launch** shows its `dev` script or falls back to `start`. Only run code you trust. The script runs in a separate terminal with your permissions. Stop it there with Ctrl+C.

Cloning uses HTTPS without saved credentials, submodules or project setup scripts. Private repos, SSH and branch-specific links are outside this release. Other package managers and language runtimes use manual launch steps.

![Hatch in dark mode](dark.png)

## Run the desktop app

Install Node.js with npm, stable Rust for MSVC and the [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/). From the repository root run

```powershell
npm ci
npm start
```

Select **Open project** or paste the path to a folder containing package.json, Cargo.toml, pyproject.toml, requirements.txt or go.mod. The initial Orbit Studio workspace is illustrative. Hatch keeps your project library on this device. Use **Rescan** after making changes. Restart Hatch after changing PATH.

## Project library

After your first local scan, Hatch opens to the library on the next launch. Search by folder, project name or framework. Pin frequent projects to the top and select **Scan** to refresh a result. The dashboard shows the previous scan time and issue count until you scan again.

![Dark project library with sample projects](library.png)

Hatch stores paths, names, framework tags, pin status, issue counts and scan times in local app storage. Removing a project clears its saved entry and leaves the folder intact. Use **Undo** before leaving the library to restore the last removed entry.

## Install missing runtimes

For a missing runtime without a declared version constraint, select **Setup plan** and review the Windows Package Manager command. Hatch offers Node.js LTS, Python 3.13, Go and Rustup. Each install requires a separate confirmation. Restart Hatch after installation and scan again to check PATH.

Hatch uses the WinGet community source with automatic upgrades disabled. Windows may request elevation. If WinGet needs interactive agreements or a different version, finish setup manually. Stopping WinGet may not stop a separate installer it has launched.

## Install project dependencies

Try **Sample project > Setup plan > Preview install** for a [simulated walkthrough](setup.png). The demo leaves your files alone.

For a trusted npm project without node_modules, open **Setup plan > Review npm install**. Check the folder and command before choosing **Install packages**. Hatch runs the npm bundled with Node.js, streams its output and rescans on success.

- The installer uses `npm install --ignore-scripts --no-audit --no-fund --progress=false`. Skipped lifecycle scripts can leave packages needing extra setup.
- npm can contact registries and change project files. Review the manifest, lockfile and npm configuration first. Only run this on trusted projects.
- **Stop install** requests cancellation. The installer also stops npm after five minutes. Partial changes are possible. Check the folder before retrying.
- Other package managers remain manual. The package check looks for the node_modules directory and cannot verify its contents.

## Use the CLI

The Rust CLI works independently of the frontend. Its name is `hatchdesk` so it can coexist with [PyPA Hatch](https://hatch.pypa.io/).

```powershell
cargo run -- setup .
cargo run -- setup C:\Projects\example --json
cargo test
```

Exit code 0 means all detected checks passed, 1 means there are setup steps and 2 means the scan failed.

## What gets checked

- The shared Rust library detects Node.js, React, Vite, Next.js, Python, Go, Rust and Tauri from files in the selected folder.
- Hatch probes tool versions and looks for node_modules. It recognizes npm, pnpm, Yarn and Bun.
- When .env.example exists, Hatch compares key names against .env. Reports omit values.
- The CLI and Tauri app use the same report. React renders the checklist and suggested commands. The CLI is read-only. The desktop app can install npm dependencies after confirmation.

## Package for Windows x64

Run `npm run package` on Windows after installing the build prerequisites. The packaging script remaps home and workspace paths in compiler output and writes SHA-256 checksums next to the executables.

- The per-user desktop installer is in `target/release/bundle/nsis/`. It installs the graphical app and may download WebView2 during setup. Local builds are unsigned.
- The standalone CLI is `target/release/hatchdesk.exe`. Use it directly or put it in a folder on PATH.

Run `npm test` for library tests and `cargo test --workspace --locked` after `npm run build` for scanner and desktop tests.

## Scope of 0.3

Hatch compares Node.js against `engines.node`, Python against `project.requires-python`, rustc against a direct `package.rust-version` and Go against the `go` directive. It checks the tools on PATH from a temporary directory. Project-specific environments, inherited Rust versions, native SDKs and individual package versions are outside these checks. A passing scan does not guarantee a successful build. Workspaces with nested applications should be scanned one app at a time. Yarn Plug'n'Play and alternative environment files may produce misleading results.

Run `npm run dev` for the browser-only design preview. Local scans require the desktop app or CLI.

## Contribute

[Report a bug](https://github.com/sklzygit/Hatch/issues/new?template=bug.yml) | [Suggest a feature](https://github.com/sklzygit/Hatch/issues/new?template=feature.yml)

Start with the [contributor guide](CONTRIBUTING.md). Please report suspected security issues [privately](SECURITY.md).

Hatch is available under the [MIT license](LICENSE). [Third-party packages](docs/third-party.txt) retain their own licenses. Hatch is independent of GitHub and the Python Packaging Authority.
