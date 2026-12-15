![Hatch for Windows](docs/banner.png)

# Hatch

[![Windows checks](https://github.com/sklzygit/Hatch/actions/workflows/check.yml/badge.svg)](https://github.com/sklzygit/Hatch/actions/workflows/check.yml) [![Release](https://img.shields.io/github/v/release/sklzygit/Hatch?color=e65319)](https://github.com/sklzygit/Hatch/releases/latest) [![License](https://img.shields.io/badge/license-MIT-211f1d)](LICENSE)

**Find, install and run GitHub projects on Windows.** Search for an app or paste a GitHub link. Hatch looks for a Windows download and walks you through setup when you need it.

[![Get OpenHatch from Microsoft Store](https://img.shields.io/badge/Microsoft_Store-OpenHatch-0078D4?style=for-the-badge)](https://apps.microsoft.com/detail/9NH06C7Q6D8C) [![Download Hatch for Windows x64](https://img.shields.io/badge/Download_for_Windows-x64-ff7943?style=for-the-badge)](https://github.com/sklzygit/Hatch/releases/latest/download/Hatch-Setup-x64.exe) [![Add to Chrome](https://img.shields.io/badge/Add_to_Chrome-Open_with_Hatch-ff7943?style=for-the-badge&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/open-with-hatch/ghikloknjefibamhccbdmccoodfemcbo)

[Website](https://openhatch.app/) · [Quick start](https://openhatch.app/docs.html) · [Watch the demo](https://openhatch.app/#demo) · [Portable ZIP](https://github.com/sklzygit/Hatch/releases/latest/download/Hatch-Portable-x64.zip) · [All downloads and checksums](https://github.com/sklzygit/Hatch/releases/latest)

![Hatch Library with six Windows apps, search, favourites and collections](library.png)

## What can I do with Hatch?

| I want to… | Start here |
| --- | --- |
| Find an app for a task | Search **Discover** for something like “record my screen”. Compare releases and save apps to your wishlist. |
| Try a project I found on GitHub | Install Hatch first, then use **Open with Hatch** in Chrome or paste the link into Hatch. |
| Download several apps | Add files to **Downloads**, change their order and review each one before opening it. |
| Keep everything together | Add apps and projects to **Library**, organise collections and press **Ctrl+K** to find them. |

Hatch is listed as [**OpenHatch** on the Microsoft Store](https://apps.microsoft.com/detail/9NH06C7Q6D8C). The Store handles updates for this edition. To install it with WinGet, run the following in Terminal.

```powershell
winget install --id 9NH06C7Q6D8C --source msstore
```

**System requirements** · Windows x64 and WebView2. The installer can download WebView2 during setup. For the portable version, extract the ZIP and open **Hatch.exe**. The installer and executables downloaded directly from GitHub lack a Windows publisher signature. [Learn how to verify a download](https://openhatch.app/docs.html#choose-a-download).

<details>
<summary>See the welcome screen</summary>

![Hatch welcome screen with GitHub import and local folder choices](preview.png)

</details>

## Start with GitHub

1. Paste a public GitHub project link on the welcome screen and select **Check link**. From Library, use **Add to library → Import from GitHub**.
2. Review the recommended Windows download. Hatch checks the size and compares SHA-256 when GitHub provides a digest.
3. Review the installer or portable files before proceeding. Choose **Add to Library** to save a shortcut. Opening the app is a separate step.
4. If there’s no Windows download, read the project instructions or choose **Set up with Hatch** when available. Select a folder, then **Save and scan**.

Hatch can help you find a desktop app inside a larger repository or open a web project in your browser. A passing scan cannot guarantee a project will work. Only run code you trust. Project commands run with your Windows permissions.

## First run

After **Save and scan**, Hatch guides you through setup and asks before running commands. Choose **Finish later** to pause, then **Finish setup** in Library. Websites run locally and open in your browser. Desktop apps open their own window.

**Help** checks missing tools, incomplete Node packages and broken shortcuts. **Updates** checks projects and linked apps together, with a separate review for each change.

## Everyday use

| What you want to do | Where to go |
| --- | --- |
| Launch a program you already installed | [Installed apps](https://openhatch.app/docs.html#save-a-windows-app) remembers installed and portable programs. |
| Check for a newer version | [Link a GitHub repo](https://openhatch.app/docs.html#check-for-app-updates) to compare your recorded version with the latest stable release. |
| Update a project | [Library](https://openhatch.app/docs.html#update-a-project-from-github) shows incoming commits and only applies a reviewed fast-forward to a clean checkout. |
| Run several projects together | Expand **Launch groups** in Library to review and start a group of two to eight projects. |
| Keep a project running | [Hide in tray](https://openhatch.app/docs.html#keep-projects-running-in-the-tray) keeps projects active. Quitting Hatch stops managed projects. Separately launched apps stay open. |

## Optional GitHub sign-in

Choose **Sign in** to browse your repositories and stars. When signed in, Discover uses your GitHub session for public search and release checks. For a private project, grant Hatch access on GitHub and select the repository in Hatch. Windows Credential Manager stores your profile and GitHub tokens on this PC. Hatch renews access automatically when you use GitHub. GitHub may ask you to sign in again if access expires or is revoked. Signing out leaves downloaded files and local Library entries on this PC.

For private updates, find the repository in your account during the current session, then choose **Updates → Check all**. Git checks the tracked branch over HTTPS. Review each update before applying it. SSH remotes and importing a specific branch are unsupported.

Hatch saves your library and settings locally. See [the guide](https://openhatch.app/docs.html) for supported tools and limitations.

## Run the desktop app

Install Node.js with npm, stable Rust for MSVC and the [Tauri Windows prerequisites](https://v2.tauri.app/start/prerequisites/). From the repository root run

```powershell
npm ci
npm start
```

Choose **Open a folder** or drag a project folder into Hatch. To explore without running a project, choose **Try a sample**.

## Project library

Search by name, path or framework. Open a project to refresh the setup check. Pin frequent projects and expand their details to see the folder and tools.

Hatch stores paths, names, framework tags, pin status, issue counts and scan times in local app storage. Removing a project clears its saved entry and leaves the folder intact. Use **Undo** before leaving the library to restore the last removed entry.

Open **Settings → Storage** to inspect large folders, copy older portable apps out of Downloads and review individual downloads for cleanup.

## Install missing runtimes

For a missing runtime without a declared version constraint, select **Setup plan** and review the Windows Package Manager command. Hatch offers Node.js LTS, Python 3.13, Go and Rustup. Each install requires a separate confirmation. Restart Hatch after installation and scan again to check PATH.

Hatch uses the WinGet community source with automatic upgrades disabled. Windows may request elevation. If WinGet needs interactive agreements or a different version, finish setup manually. Stopping WinGet may not stop a separate installer it has launched.

## Install project dependencies

Try **Settings > Sample project > Setup plan > Preview install** for a [simulated walkthrough](setup.png). The demo leaves your files alone.

For a trusted npm project without node_modules, open **Setup plan > Review npm install**. Check the folder and command before choosing **Install packages**. Hatch runs the npm bundled with Node.js, streams its output and rescans on success.

- Hatch uses npm ci for locked npm projects and npm install otherwise. Skipped lifecycle scripts can leave packages needing extra setup.
- npm can contact registries and change project files. Review the manifest, lockfile and npm configuration first. Only run this on trusted projects.
- **Stop install** requests cancellation. The installer also stops npm after five minutes. Partial changes are possible. Check the folder before retrying.
- Hatch also supports standalone pnpm and Yarn Classic installed through npm, plus Bun. Existing lockfiles use frozen installs. For modern Yarn, use Corepack with an exact version in package.json. The package check detects node_modules or a Yarn Plug'n'Play map but cannot verify all installed files.

## Finding the app

Hatch looks for an application entry point and checks which folders belong to the same project. When one target is clear, it opens that folder for review. Use **Change folder** to override the choice. Multiple applications remain selectable. See the [import guide](https://openhatch.app/docs.html) for supported desktop scripts and web projects.

Hatch supports optional one-click starts for previously approved commands. To open a workspace from VS Code, see [Hatch for VS Code](vscode/README.md).

## Open with Hatch

**Maintainers** can [check a release](https://openhatch.app/developers.html) against Hatch’s Windows download rules and generate a README badge without installing anything.

The [Open with Hatch extension](https://chromewebstore.google.com/detail/open-with-hatch/ghikloknjefibamhccbdmccoodfemcbo) adds an **Open with Hatch** split button with GitHub's original Code menu on public GitHub repositories. It also offers a toolbar shortcut to copy the repository address.

Try the [link setup guide](https://openhatch.app/docs.html#open-with-hatch) and [link generator](https://openhatch.app/open.html). Open Hatch once on Windows. Links only prefill the repository address. Hatch waits for you to approve downloads.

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
- When .env.example exists, Hatch compares key names against .env. Reports omit values. The desktop form adds missing names to .env in plain text. Use it only for trusted projects.
- The desktop app adds package and project details to the shared scan. React renders the checklist and suggested commands. The CLI is read-only. The desktop app can install dependencies with npm, pnpm, Yarn Classic or Bun after confirmation. Supported Python projects can install prebuilt packages from PyPI into .venv.

## Package for Windows x64

Installed copies check GitHub at launch and every five minutes while open. They download stable updates automatically by default. Choose **Settings → Hatch updates → Restart to update** when ready. Portable copies use the portable ZIP. Versions through 0.6.0 require a one-time manual upgrade to a build with the updater.

### Signing updates

Run `./release.ps1` after packaging and staging the VS Code extension. It signs the final installer with the version from Cargo and verifies the signature against `desktop/update.pub`. Publish `Hatch-Setup-x64.exe.sig` beside the matching installer on the corresponding stable vX.Y.Z release. This signature is independent of Windows Authenticode.

Use a protected signing environment. The release workflow expects the matching `TAURI_SIGNING_PRIVATE_KEY` secret and, when applicable, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Local Windows builds also support a current-user DPAPI-protected signing key under `%LOCALAPPDATA%\HatchSigning\updater.dpapi`. Keep a secure backup before distributing the first updater build. Never commit a private key. Forks should configure their own repository and key before distribution.

Run `npm run package` on Windows after installing the build prerequisites. The packaging script remaps home and workspace paths in compiler output and writes SHA-256 checksums next to the executables.

- The per-user desktop installer is in `target/release/bundle/nsis/`. It installs the graphical app and may download WebView2 during setup. Local builds are unsigned.
- The standalone CLI is `target/release/hatchdesk.exe`. Use it directly or put it in a folder on PATH.

Interactive setup uses a WPF window built with the Windows .NET Framework 4.x compiler. Tauri's NSIS installer handles file installation, shortcuts and removal. Command-line installations keep Tauri's standard behaviour. If the animated window cannot start, the standard wizard is available.

After packaging, run `node desktop/setup/test/run.mjs` on Windows to check animation bounds, cancellation, installation and upgrade using a disposable fixture. Test the full installer in an isolated Windows session before publishing.

Run `npm test` for library tests and `cargo test --workspace --locked` after `npm run build` for scanner and desktop tests.

## Scanner scope

Hatch recognizes Java, .NET, PHP, Docker and Compose project files. Checks for these tools are read-only. See the [setup guide](https://openhatch.app/docs.html) for limitations.

Numeric versions in `.nvmrc`, `.node-version`, `.python-version` and `rust-toolchain.toml` are compared with installed tools. Common local aliases are checked against the available runtime. Unresolved aliases require manual review. Hatch compares Node.js against `engines.node`, Python against `project.requires-python`, rustc against a direct `package.rust-version` and Go against the `go` directive. It checks the tools on PATH from a temporary directory. Project-specific environments, inherited Rust versions, native SDKs and individual package versions are outside these checks. A passing scan does not guarantee a successful build. Workspaces with nested applications should be scanned one app at a time. Alternative environment files may produce misleading results.

Run `npm run dev` for the browser-only design preview. Local scans require the desktop app or CLI.

## Contribute

[Report a bug](https://github.com/sklzygit/Hatch/issues/new?template=bug.yml) | [Suggest a feature](https://github.com/sklzygit/Hatch/issues/new?template=feature.yml)

Start with the [contributor guide](CONTRIBUTING.md). Please report suspected security issues [privately](SECURITY.md).

Hatch is available under the [MIT license](LICENSE). [Third-party packages](docs/third-party.txt) retain their own licenses. Hatch is independent of GitHub and the Python Packaging Authority.
