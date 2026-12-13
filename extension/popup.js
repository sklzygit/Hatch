async function init() {
  const byId = (id) => document.getElementById(id);
  byId("actions").hidden = true;
  let repo,
    reason = "disconnected";
  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    const response = await chrome.tabs.sendMessage(tab.id, "repository", {
      frameId: 0,
    });
    const name = typeof response === "string" ? response : response?.name;
    if (typeof name === "string")
      repo = hatchRepository("https://github.com/" + name, name, "true");
    reason = response?.reason || "stale";
  } catch {
    /* No listener on this tab. */
  }
  if (!repo) {
    const messages = {
      disconnected: [
        "Hatch cannot reach this tab",
        "On github.com, allow the extension access to this site and refresh the page. If you just reloaded the extension, refresh the repository tab too.",
      ],
      private: [
        "This repository is not public",
        "Hatch only imports public repositories. Open a local copy in the desktop app instead.",
      ],
      unknown: [
        "Visibility unavailable",
        "GitHub identified the repository but Hatch could not verify public access. Try its main Code page.",
      ],
      unmatched: [
        "Repository details unavailable",
        "The page details do not match a repository address. Open its main Code page and refresh.",
      ],
      stale: [
        "Refresh this tab",
        "Chrome is still using an older copy of the extension on this page.",
      ],
    };
    [byId("repo").textContent, byId("help").textContent] =
      messages[reason] || messages.unmatched;
    return;
  }
  byId("repo").textContent = repo.name;
  byId("help").textContent =
    "Hatch will ask before downloading files. Links open the repository root.";
  byId("launch").href = repo.link;
  byId("actions").hidden = false;
  byId("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText(repo.url);
      byId("help").textContent = "Repository URL copied.";
    } catch {
      const field = byId("url");
      field.hidden = false;
      field.value = repo.url;
      field.select();
      byId("help").textContent = "Press Ctrl+C to copy the selected URL.";
    }
  };
}
init();
