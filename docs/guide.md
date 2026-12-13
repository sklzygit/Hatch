# Hatch quick start

[Download for Windows x64](https://github.com/sklzygit/Hatch/releases/latest) · [Watch the demo](https://openhatch.app/#demo) · [Build from source](../README.md#run-the-desktop-app)

## Choose a download

Choose how you want to run Hatch on Windows x64.

### Windows installer

Setup installs Hatch for your Windows account and can download WebView2. The installer is unsigned.

[Download for Windows](https://github.com/sklzygit/Hatch/releases/latest/download/Hatch-Setup-x64.exe)

1. Download **Hatch-Setup-x64.exe**.
2. Verify the download before running the installer.
3. Follow the prompts, then open **Hatch** from the Start menu.

### Portable version

Extract [Hatch-Portable-x64.zip](https://github.com/sklzygit/Hatch/releases/latest/download/Hatch-Portable-x64.zip) and open **Hatch.exe**. WebView2 is required.

### Verify your download

Open PowerShell in your downloads folder. Run the command below, changing the filename if you chose the portable version. Compare the SHA-256 value with the corresponding line of [SHA256SUMS.txt](https://github.com/sklzygit/Hatch/releases/latest/download/SHA256SUMS.txt) in the same release. A matching checksum verifies the bytes against that release. It does not authenticate the publisher.

```powershell
Get-FileHash .\Hatch-Setup-x64.exe -Algorithm SHA256
```

## Try it without changing a project

Open **Settings > Sample project**, select **View setup plan** and choose **Preview install**. Choose **Run demo**, then **Close** and **Finish example** to practice adding settings. The example makes no project changes.

## Open with Hatch

In a build with link support, choose **Import from GitHub** and expand **Open with Hatch links**. Select **Enable links** to register this copy for your Windows account. Before moving or removing it, return here and select **Disable links**. A different copy cannot take over the existing registration.

Open [the badge generator](https://openhatch.app/open.html) in a browser. Paste a public GitHub repository URL and select **Open in Hatch**. Review the owner and repository in Hatch. Only **Check for downloads** requests repository details. To work with source code, choose a parent folder and select **Save and scan**. Without link support, use **Copy URL** and paste the address in Hatch.

The link format is `hatchdesk://open/owner/repository`. It accepts no commands, folder paths, extra parameters or branches. If a dialog is open, Hatch waits and presents the latest pending link after it closes.

Expand **Create a README badge** to preview the Markdown. The badge uses an HTTPS landing page so readers without Hatch can still open GitHub. The generated link points to openhatch.app and includes the repository name after the # sign.

## Work with a repository

Choose **Open project** or **Import from GitHub**. For cloning, install Git for Windows and use a public HTTPS repository root. Choose an existing parent directory. Hatch creates a new child folder and refuses an existing destination.

Hatch automatically selects a clear app or a workspace with its own start command. It treats examples, tests and common native helper folders as secondary choices. Select **Change folder** to see alternatives. When multiple apps are plausible, choose one to check. Selecting a folder runs no project code. Hatch looks up to four folders deep and skips dependency directories. You can open a specific folder directly if it is missing.

Folder hints use names like web and api and detected project types. Follow the project's README when it gives more specific instructions.

Hatch recognizes Maven and Gradle projects, .NET solutions and projects, PHP Composer projects, Dockerfiles and Compose files. It checks for tool files and common wrappers without running them. Check versions, SDKs and services separately. In Node.js, Rust, Go and Python projects, these extra checks appear under **Other tools this project may use**.

Select **Setup plan** for the next recommended step. Expand **Setup order and commands** for the remaining checks. Read each command before approving it. The runtime installer uses WinGet and can change PATH. Restart Hatch afterwards. Approve each download separately. Hatch rescans after a successful install. Stop install can leave partial files.

Hatch supports npm, standalone pnpm and Yarn Classic installed through npm, and the Bun executable. For modern Yarn, install Corepack through npm and use a project with an exact packageManager version such as yarn@4.6.0. Review the displayed version before approving the download. Hatch detects .pnp.cjs and .pnp.js. It can also use Corepack for pinned pnpm versions. Existing lockfiles use npm ci or frozen installs. Missing lockfiles can be created. Installation scripts are skipped, but project configuration can still affect the installer. Only approve trusted projects.

Fill missing keys in your own .env file. Never commit secret values. Select **Rescan**. When all checks pass, use **Review launch** to choose an npm script, Python main.py or app.py, a Rust src/main.rs binary or a Go main package. Read the command before approving. It runs with your permissions. Only run trusted code.

Python uses the project's .venv interpreter when present. Install Python dependencies yourself. Rust and Go use cargo run and go run . respectively. Builds can download code or change project files.

In **Library**, select **Launch groups > New launch group** with two to eight scanned folders. Choose **Review commands**, then **Save only** or **Save and start**. Each launch checks the projects again. Use **Move up** to put services first. **Wait for log text** pauses the group until the preceding service prints that exact text. Leave it empty to proceed immediately. After 45 seconds without a match, Hatch stops the pending group. A log match is a startup signal and does not prove a service is healthy. An app that exits after startup does not stop its peers. **Stop group** ends the remaining members. An individual restart creates an independent session. Removing a folder from the library forgets groups that use it.

Open **Processes** to inspect output, open a detected local server, stop a project or review a restart. Quitting Hatch ends managed projects. Choose **Hide in tray** to keep them running. Expand **Performance and logs** to inspect output. Logs can include secrets. Review output before sharing.

Drop a project folder on the window to scan it. **Check for downloads** sends the repository name to GitHub on request. For Python projects you can create a fresh .venv, then install dependencies manually.

## Command line

Download [hatchdesk.exe](https://github.com/sklzygit/Hatch/releases/latest/download/hatchdesk.exe) to run the standalone scanner from PowerShell.

```powershell
.\hatchdesk.exe setup C:\Projects\example
.\hatchdesk.exe setup C:\Projects\example --json
```

Exit code 0 means all detected checks passed. Code 1 indicates setup steps. Code 2 indicates a scan error. Reports contain local paths and may include script text.

## Desktop apps and websites

For npm projects, Hatch recognizes common Tauri and Electron launch scripts and prioritizes the desktop window over a web preview. The app may use a local server internally. Leave Hatch open during the first build. For a website, localhost means the server is on your own computer. Open its link from Processes. Libraries, unsupported frameworks and custom build systems may have no app to start. Use **Just want to use the app?** in the import window to check for a download from the author.

When reviewing a command, opt into **one-click starts** to enable **Start now** in Library. Hatch rescans the folder and checks a fingerprint of the displayed command before each quick start. This does not verify the contents of project files. Only opt in for trusted folders. Reviewing and starting again with the box unchecked clears the preference.

Expand **Updates** in Settings to check GitHub for stable Hatch releases. Daily checks are optional and happen when Hatch opens. Downloads are manual.

## Project tools

Expand **Choose project tools** to pick an installed Python, Node.js, Go or Rust toolchain. Hatch checks PATH and common installations such as nvm, fnm, Volta, pyenv, uv and rustup. Choices apply only to this folder during the current Hatch session. The Windows default option clears the selection. An existing Python .venv still takes priority for launching scripts.

Version checks use local installations. Hatch recognizes common system, Node LTS and Rust channel aliases when it can match them locally. It does not fetch a list of the latest versions. Unknown aliases require review.

## Interactive terminal

Select **Terminal** and review the folder before choosing **Open terminal**. This opens Windows Command Prompt. Type only commands you trust. Resize the panel using its lower corner. Select **Interrupt** or press Ctrl+C to interrupt a command. Press Escape to focus Close. Closing the terminal ends its process tree. For read-only output use **Processes**.

## Optional project preferences

A project can include a [schema-checked configuration](hatchdesk.schema.json) in hatchdesk.toml at the project root.

```toml
version = 1
launch = "dev"
description = "Start the website locally"
```

The launch name must match an independently detected target. The file can suggest a default and describe it in up to 180 characters. It cannot define commands or grant permission to run them. Personal launch preferences take priority. Review the actual command and repository code before starting.

## Troubleshooting

After a failed clone or install, or in **Processes**, Hatch checks the available output locally for familiar errors. Expand **Matching output** to see the line behind a suggestion. Check the suggestion against the project instructions. Output can contain private information.

Choose **Preview support report** to inspect a short template, then **Copy report** to put it on the clipboard. Hatch includes its version, Windows, the task and a fixed error category. It leaves out raw output, project names, paths, settings and scripts. Fill in the remaining details yourself before sharing. No issue is submitted automatically.

| Symptom | What to check |
| --- | --- |
| No supported project | Open the subfolder containing package.json, Cargo.toml, go.mod, pyproject.toml or requirements.txt. |
| Tool missing after installation | Restart Hatch so it reads the updated PATH. |
| Clone stopped | Look for a partial folder. Inspect it before deciding whether to keep it. |
| Packages appear ready but the build fails | The check only confirms that node_modules exists. Review dependency versions, skipped scripts and native SDKs. |
| No launch button | Finish setup and check that the folder contains a supported entry point. |

For help, [open an issue](https://github.com/sklzygit/Hatch/issues/new/choose) with a minimal example. Redact user names, paths and credentials.

## Get a Windows download

Paste the public repository URL and choose **Check for downloads**. Hatch looks for Windows files in the latest stable release. Check the owner and project instructions before choosing a file. A filename match cannot establish compatibility or publisher identity.

**Save to Downloads** saves one file at a time, up to 4 GiB, in a new Hatch folder under Downloads. You can cancel while the transfer runs. Hatch checks the size and compares the SHA-256 checksum when GitHub supplies one. A matching checksum does not establish that a program is safe.

Choose **Show in Downloads** to inspect the result. You decide whether to open it in Windows. Hatch never starts the installer for you. **Download in browser** uses your browser's download controls and skips Hatch's file checks.

When a release contains only source archives, Hatch shows **Download source ZIP** for that release. The ZIP contains project files. For setup, follow the linked instructions in the project's current README. Hatch can also recognize command-line tools and tools for AI assistants from their introductions. **Work with the source code** opens the folder options for scanning the current default branch, which may differ from the release.

## Save a Windows app

Open **Apps** in the sidebar. Select **Find installed apps** to see programs listed in Windows App Paths. The list is local and can be incomplete. Use **Choose an .exe** for a portable program or an app missing from the list. Choose the installed program itself. For an archive, extract the files first.

Review the file location and select **Save app**. Hatch remembers the path in apps.json in its local app data folder. **Launch** opens the program currently at that path through Windows. Only save apps in locations you trust. Hatch does not verify the publisher or detect when a file is replaced at the same path. Apps run independently of the project processes that Hatch manages.

Use **Refresh** after moving a program, then **Locate** to reconnect it. **Remove from Apps** forgets the shortcut and leaves the program and its files in place.

## Check for app updates

In **Apps**, select **Link GitHub repo** on a saved program. Verify the public repository belongs to the publisher. Enter the installed version from the program's About screen and select **Save tracking**. If you came from **Go to Apps** after a download, Hatch suggests that repository. Confirm the correct program and version yourself.

Select **Check GitHub now** to compare the recorded version with the latest stable GitHub release. Numeric versions such as 1.9 and v1.10.0 can be compared automatically. Review custom version names manually. The optional daily setting checks when Apps opens, at most once per 24 hours automatically. You can always retry manually. Checks send the public repository name to GitHub. Hatch stores the link, version and last check details locally.

Review the release notes before downloading. Use **Save to Downloads** to keep the file separate from the installed program. Back up any local data and follow the publisher's instructions. An installer you launch can change files. After installation, confirm the version in the program and enter it under **Edit tracking**. If the program moved, use **Locate** to reconnect it. **Unlink repository** stops tracking and leaves the app in your library.

## Update a project from GitHub

In **Library**, select **Check for updates** on a project. Confirm the GitHub owner, branch and folder. Updating a project inside a larger repository updates the whole repository. Stop any running apps that use that folder first.

**Check GitHub now** fetches the latest branch history. It refreshes Git's record of the remote branch and leaves project files alone. Review the incoming commit count, up to ten recent commit summaries and a summary of up to fifteen changed files. For a full review, inspect the changes in your Git client.

**Update project** moves the branch to the reviewed commit only when Git can fast-forward. Hatch checks again for local changes and stops if the review is stale. It won't discard your edits, combine diverged histories, or push commits. If you see a warning, save local work in Git or ask a maintainer for help. Do not delete unfamiliar files to clear a warning.

Choose **Scan updated project** to review setup changes. One-click starts for saved projects in this repository need fresh approval. Updating does not install dependencies or launch code.

This workflow supports standard public HTTPS GitHub clones with a branch tracking the same branch name on origin. Use your Git client for private or SSH repositories, linked worktrees, custom Git configurations or conflicts.

## Uninstall a Windows app

Open **Manage** on the app card and choose **Remove shortcut** to forget a saved program and its GitHub tracking in Hatch. Confirm with **Remove from Apps**. The executable, downloads and project folders stay on disk.

To uninstall the program from Windows, choose **Manage > Uninstall** on its Apps card. Hatch checks Windows registration details locally. A program may use the saved executable as its icon, and several applications may share a folder. Treat matches as suggestions. Confirm the publisher, program name and version yourself. If the program is portable or missing from the list, check the publisher's instructions before removing any files.

Save your work, close the program and back up important data. Select **Open Installed apps**. Windows opens its settings page. Find the correct entry and choose **Uninstall** there. Read the publisher's prompts and choose to keep data and settings if offered. Hatch cannot predict or control which files the uninstaller removes.

Return to Hatch and choose **Check again**. This checks whether the executable still exists at its saved path. An unavailable file can also mean the program moved. Choose **Review shortcut removal** if you're ready to forget it, or close the review and use **Locate** to reconnect a moved program.

## Keep projects running in the tray

Choose **Hide in tray** to hide Hatch without stopping your projects. Click the Hatch icon near the Windows clock to restore the window. Right-click the icon to see the running project count and project menus. **Show project** opens its Processes view. **Restart** opens a confirmation in Hatch. **Stop** ends that project and its child processes.

By default, closing the main window quits Hatch. To keep it running instead, open **Settings** and enable **Keep Hatch in the tray when I close the window**. Quit from the tray to end Hatch and its managed projects. Programs launched separately from **Apps** stay open.

For setup versions and tools, expand **Technical details** on the project overview. **Settings** also includes the sample project, feedback, Hatch updates and **Open by folder path**.

Expand **Why this recommendation?** in the GitHub preview to see what Hatch found. It checks common tool names on your local PATH without executing them. This estimate cannot verify version requirements or guarantee the project will run. Missing development tools may only matter when building from source.
