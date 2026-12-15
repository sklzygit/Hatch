# Hatch quick start

[Download for Windows x64](https://github.com/sklzygit/Hatch/releases/latest) · [Watch the demo](https://openhatch.app/#demo) · [Build from source](../README.md#run-the-desktop-app)

## Choose a download

On Windows x64, open [OpenHatch in the Microsoft Store](https://apps.microsoft.com/detail/9NH06C7Q6D8C) and select **Install**. The Store manages updates for this edition.

**WinGet** installs the same Store edition. Open Terminal and run this command.

```powershell
winget install --id 9NH06C7Q6D8C --source msstore
```

**Direct downloads from GitHub** · Choose the installer for setup or the portable ZIP to run Hatch from a folder.

### Windows installer

1. [Download Hatch-Setup-x64.exe](https://github.com/sklzygit/Hatch/releases/latest/download/Hatch-Setup-x64.exe).
2. Check the file before opening it. Builds are unsigned. See **Verify your download** below.
3. Run the installer and follow the prompts. Setup may download WebView2.
4. Open **Hatch** from the Start menu.

> **Ready?** Look for **Import from GitHub** in the sidebar.

### Portable version

1. [Download Hatch-Portable-x64.zip](https://github.com/sklzygit/Hatch/releases/latest/download/Hatch-Portable-x64.zip). Verify the file before opening it.
2. Right-click the ZIP and choose **Extract All**.
3. Open the extracted folder and double-click **Hatch.exe**.

> **Ready?** Look for **Import from GitHub**. The portable version requires WebView2.

### Verify your download

1. Open PowerShell in the folder containing your download.
2. Run the command for your file.
3. Compare the hash with the matching entry in [SHA256SUMS.txt](https://github.com/sklzygit/Hatch/releases/latest/download/SHA256SUMS.txt). Stop if they differ. A match verifies file contents but cannot authenticate the publisher.

```powershell
Get-FileHash .\Hatch-Setup-x64.exe -Algorithm SHA256
```

```powershell
Get-FileHash .\Hatch-Portable-x64.zip -Algorithm SHA256
```

## Try it without changing a project

Practice setup without changing any project files.

### Preview a command

1. Open **Help** and choose **Try a sample project**, or choose **Try an example** on the welcome screen.
2. Choose **Preview install**. Read the command Hatch would use.

### Finish the example

1. Select **Run demo** to simulate installing packages.
2. Select **Close** to return to the overview.
3. Check that one setup step remains. Choose **Finish example** to practice adding settings.

[Watch the walkthrough](https://openhatch.app/#demo)

## Discover apps

**For you** suggests related featured apps based on your library and wishlist. This matching happens on your PC. **Installed** means Hatch has a working saved shortcut linked to that GitHub repository.

**Trending** lists public Windows projects created in the last 30 days, ordered by total stars. **New releases** sorts featured apps by their latest stable release date. Opening either list requests public data from GitHub. Popularity does not guarantee safety.

Select an app name to read release notes when available. Featured apps offer a screenshot you can load from the stated site.

1. Choose **Discover** in the sidebar. Try searching for **recording audio** or **transfer phone**.
2. Select the app name to see a usage tip and check its latest GitHub release. Hatch compares the processor names on the files with your PC. A matching name does not guarantee the app will work.
3. Choose **Load screenshot** to fetch an image from the site shown on the button. The picture may show a different version or operating system.
4. Choose **View downloads** to check the project's latest public release. Review the owner and file before downloading. If you already linked an app to the same repository, choose **Show in Library** to find your shortcut.
5. Select the bookmark to keep an app under **Wishlist** on this PC. Bookmarking does not download anything.

### Search beyond featured apps

Type a task or an app name and press **Enter** or choose **Search GitHub**. You can also enter a public GitHub address or an owner and repository name. Hatch sends submitted searches to GitHub. Sign-in is optional. When signed in, Hatch uses your GitHub session for public searches and release checks. Discover only lists public repositories. It requests project images from GitHub for visible results. Browsing featured apps works offline.

If GitHub pauses guest requests, you can wait until the displayed time or select **Sign in and retry**. Hatch repeats the search with your filters after you approve sign-in. Recent searches and release details are reused in memory for up to five minutes.

Use **Filters** to choose installers, ZIP archives, EXE programs or Windows app packages. **Matches my processor** requires a file labelled for your processor. Files without that label are hidden. You can also limit results by stars or when code was last pushed, see saved apps only or hide apps linked to your Library. Choose **Apply filters**. Remove individual filters above the results or choose **Clear filters**.

Hatch checks four releases at a time. **Windows files only** shows candidates found so far. Use **Check more downloads** to check another group, or **More results** to fetch another page. **Most stars** sorts by GitHub popularity. Stars and icons do not verify the owner or the software.

Choose **Review project** to inspect a result even when Hatch hasn’t found a Windows download. Check the repository owner before continuing. Save an app using the bookmark to find it later under **Wishlist**.

### Share an app

Select the link icon on a Discover card and send the copied address to a friend. The link opens a page showing the repository. Your friend can choose **Open in Hatch** to review it. The link contains no local file paths or account details.

### Find apps from anywhere

Press **Ctrl+K** and start typing. A **View downloads** result opens the project's download review. An **Open** result launches an app already in your Library.

## Open with Hatch

### Open a project link

1. Start Hatch on Windows. Hatch registers links for your Windows account automatically.
2. Visit the [badge generator](https://openhatch.app/open.html) and paste a public GitHub repository address.
3. Select **Open in Hatch** and confirm the browser prompt.

> **Check the result** — Hatch should display the owner and repository. Check both before selecting **Check for downloads**.

If the link doesn’t open, use **Copy URL** and paste it into **Import from GitHub**. If you moved the portable app, open it once from the new folder.

<details>
<summary>Link format and README badges</summary>

The link format is `hatchdesk://open/owner/repository`. It accepts no commands, folder paths, extra parameters or branches. If a dialog is open, Hatch waits and presents the latest pending link after it closes.

Expand **Create a README badge** to preview the Markdown. The badge uses an HTTPS landing page so readers without Hatch can still open GitHub. The generated link points to openhatch.app and includes the repository name after the # sign.

</details>

## Work with a repository

### Check for a Windows app

1. Copy the address of a public GitHub project. Use its main page, such as [github.com/sklzygit/Hatch](https://github.com/sklzygit/Hatch).
2. Choose **Import from GitHub**, paste the link and confirm the owner.
3. Select **Check for downloads**. This sends the repository name to GitHub.

> **Found a Windows app?** Follow [Get a Windows download](https://openhatch.app/docs.html#get-a-windows-download). You can stop here.

### Sign in for private projects

1. Select **Sign in** and follow the GitHub device prompt. Approve only a code you requested in Hatch.
2. Find the project under **Your repositories**. If it’s missing, check which repositories you granted Hatch access to on GitHub.
3. Choose a folder and select **Save and scan**. Hatch stores your sign-in in Windows Credential Manager and renews access when needed. If you signed in before 0.8.0, you may need to sign in once more to enable renewal. Signing out removes the saved credential. It leaves files and Library entries on this PC.
4. After restarting Hatch, find the private project in your account before choosing **Updates → Check all**. Hatch remembers private repositories listed during that session.

### If only source code is available

1. Read the README to check whether the project runs on Windows. Cloning requires Git for Windows.
2. Choose **Get the source code**, then pick an existing parent folder.
3. Select **Save and scan**. Hatch creates a new folder. If you already have the project, use **Open project** instead.
4. Check the selected folder. Use **Change folder** if the README names another one.

### Review and start

1. Follow **First run** after importing. For an existing folder, open **Setup plan**. Choose **Finish later** to pause and **Finish setup** in Library to resume.
2. Choose **Add settings** to fill in missing names from `.env.example`. Blank fields are skipped. Hatch saves values in plain text in `.env` and checks that Git ignores the file in repositories. Only enter secrets for trusted projects. Never put secrets in public browser settings.
3. When checks pass, choose **Review launch**. Read the command before approving it. It runs with your permissions.

> **What opens?** A desktop app opens a window. For a website, open the local link in **Running**. Some projects have no launchable app.

<details>
<summary>How Hatch chooses a folder</summary>

Hatch automatically selects a clear app or a workspace with its own start command. It treats examples, tests and common native helper folders as secondary choices. Select **Change folder** to see alternatives. When multiple apps are plausible, choose one to check. Selecting a folder runs no project code. Hatch looks up to four folders deep and skips dependency directories. You can open a specific folder directly if it is missing.

Folder hints use names like web and api and detected project types. Follow the project's README when it gives more specific instructions.

</details>

<details>
<summary>Setup commands and supported runtimes</summary>

Hatch recognizes Maven and Gradle projects, .NET solutions and projects, PHP Composer projects, Dockerfiles and Compose files. It checks for tool files and common wrappers without running them. Check versions, SDKs and services separately. In Node.js, Rust, Go and Python projects, these extra checks appear under **Other tools this project may use**.

Select **Setup plan** for the next recommended step. Expand **Setup order and commands** for the remaining checks. Read each command before approving it. The runtime installer uses WinGet and can change PATH. Restart Hatch afterwards. Approve each download separately. Hatch rescans after a successful install. Stop install can leave partial files.

Hatch supports npm, standalone pnpm and Yarn Classic installed through npm, and the Bun executable. For modern Yarn, install Corepack through npm and use a project with an exact packageManager version such as yarn@4.6.0. Review the displayed version before approving the download. Hatch detects .pnp.cjs and .pnp.js. It can also use Corepack for pinned pnpm versions. Existing lockfiles use npm ci or frozen installs. Missing lockfiles can be created. Installation scripts are skipped, but project configuration can still affect the installer. Only approve trusted projects.

After editing files manually, select **Rescan**. When all checks pass, use **Review launch** to choose an npm script, Python main.py or app.py, a Rust src/main.rs binary or a Go main package. Read the command before approving. It runs with your permissions. Only run trusted code.

Python uses the project's .venv interpreter when present. Choose **Create Python environment**, then **Review Python packages** to install supported requirements.txt entries as prebuilt PyPI packages. Hatch checks for dependency conflicts. For custom indexes, local paths or source builds, follow the project instructions. Supported Django and Streamlit apps open in your browser. Rust and Go use cargo run and go run . respectively. Builds can download code or change project files.

</details>

<details>
<summary>Start several projects together</summary>

In **Library**, select **Launch groups > New launch group** with two to eight scanned folders. Choose **Review commands**, then **Save only** or **Save and start**. Each launch checks the projects again. Use **Move up** to put services first. **Wait for log text** pauses the group until the preceding service prints that exact text. Leave it empty to proceed immediately. After 45 seconds without a match, Hatch stops the pending group. A log match is a startup signal and does not prove a service is healthy. An app that exits after startup does not stop its peers. **Stop group** ends the remaining members. An individual restart creates an independent session. Removing a folder from the library forgets groups that use it.

</details>

<details>
<summary>Stop a project or read its logs</summary>

Open **Running** to inspect output, open a detected local server, stop a project or review a restart. Quitting Hatch ends managed projects. Choose **Hide in tray** to keep them running. Expand **Performance and logs** to inspect output. Logs can include secrets. Review output before sharing.

</details>

<details>
<summary>Folder shortcuts and Python environments</summary>

Drop a project folder on the window to scan it. **Check for downloads** sends the repository name to GitHub on request. For Python projects you can create a fresh .venv, then review supported dependencies.

</details>

## Command line

Download [hatchdesk.exe](https://github.com/sklzygit/Hatch/releases/latest/download/hatchdesk.exe) to run the standalone scanner from PowerShell.

```powershell
.\hatchdesk.exe setup C:\Projects\example
.\hatchdesk.exe setup C:\Projects\example --json
```

Exit code 0 means all detected checks passed. Code 1 indicates setup steps. Code 2 indicates a scan error. Reports contain local paths and may include script text.

## Desktop apps and websites

### What opens when you launch

For npm projects, Hatch recognizes common Tauri and Electron launch scripts and prioritizes the desktop window over a web preview. The app may use a local server internally. Leave Hatch open during the first build. For a website, localhost means the server is on your own computer. Choose **Open in browser** in **Running**. Libraries, unsupported frameworks and custom build systems may have no app to start. Use **Just want to use the app?** in the import window to check for a download from the author.

### Start again from Library

When reviewing a command, opt into **one-click starts** to enable **Open** in Library. Hatch rescans the folder and checks a fingerprint of the displayed command before each quick start. This does not verify the contents of project files. Only opt in for trusted folders. Reviewing and starting again with the box unchecked clears the preference.

### Update Hatch itself

For **OpenHatch** installed from Microsoft Store or WinGet, check for updates in the Microsoft Store Library.

For GitHub downloads, expand **Hatch updates** in Settings to check GitHub for stable Hatch releases. Installed copies check on launch, every five minutes while open, on reconnection and when you return after two minutes since the last check. Hatch downloads signed updates in the background. Select **Update ready** to open Settings. Stop running projects, close project terminals and choose **Restart to update** when ready. Turn off automatic downloads here or use **Check now**. Portable copies need a new portable ZIP.

## Project tools

### Choose a local tool

Expand **Choose project tools** to pick an installed Python, Node.js, Go or Rust toolchain. Hatch checks PATH and common installations such as nvm, fnm, Volta, pyenv, uv and rustup. Choices apply only to this folder during the current Hatch session. The Windows default option clears the selection. An existing Python .venv still takes priority for launching scripts.

### Check versions

Version checks use local installations. Hatch recognizes common system, Node LTS and Rust channel aliases when it can match them locally. It does not fetch a list of the latest versions. Unknown aliases require review.

## Interactive terminal

1. Select **Terminal** and check the folder.
2. Choose **Open terminal**. Windows Command Prompt opens inside Hatch.
3. Type only commands you trust. To stop a command, choose **Interrupt** or press `Ctrl+C`.

Resize from the lower corner. Press Escape to focus **Close**. Closing the terminal ends its process tree. For read-only output use **Running**.

## Optional project preferences

A project can include a [schema-checked configuration](hatchdesk.schema.json) in hatchdesk.toml at the project root.

```toml
version = 1
launch = "dev"
description = "Start the website locally"
```

The launch name must match an independently detected target. The file can suggest a default and describe it in up to 180 characters. It cannot define commands or grant permission to run them. Personal launch preferences take priority. Review the actual command and repository code before starting.

## Troubleshooting

Open **Help**, select a project and choose **Check project**. Review any suggested repair before approving. For a missing program, choose **Locate app**, select its new executable and confirm the path. After a failed launch, **Running** shows troubleshooting suggestions and a route back to setup.

### Find the problem

| Symptom | What to check |
| --- | --- |
| No supported project | Open the subfolder containing package.json, Cargo.toml, go.mod, pyproject.toml or requirements.txt. |
| Tool missing after installation | Restart Hatch so it reads the updated PATH. |
| Clone stopped | Look for a partial folder. Inspect it before deciding whether to keep it. |
| Packages appear ready but the build fails | The check only confirms that node_modules exists. Review dependency versions, skipped scripts and native SDKs. |
| No launch button | Finish setup and check that the folder contains a supported entry point. |

### Get help

After a failed clone or install, or in **Running**, Hatch checks the available output locally for familiar errors. Expand **Matching output** to see the line behind a suggestion. Check the suggestion against the project instructions. Output can contain private information.

Choose **Preview support report** to inspect a short template, then **Copy report** to put it on the clipboard. Hatch includes its version, Windows, the task and a fixed error category. It leaves out raw output, project names, paths, settings and scripts. Fill in the remaining details yourself before sharing. No issue is submitted automatically.

For help, [open an issue](https://github.com/sklzygit/Hatch/issues/new/choose) with a minimal example. Redact user names, paths and credentials.

## Get a Windows download

### Save a file

1. Paste a public link into **Import from GitHub** and select **Check for downloads**.
2. Check the publisher and project instructions before choosing a Windows file. A filename alone cannot establish compatibility.
3. Select **Download installer** or **Download file**. You can continue in the background while Hatch stays open.
4. Follow the steps for your download below.

### Queue another download

Choose **Add to queue** on another release while a download is open. In **Downloads**, choose **Make next** to change the order or **Remove** to skip a waiting file. Finish reviewing the current file before the next download starts. Each installer needs your approval.

After quitting Hatch, choose **Downloads → Check latest** to review a project again. Transfers do not restart automatically. Hatch remembers up to 20 recent project names, statuses and times on this PC. **Clear history** removes past entries and keeps your files.

### Install a downloaded app

1. Hatch checks the file automatically. Read the file name and publisher. Choose **Keep file only** to stop here. Choose **Open installer** only if you trust the source.
2. Finish setup in Windows and return to Hatch. Hatch looks for the app again. If it doesn't appear, select **Choose app folder** and pick the folder named after the app. Hatch checks inside it, including subfolders like `bin`.
3. If several programs appear, choose the one you installed. Select **Add to Library**. Hatch links matching apps to their GitHub project so you can check for updates. Select **Open** when you're ready.

If you cancelled setup, choose **Review installer again**. Hatch checks the saved file again before you decide whether to reopen it. If you hid the download window, select **Download ready** to return.

### Portable ZIP

1. Review and extract the ZIP. Hatch saves the app under **Documents → Hatch → Apps**. Keep that folder in place.
2. Confirm the program and select **Add to Library**. Use **Show in Library** to find it again.

### Manage portable apps

1. Open **Storage** in **Settings** to see how much space apps and projects use. Open a large folder to inspect its contents in File Explorer.
2. If an older shortcut still runs from Downloads, choose **Copy to Hatch** and confirm. Hatch keeps the original files and points the shortcut at the new copy.
3. Try opening the copy. If something is missing, choose **Use original again** before closing Hatch. This works for the most recent copy while the original is unchanged.
4. Once the app works, choose **Review** for an eligible original download. Check the file before confirming. Windows uses the Recycle Bin when available. Cancel if Windows warns that removal would be permanent and you want to keep the file.

Hatch never cleans up automatically. Removing a Library shortcut leaves the files in place.

New repository imports default to **Documents → Hatch → Projects**. Use **Browse** to change the location for an import. If Windows syncs Documents with OneDrive, these folders may sync too. Choose a local folder for private projects you want to keep off cloud storage.

### Only see a source ZIP?

A source ZIP contains project files. Read the instructions before trying to build it. [Import from GitHub](https://openhatch.app/docs.html#work-with-a-repository--if-only-source-code-is-available) scans the default branch, which can differ from the release.

<details>
<summary>File checks, limits and browser downloads</summary>

The download button saves one file at a time, up to 4 GiB, in a new Hatch folder under Downloads. You can cancel while the transfer runs. Hatch checks the size and compares the SHA-256 checksum when GitHub supplies one. A matching checksum does not establish that a program is safe.

Choose **Show in Downloads** to inspect the result. You decide whether to open it in Windows. Hatch asks before opening an installer. **Download in browser** uses your browser's download controls and skips Hatch's file checks.

When a release contains only source archives, Hatch shows **Download source ZIP** for that release. The ZIP contains project files. For setup, follow the linked instructions in the project's current README. Hatch can also recognize command-line tools and tools for AI assistants from their introductions. **Get the source code** opens the folder options for scanning the current default branch, which may differ from the release.

</details>

<details>
<summary>How recommendations work</summary>

Expand **Why this recommendation?** in the GitHub preview to see what Hatch found. It checks common tool names on your local PATH without executing them. This estimate cannot verify version requirements or guarantee the project will run. Missing development tools may only matter when building from source.

</details>

## Save a Windows app

1. In **Installed apps**, select **Find installed apps**.
2. Choose the installed program. For a portable app, extract it first and use **Choose an .exe**.
3. Check the path and choose **Save app**.
4. Select **Launch** on the new app card.

> **Before launching** — Only save programs in trusted locations. Hatch opens the file at that path even if someone replaces it.

<details>
<summary>Shortcut storage and moving apps</summary>

Open **Installed apps** in the sidebar. Select **Find installed apps** to see programs listed in Windows App Paths. The list is local and can be incomplete. Select **Choose app folder** to search a folder, or **Choose an .exe** if you know the exact file. Choose the installed program itself. For an archive, extract the files first.

Review the file location and select **Save app**. Hatch remembers the path in apps.json in its local app data folder. **Launch** opens the program currently at that path through Windows. Only save apps in locations you trust. Hatch does not verify the publisher or detect when a file is replaced at the same path. Apps run independently of the project processes that Hatch manages.

Use **Refresh** after moving a program, then **Locate** to reconnect it. **Remove from Apps** forgets the shortcut and leaves the program and its files in place.

</details>

### Add several apps at once

1. Choose **Installed apps** and then **Find installed apps**.
2. Choose **Select multiple**. Select up to 100 apps. Your selection stays in place while you search.
3. Choose **Review selected** and check the file locations. Choose **Add to library** to save shortcuts without launching anything.

### Organise your library

Choose **New collection** in Library. Give it a name and tick the apps and projects you want together. Choose **Save collection**, then use the collection menu to switch between groups. The pencil lets you rename a collection, change its contents or delete it. Deleting a collection keeps the items in Library.

### Find an app or action

Press **Ctrl+K** while Hatch is active or choose **Quick find**. Type an app, project, collection or action such as **Settings**. Use the arrow keys and press **Enter** to choose a result. Apps open directly. Projects open their details or show the active run. Press **Esc** to cancel.

## Check for app updates

1. In **Installed apps**, select **Link GitHub repo** on a saved app.
2. Confirm the repository belongs to the publisher. Enter the version from the program’s About screen and choose **Save tracking**.
3. Select **Check GitHub now** to compare your version with the latest stable release.
4. Review the release notes and back up local data before installing. Confirm the new version under **Edit tracking**.

<details>
<summary>Daily checks and custom versions</summary>

In **Installed apps**, select **Link GitHub repo** on a saved program. Verify the public repository belongs to the publisher. Enter the installed version from the program's About screen and select **Save tracking**. If you came from **Set up update checks** after a download, Hatch suggests that repository. Confirm the correct program and version yourself.

Select **Check GitHub now** to compare the recorded version with the latest stable GitHub release. Numeric versions such as 1.9 and v1.10.0 can be compared automatically. Review custom version names manually. The optional daily setting checks when Installed apps opens, at most once per 24 hours automatically. You can always retry manually. Checks send the public repository name to GitHub. Hatch stores the link, version and last check details locally.

Review the release notes before downloading. Use the download button to keep the file separate from the installed program. Back up any local data and follow the publisher's instructions. An installer you launch can change files. After installation, confirm the version in the program and enter it under **Edit tracking**. If the program moved, use **Locate** to reconnect it. **Unlink repository** stops tracking and leaves the app in your library.

</details>

## Update a project from GitHub

Choose **Updates → Check all** to check GitHub projects and linked apps together. **Stop checks** stops after the current request. Reviewing changes leaves your project files alone. Local edits block applying an update.

1. Stop apps that use the folder. Updating affects the entire repository.
2. In **Library**, open the project menu and choose **Check for updates**. Confirm the owner, then expand **Project details** to check the branch and folder.
3. Select **Check GitHub now** and review incoming changes.
4. Choose **Update project**. Hatch scans the updated files and shows any setup changes.

> **If Hatch stops** — Save your work or ask a maintainer for help. Never delete unfamiliar files to clear a warning.

<details>
<summary>Git configurations and update safeguards</summary>

**Check GitHub now** fetches the latest branch history. It refreshes Git's record of the remote branch and leaves project files alone. Review the incoming commit count, up to ten recent commit summaries and a summary of up to fifteen changed files. For a full review, inspect the changes in your Git client.

**Update project** moves the branch to the reviewed commit only when Git can fast-forward. Hatch checks again for local changes and stops if the review is stale. It won't discard your edits, combine diverged histories, or push commits. If you see a warning, save local work in Git or ask a maintainer for help. Do not delete unfamiliar files to clear a warning.

If the automatic check fails, select **Retry scan**. One-click starts for saved projects in this repository need fresh approval. Updating does not install dependencies or launch code.

This workflow supports standard HTTPS GitHub clones with a branch tracking the same branch name on origin. Use your Git client for SSH repositories, linked worktrees, custom Git configurations or conflicts.

</details>

## Uninstall a Windows app

### Remove a shortcut

Choose **Remove** in Installed apps or **Remove from library** in the Library card menu. Select **Undo** to restore the last shortcut and its update tracking. The executable, downloads and project folders stay on disk.

### Uninstall through Windows

To uninstall the program from Windows, choose **Manage > Uninstall** on its Apps card. Hatch checks Windows registration details locally. A program may use the saved executable as its icon, and several applications may share a folder. Treat matches as suggestions. Confirm the publisher, program name and version yourself. If the program is portable or missing from the list, check the publisher's instructions before removing any files.

Save your work, close the program and back up important data. Select **Open Installed apps**. Windows opens its settings page. Find the correct entry and choose **Uninstall** there. Read the publisher's prompts and choose to keep data and settings if offered. Hatch cannot predict or control which files the uninstaller removes.

### Check the result

Return to Hatch and choose **Check again**. This checks whether the executable still exists at its saved path. An unavailable file can also mean the program moved. Choose **Review shortcut removal** if you're ready to forget it, or close the review and use **Locate** to reconnect a moved program.

## Keep projects running in the tray

### Hide and restore Hatch

Choose **Hide in tray** to hide Hatch without stopping your projects. Click the Hatch icon near the Windows clock to restore the window. Right-click the icon to see the running project count and project menus. **Show project** opens its Running view. **Restart** opens a confirmation in Hatch. **Stop** ends that project and its child processes.

### Change what closing the window does

By default, closing the main window quits Hatch. To keep it running instead, open **Settings** and enable **Keep Hatch running when I close the window**. Quit from the tray to end Hatch and its managed projects. Programs launched separately from **Installed apps** stay open.

<details>
<summary>Other settings</summary>

For setup versions and tools, expand **Technical details** on the project overview. **Settings** also includes the sample project, feedback, Hatch updates and **Open by folder path**.

</details>
