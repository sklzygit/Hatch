# Changelog

## 0.8.1

- Hatch looks for newly installed Windows apps when you return from setup, including programs in nested folders such as Flameshot's `bin` directory.
- Choose an app folder to find the program without browsing for an executable. Review the matches before adding one to your Library.
- Matching apps saved from Discover keep their GitHub repository for update checks. Existing library entries can suggest a repository when linking updates.

## 0.8.0

- Copy your GitHub sign-in code and stay signed in with automatic session renewal.
- Browse featured apps, search public GitHub projects and filter Windows downloads in Discover.
- Explore trending projects and recent releases. View featured screenshots and release notes, save a personal wishlist and get local suggestions.
- See linked installed apps, share project links and return to the Library from Discover.
- Queue downloads, review each file and revisit recent projects after restarting Hatch.
- Align sidebar page headings and content across window sizes.

## 0.7.0

- Install Hatch with an animated Windows setup and choose whether to add a desktop shortcut.
- Installed copies check for future updates and verify the update signature before offering a restart. Install this version manually once if you use 0.6.0 or earlier.
- Review installer publishers, retry cancelled setups and find newly installed apps.
- Keep portable apps and projects in Documents/Hatch. Review storage, copy older shortcuts and clean up individual downloads.
- Add multiple installed apps at once, organise your library into collections and press Ctrl+K to find apps, projects and actions.

## 0.6.0

- Start from a GitHub link, a folder or a program already on your PC. Keep apps and projects together in Library, switch between grid and list, and undo shortcut removal.
- Review Windows downloads, check the publisher when available and follow installer or portable ZIP setup. Saving an app and launching it are separate decisions.
- Continue downloads in the background while Hatch is running. Retry interrupted transfers or check a changed release again.
- Sign in to GitHub optionally to browse repositories and stars, import private projects and check private repositories listed during this session.
- Stay signed in across restarts with Windows Credential Manager. Sign out to remove the saved account.
- Follow guided setup, pause Git installation and resume later. See what will open before approving a command.
- Manage active projects in Running, review individual changes in Updates and reconnect missing shortcuts in Help.

## 0.5.0

- Follow **First run** after importing source code. Pause with **Finish later** and resume from the library.
- Use **Hatch Doctor** to check project setup, review npm repairs and reconnect moved Windows programs.
- Review Python packages from requirements.txt, create a project environment and launch supported Django and Streamlit apps.
- Add missing settings through a masked form. Values are written in plain text to the project's .env file. Only share secrets with projects you trust.
- Check projects and linked apps together in **Updates**. Preview incoming Git changes even with local edits. Applying an update still requires a clean fast-forward and approval.
- See app icons, project details and recovery suggestions after failed launches. Open with Hatch links register automatically on Windows.

## 0.4.0

- Preview GitHub releases, compare Windows downloads and see an initial setup estimate before cloning. Source-only projects can link directly to README setup instructions.
- Save a release file with progress and cancellation. Hatch checks the file size and compares SHA-256 when GitHub provides a digest.
- Find and launch installed or portable apps, reconnect moved files, track GitHub releases and review possible matches in Windows Installed apps.
- Review incoming Git commits and file changes. Project updates require approval and a clean fast-forward.
- Open projects from Chromium browsers and VS Code using optional Windows links.
- Follow guided setup for nested projects, Tauri and Electron apps. Review package installs and launch commands, or open an interactive terminal.
- Manage running projects, launch groups and local browser links. Hide Hatch in the tray and review restarts from there.
- Added a portable Windows ZIP, simplified navigation and improved keyboard and narrow-screen layouts.

## 0.3.2

- Spaced three matching chirp marks at 30-degree intervals around the beak and aligned the hatchling across the Windows icons, dashboard, website and brand kit.
- Added an export check to catch inconsistent logo variants.
- Added a feedback shortcut and guided GitHub forms for bug reports and feature requests. Hatch sends no project data with the link.

## 0.3.0

First public Windows x64 release.

- Clone public GitHub repositories or open an existing local project.
- Check Node.js, Python, Rust and Go requirements. Compare environment key names and find missing project packages.
- Review supported WinGet and npm installation commands before running them.
- Preview an npm dev or start script and open it in a separate terminal.
- Pin and search local projects, or use the standalone hatchdesk CLI for JSON reports.

The installer and CLI are unsigned. Private repositories, SSH imports and automatic launch for non-npm projects are outside this release.
