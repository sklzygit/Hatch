import { readFileSync, writeFileSync } from "node:fs";
import { build } from "vite";
import { catalogue } from "./discover.js";

export async function buildGrowth(header, footer) {
  const base = "https://openhatch.app/";
  const built = await build({
    logLevel: "error",
    build: {
      write: false,
      lib: {
        entry: "maintainer-ui.js",
        formats: ["es"],
        fileName: "developer",
      },
    },
  });
  const output = [built].flat()[0].output;
  if (output.length !== 1 || !output[0].code)
    throw Error("Expected a single developer page script");
  writeFileSync("docs/developer.js", output[0].code);
  function page(file, title, description, css, body) {
    writeFileSync(
      "docs/" + file,
      `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<title>${title} | Hatch</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${base + file}">
<meta property="og:title" content="${title}"><meta property="og:description" content="${description}">
<meta property="og:image" content="${base}banner.png">
<link rel="icon" href="symbol.svg"><link rel="stylesheet" href="site-nav.css"><link rel="stylesheet" href="${css}.css">
</head><body>${header}${body}${footer}</body></html>\n`,
    );
  }
  page(
    "developers.html",
    "Check a GitHub release and create a README badge",
    "Preview Windows downloads for your public GitHub project, check x64 or ARM64 filenames and generate an Open with Hatch badge.",
    "developers",
    readFileSync("maintainers.html", "utf8"),
  );
  page(
    "download-from-github.html",
    "How to download an app from GitHub on Windows",
    "Find the right Windows installer, understand source code ZIPs and choose between x64, ARM64 and portable downloads.",
    "apps",
    `
<main class="appDirectory"><small>Windows guide</small>
<h1>Where’s the download button on GitHub<span>?</span></h1>
<p>Looking for an app to run? Start with <strong>Releases</strong>. The green Code button usually gives you the files used to build the app.</p>
<h2>Find the Windows download</h2>
<ol><li>Check the project owner and read the installation section of the README. Some projects link to an official download site.</li>
<li>Open <strong>Releases</strong> on the repository page. On a narrow screen, scroll below the file list. Choose the latest stable release and expand <strong>Assets</strong>.</li>
<li>In Windows, open Settings → System → About. Under System type, check whether your processor is x64 or ARM64. Pick a download labelled for Windows and your processor.</li>
<li>For guided setup, look for an installer such as <strong>Setup.exe</strong> or an MSI. For a portable ZIP, extract the whole folder before opening the program. Check the publisher and stop if you don’t recognise the source.</li></ol>
<h2>Only seeing Source code?</h2>
<p>GitHub creates ZIP and tar.gz archives automatically. When these are the only two downloads, the author hasn’t attached a separate installer to that release. Check the README for another distribution method. Don’t rename the ZIP to an EXE.</p>
<h2>Try an example</h2><p>Open <a href="https://github.com/localsend/localsend/releases">LocalSend releases</a> and compare the filenames. Or paste the repository link into Hatch to review a suggested download before saving anything.</p>
<div class="jump"><a class="primary" href="app-localsend.html">LocalSend guide →</a><a href="apps.html">Explore apps</a><a href="docs.html#choose-a-download">Get Hatch</a></div></main>`,
  );
  const pages = [
    "",
    "docs.html",
    "apps.html",
    "developers.html",
    "download-from-github.html",
    "open.html",
    "privacy.html",
    ...catalogue.map(
      (a) =>
        "app-" +
        a.name.toLowerCase().replaceAll("+", "plus").replaceAll(" ", "-") +
        ".html",
    ),
  ];
  for (const file of pages) {
    if (
      !readFileSync("docs/" + (file || "index.html"), "utf8").includes(
        'rel="canonical" href="' + base + file + '"',
      )
    )
      throw Error("Missing canonical URL for " + file);
  }
  writeFileSync(
    "docs/robots.txt",
    "User-agent: *\nAllow: /\nSitemap: " + base + "sitemap.xml\n",
  );
  writeFileSync(
    "docs/sitemap.xml",
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...pages.map((f) => "  <url><loc>" + base + f + "</loc></url>"),
      "</urlset>",
      "",
    ].join("\n"),
  );
}
