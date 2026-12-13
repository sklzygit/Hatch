# Open with Hatch for Chrome and Edge

This extension is distributed unpacked. The desktop app and the extension are installed separately.

## Set up the desktop app

1. Start Hatch for Windows.
2. Choose **Import from GitHub** and expand **Open with Hatch links**.
3. Choose **Enable links**. Windows will associate Hatch links with this copy for your account. Disable them before moving or deleting that copy.

## Load the extension

Download [Hatch-Chromium.zip](https://github.com/sklzygit/Hatch/releases/latest/download/Hatch-Chromium.zip) and extract it, or use the extension folder from this repository.

1. In Chrome, open `chrome://extensions`. In Edge, open `edge://extensions`.
2. Turn on **Developer mode**, select **Load unpacked**, and choose the [extension folder](../extension) containing `manifest.json`.
3. Reload any already-open GitHub tabs. Pin **Open with Hatch** to your toolbar if you want the shortcut.
4. Visit a [public repository](https://github.com/sklzygit/Hatch) and choose **Open with Hatch** in the Code button position. If the browser prompts you, verify the destination before continuing.
5. Check the repository owner and name in Hatch. Choose the parent folder and **Save and scan** only when ready.

The arrow beside Hatch opens GitHub's original Code menu with clone and ZIP downloads. Narrow windows show a compact **Hatch** label. If the repository toolbar is missing, try the extension popup. It always uses the repository root. If nothing opens, choose **Copy URL** and paste it into Hatch's clone dialog. If the popup can't identify a public repository, refresh the tab and try again.

## Privacy and removal

The extension has access to pages on github.com. Its content script compares the current address with GitHub's repository name and public visibility metadata and looks for the Code button. It does not request GitHub credentials, send analytics, read file contents or save browsing history. Only the owner and repository name are included in the Hatch link. A private repository, missing metadata or a mismatch disables handoff.

After local changes, reload the extension in your browser's extensions page and refresh GitHub. Check that extension site access allows github.com. To remove it, choose **Remove** there. The Windows link setting is independent and can be disabled in Hatch.
