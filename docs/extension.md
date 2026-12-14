# Open with Hatch for Chrome and Edge

The desktop app and the extension are installed separately.

## Set up the desktop app

1. Open Hatch once on Windows to register project links.
2. If you use v0.4.0, choose **Import from GitHub → Open with Hatch links → Enable links**.

## Load the extension

### Chrome

1. Open [Open with Hatch in the Chrome Web Store](https://chromewebstore.google.com/detail/open-with-hatch/ghikloknjefibamhccbdmccoodfemcbo) and select **Add to Chrome**.
2. Confirm **Add extension**, then reload any open GitHub tabs.
3. Visit a public repository and select **Open with Hatch**. Review the project in Hatch before choosing a download.

### Edge or local development

Download [Hatch-Chromium.zip](https://github.com/sklzygit/Hatch/releases/latest/download/Hatch-Chromium.zip) and extract it, or use the extension folder from this repository.

1. In Chrome, open `chrome://extensions`. In Edge, open `edge://extensions`.
2. Turn on **Developer mode**, select **Load unpacked**, and choose the [extension folder](../extension) containing `manifest.json`.
3. Reload any already-open GitHub tabs. Pin **Open with Hatch** to your toolbar if you want the shortcut.
4. Visit a [public repository](https://github.com/sklzygit/Hatch) and choose **Open with Hatch** in the Code button position. If the browser prompts you, verify the destination before continuing.
5. Check the repository owner and name in Hatch. Choose the parent folder and **Save and scan** only when ready.

The arrow beside Hatch opens GitHub's original Code menu with clone and ZIP downloads. Narrow windows show a compact **Hatch** label. If the repository toolbar is missing, try the extension popup. It always uses the repository root. If nothing opens, choose **Copy URL** and paste it into Hatch's clone dialog. If the popup can't identify a public repository, refresh the tab and try again.

## Privacy and removal

### Open with Hatch privacy policy

Updated 13 December 2026. This policy covers the Open with Hatch browser extension.

**What the extension reads.** On github.com, the extension checks the page address, repository owner, repository name, visibility labels and page controls. It uses these locally to recognise public repositories and add a shortcut beside GitHub’s Code menu. The toolbar popup asks the current tab for the public repository name or a reason the shortcut is unavailable.

**What leaves the tab.** When you choose Open in Hatch, Chrome passes the public owner and repository name through a Windows link to the Hatch desktop app. File paths, query strings and page fragments are excluded. When you choose Copy URL, the extension writes the public repository address to your clipboard or displays it for manual copying.

**Storage and sharing.** The extension keeps no browsing history or persistent repository records. It sends no analytics, does not sell data and does not send page data to a developer server or advertising service. It does not request passwords, tokens or repository file contents.

**Desktop app.** The desktop app is separate. If you ask it to check a repository, it contacts GitHub. Projects you choose to save are stored on your computer. Removing the extension leaves those files and Windows link settings in place.

### Manage access

Use Chrome’s extension settings to restrict site access, disable the extension or remove it. You can also clear your clipboard using your operating system’s controls.

For questions, [contact the project](https://github.com/sklzygit/Hatch/issues/new/choose). Issues are public. Omit personal details, credentials and private links.
