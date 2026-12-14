// Run npm run docs after editing the guides or shared site navigation.
import { readFileSync, writeFileSync } from "node:fs";
import { marked } from "marked";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  Download,
  Rocket,
  Compass,
  Link,
  Folder,
  Terminal,
  Monitor,
  Wrench,
  SquareTerminal,
  Settings,
  LifeBuoy,
  Package,
  Layers,
  RefreshCw,
  GitBranch,
  Trash,
  Minimize,
  Power,
  Puzzle,
  Shield,
  Search,
} from "lucide-react";
const read = (file) =>
  readFileSync("docs/" + file, "utf8").replaceAll("\r\n", "\n");
const home = read("index.html");
const shared = (tag) =>
  home.slice(
    home.indexOf("<" + tag + ">"),
    home.indexOf("</" + tag + ">") + tag.length + 3,
  );
const svg = (icon) =>
  renderToStaticMarkup(
    createElement(icon, { size: 18, "aria-hidden": true, strokeWidth: 1.7 }),
  );
const groups = [
  [
    "Getting started",
    {
      "Choose a download": Download,
      "Try it without changing a project": Rocket,
      "Work with a repository": Folder,
    },
  ],
  [
    "Using Hatch",
    {
      "Discover apps": Compass,
      "Get a Windows download": Package,
      "Desktop apps and websites": Monitor,
      "Open with Hatch": Link,
      "Save a Windows app": Layers,
      "Check for app updates": RefreshCw,
      "Update a project from GitHub": GitBranch,
      "Uninstall a Windows app": Trash,
      "Keep projects running in the tray": Minimize,
      Troubleshooting: LifeBuoy,
    },
  ],
  [
    "Chrome and Edge",
    {
      "Set up the desktop app": Power,
      "Load the extension": Puzzle,
      "Privacy and removal": Shield,
    },
  ],
  [
    "Advanced",
    {
      "Command line": Terminal,
      "Interactive terminal": SquareTerminal,
      "Project tools": Wrench,
      "Optional project preferences": Settings,
    },
  ],
];
const aliases = {
  "Choose a download": "Install Hatch",
  "Try it without changing a project": "First project",
  "Work with a repository": "Import from GitHub",
  "Save a Windows app": "App library",
  "Load the extension": "Browser extension",
};
const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const topics = new Map();
for (const file of ["guide.md", "extension.md"]) {
  for (const topic of read(file)
    .replace(
      "../extension)",
      "https://github.com/sklzygit/Hatch/tree/main/extension)",
    )
    .split(/^## /m)
    .slice(1)) {
    const [title, ...lines] = topic.split("\n");
    topics.set(title, { file, html: marked.parse(lines.join("\n")) });
  }
}
const parcel = `<svg class="parcel" aria-hidden="true" viewBox="0 0 220 186">
<g stroke="#151515" stroke-width="4" stroke-linejoin="round">
<path fill="#bd895c" d="M36 85L94 62L184 75L132 100Z"/>
<image href="symbol.svg" x="49" y="1" width="140" height="140"/>
<path fill="#f8d9aa" d="M36 85L132 98V181L36 166Z"/>
<path fill="#daaa74" d="M132 98L184 75V156L132 181Z"/>
<path fill="#ffebcd" d="M36 85L132 98L107 130L11 117Z"/>
<path fill="#ffebcd" d="M132 98L184 75L209 107L157 130Z"/>
<path d="M52 141l38 6m-38 5 20 3" stroke-linecap="round"/>
</g></svg>`;
const order = groups.flatMap(([, items]) => Object.keys(items));
const link = (title, dir) =>
  title
    ? '<a href="#' +
      slug(title) +
      '">' +
      dir +
      (aliases[title] || title) +
      "</a>"
    : "";
let nav = "",
  body = "";
for (const [group, items] of groups) {
  nav += "<strong>" + group + "</strong>";
  for (const [title, icon] of Object.entries(items)) {
    const { file, html } = topics.get(title);
    topics.delete(title);
    const id = slug(title),
      label = aliases[title] || title;
    nav += '<a href="#' + id + '">' + svg(icon) + label + "</a>\n";
    const content = html
      .replaceAll("https://openhatch.app/docs.html#", "#")
      .replace(
        /<h3>(.*?)<\/h3>/g,
        (_, s) => '<h3 id="' + id + "--" + slug(s) + '">' + s + "</h3>",
      )
      .replace(
        '<a href="https://github.com/sklzygit/Hatch/releases/latest/download/Hatch-Setup',
        '<a class="button" href="https://github.com/sklzygit/Hatch/releases/latest/download/Hatch-Setup',
      );
    body +=
      '<section id="' +
      id +
      '" data-file="' +
      file +
      '"><div class="intro">' +
      (id === "choose-a-download" ? parcel : "") +
      "<small>" +
      group +
      " &nbsp; / &nbsp; " +
      label +
      "</small><h1>" +
      label +
      "</h1>" +
      (id === "choose-a-download"
        ? content.replace("</p>", "</p></div>")
        : "</div>" + content) +
      '<div class="pager">' +
      link(order[order.indexOf(title) - 1], "← ") +
      link(order[order.indexOf(title) + 1], "Next → ") +
      "</div></section>\n";
  }
}
if (topics.size) throw Error("Missing navigation for " + [...topics.keys()]);
// The homepage is the single source for all three page headers.
writeFileSync(
  "docs/open.html",
  read("open.html").replace(
    /<header>[\s\S]*?<\/header>/,
    shared("header").replace('aria-current="page" ', ""),
  ),
);
writeFileSync(
  "docs/docs.html",
  `<!doctype html>
<!-- Generated by npm run docs -->
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Hatch Docs — Setup, downloads and troubleshooting</title>
<link rel="canonical" href="https://openhatch.app/docs.html"><link rel="icon" href="symbol.svg"><link rel="stylesheet" href="site-nav.css"><link rel="stylesheet" href="guide.css">
<script defer src="walkthrough.js"></script></head><body class="docs">
${shared("header").replace('aria-current="page" ', "").replace('href="docs.html"', 'aria-current="page" href="docs.html"')}
<main class="manual"><aside><label>${svg(Search)}<input type="search" aria-label="Search docs" id="search" placeholder="Search docs" aria-controls="topics"><kbd>/</kbd></label>
<button hidden id="browse" aria-controls="topics" aria-expanded="false">Browse topics ↓</button><div id="topics">${nav}</div><div role="status"></div></aside>
<article>${body}</article><aside id="outline"></aside></main>${shared("footer")}</body></html>\n`,
);

import { buildAppPages } from "./build-app-pages.mjs";
buildAppPages(
  shared("header").replace('aria-current="page" ', ""),
  shared("footer"),
);
const privacy = read("extension.md").split("## Privacy and removal\n")[1];
writeFileSync(
  "docs/privacy.html",
  `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Open with Hatch — Extension privacy policy</title>
<link rel="canonical" href="https://openhatch.app/privacy.html"><link rel="icon" href="symbol.svg"><link rel="stylesheet" href="site-nav.css">
</head><body class="handoff">${shared("header").replace('aria-current="page" ', "")}
<main>${marked.parse(privacy.replace("### Open with Hatch", "# Open with Hatch"))}</main>
${shared("footer")}</body></html>\n`,
);

import { buildGrowth } from "./build-growth.mjs";
await buildGrowth(shared("header").replace('aria-current="page" ', ""),shared("footer"));
