import { normalise, taskTerm } from "./discoveryFilters.js";
import { repoSlug } from "./diagnostics.js";

export const catalogue = [
  [
    "LocalSend",
    "localsend/localsend",
    "Everyday",
    "Send files between nearby phones and computers.",
    "transfer share wifi",
  ],
  [
    "ShareX",
    "ShareX/ShareX",
    "Capture",
    "Take screenshots and record part of your screen.",
    "snip gif screen recorder",
  ],
  [
    "OBS Studio",
    "obsproject/obs-studio",
    "Capture",
    "Record videos or stream live with scenes and overlays.",
    "screen broadcast webcam screen recorder",
  ],
  [
    "Audacity",
    "Audacity/Audacity",
    "Create",
    "Record and edit audio, music and podcasts.",
    "sound microphone recording audio recorder",
  ],
  [
    "Notepad++",
    "notepad-plus-plus/notepad-plus-plus",
    "Create",
    "Edit text and code in a lightweight tabbed editor.",
    "notes writing",
  ],
  [
    "PowerToys",
    "microsoft/PowerToys",
    "Everyday",
    "Arrange windows, pick colours and rename files in bulk.",
    "utilities productivity microsoft",
  ],
  [
    "Flameshot",
    "flameshot-org/flameshot",
    "Capture",
    "Mark up screenshots with arrows, text and highlights.",
    "snip annotate screenshot",
  ],
  [
    "Windows Terminal",
    "microsoft/terminal",
    "Everyday",
    "Open command prompts and PowerShell in tabs.",
    "console shell",
  ],
  [
    "Flow Launcher",
    "Flow-Launcher/Flow.Launcher",
    "Everyday",
    "Find apps and files with a keyboard shortcut.",
    "search productivity",
  ],
  [
    "ScreenToGif",
    "NickeManarin/ScreenToGif",
    "Capture",
    "Turn short screen recordings into animated GIFs.",
    "recorder tutorial",
  ],
  [
    "File Converter",
    "Tichau/FileConverter",
    "Create",
    "Convert pictures, documents and videos from File Explorer.",
    "formats resize pdf",
  ],
  [
    "KeePassXC",
    "keepassxreboot/keepassxc",
    "Everyday",
    "Keep passwords in a local encrypted database.",
    "logins vault password manager",
  ],
].map(([name, slug, category, description, keywords]) => ({
  name,
  slug,
  category,
  description,
  keywords,
}));

export const collections = {
  "Record a tutorial": ["OBS Studio", "Audacity", "ScreenToGif"],
  "Share a screenshot": ["ShareX", "Flameshot", "LocalSend"],
  "Speed up daily tasks": ["PowerToys", "Flow Launcher", "File Converter"],
};

export function matchesApp(app, query) {
  const text = normalise(
    [app.name, app.description, app.slug, app.category, app.keywords].join(" "),
  );
  const name = normalise(app.name).replaceAll(" ", "");
  return [query, taskTerm(query)].some((term) => {
    const words = normalise(term);
    return (
      !term.trim() ||
      (!!words &&
        (name.includes(words.replaceAll(" ", "")) ||
          words.split(" ").every((w) => text.includes(w))))
    );
  });
}
export function shareLink(slug, publicResult) {
  if (
    (!catalogue.some((a) => a.slug === slug) &&
      !(
        publicResult?.slug === slug && Number.isSafeInteger(publicResult.stars)
      )) ||
    repoSlug("https://github.com/" + slug) !== slug
  )
    return null;
  return "https://openhatch.app/open.html#" + slug;
}
export function savedLinks(apps, sourceFor) {
  const saved = new Map();
  for (const app of apps) {
    const slug = sourceFor(app.path)?.slug.toLowerCase();
    if (slug && (!saved.has(slug) || app.ready)) saved.set(slug, app);
  }
  return saved;
}
