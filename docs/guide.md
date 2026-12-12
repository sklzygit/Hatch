# Hatch quick start

[Download for Windows x64](https://github.com/sklzygit/Hatch/releases/latest) · [Watch the demo](https://sklzygit.github.io/Hatch/#demo) · [Build from source](../README.md#run-the-desktop-app)

## Choose a download

- **Hatch-Setup-x64.exe** installs the Windows app for the current user. Setup may download WebView2. The executable is unsigned.
- **hatchdesk.exe** is the standalone command-line scanner. Run it from PowerShell or place it on PATH.

Compare the SHA-256 value with the corresponding line of SHA256SUMS.txt in the same release. A matching checksum verifies the bytes against that release. It does not authenticate the publisher.

```powershell
Get-FileHash .\Hatch-Setup-x64.exe -Algorithm SHA256
```

## Try it without changing a project

Open **Sample project**, select **View setup plan** and choose **Preview install**. The demo simulates installing dependencies, leaving the missing environment key for you to resolve.

## Work with a repository

Choose **Open project** or **Clone GitHub repo**. For cloning, install Git for Windows and use a public HTTPS repository root. Choose an existing parent directory. Hatch creates a new child folder and refuses an existing destination.

Select **Setup plan** to see missing tools and version mismatches. Read each command before approving it. The runtime installer uses WinGet and can change PATH. Restart Hatch afterwards. The npm installer disables lifecycle scripts and can update lockfiles. Other package managers require manual setup.

Fill missing keys in your own .env file. Never commit secret values. Select **Rescan**. When all checks pass, npm projects with a dev or start script offer **Review launch**. Check the script and dependencies before running it. Stop the separate terminal process with Ctrl+C.

## Command line

```powershell
.\hatchdesk.exe setup C:\Projects\example
.\hatchdesk.exe setup C:\Projects\example --json
```

Exit code 0 means all detected checks passed. Code 1 indicates setup steps. Code 2 indicates a scan error. Reports contain local paths and may include script text.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| No supported project | Open the subfolder containing package.json, Cargo.toml, go.mod, pyproject.toml or requirements.txt. |
| Tool missing after installation | Restart Hatch so it reads the updated PATH. |
| Clone stopped | Look for a partial folder. Inspect it before deciding whether to keep it. |
| Packages appear ready but the build fails | The check only confirms that node_modules exists. Review dependency versions, skipped scripts and native SDKs. |
| No launch button | Check the npm dev or start script and finish outstanding setup steps. Other language projects launch manually. |

For help, [open an issue](https://github.com/sklzygit/Hatch/issues/new/choose) with a minimal example. Redact user names, paths and credentials.
