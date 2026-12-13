// Require agreement between the browser URL and GitHub's public repository metadata.
function hatchRepository(address, name, visibility) {
  if (visibility !== "true" || typeof name !== "string") return null;
  const match = /^([a-z0-9][a-z0-9-]{0,38})\/([a-z0-9_.-]{1,100})$/i.exec(name);
  if (
    !match ||
    match[0] !== name ||
    match[1].endsWith("-") ||
    match[2].endsWith(".") ||
    /\.git$/i.test(match[2]) ||
    /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(match[2])
  )
    return null;
  let page;
  try {
    page = new URL(address);
  } catch {
    return null;
  }
  if (
    page.origin !== "https://github.com" ||
    page.username ||
    page.password ||
    page.pathname.split("/").slice(1, 3).join("/").toLowerCase() !==
      name.toLowerCase()
  )
    return null;
  return {
    name,
    url: "https://github.com/" + name,
    link: "hatchdesk://open/" + name,
  };
}

// Match each source to the current address before considering its visibility.
// GitHub can replace the body before updating the head during navigation.
function hatchPage(address, metadataName, visibility, headerPath, badge) {
  const head = hatchRepository(address, metadataName, "true");
  const header = hatchRepository(
    address,
    headerPath?.match(/^\/([^/]+\/[^/]+)\/?$/)?.[1],
    "true",
  );
  const label = badge?.trim().toLowerCase();
  if (
    (head && visibility === "false") ||
    (header && ["private", "internal"].includes(label))
  )
    return { reason: "private" };
  if (header && label === "public") return { repo: header };
  if (head && visibility === "true") return { repo: head };
  return { reason: head || header ? "unknown" : "unmatched" };
}
