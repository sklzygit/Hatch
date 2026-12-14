function g(i) {
  const n = i.trim().match(
    /^https:\/\/github\.com\/([a-z0-9][a-z0-9-]{0,38})\/([a-z0-9_.-]{1,100})\/?$/i
  );
  if (!n) return null;
  const e = n[2].replace(/\.git$/i, "");
  return e && !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(e) && !e.endsWith(".") && !e.endsWith(".git") && !n[1].endsWith("-") ? n[1] + "/" + e : null;
}
function v(i, n, e) {
  const o = /(?:^|[-_.])(?:cli|commandline)(?:[-_.]|$)/i.test(i), t = /portable/i.test(i), r = e.toUpperCase();
  return o ? {
    label: "Command-line tool (" + r + ")",
    hint: "Designed for a terminal. It may have no app window."
  } : t && e === "zip" ? {
    label: "Portable ZIP",
    hint: "Extract the whole folder before opening the program."
  } : /\.(7z|zip|rar)\.exe$/i.test(i) ? {
    label: "Self-extracting archive",
    hint: "This file unpacks other files. Follow the project instructions to find the app inside."
  } : t && e === "exe" ? {
    label: "Portable EXE",
    hint: "This may unpack files into a folder instead of installing the app."
  } : e === "exe" && /user[-_.]?setup/i.test(i) ? {
    label: "Installer for your account",
    hint: "This appears to install for your Windows account only."
  } : e === "zip" ? {
    label: n,
    hint: "Extract the ZIP first. Check the instructions for which file to open."
  } : n === "Windows installer" ? {
    label: "Installer (" + r + ")",
    hint: "This opens a Windows setup wizard. Review its prompts before installing."
  } : e === "exe" ? {
    label: "Windows program (EXE)",
    hint: "This file may open the app or start an installer."
  } : {
    label: n,
    hint: "Windows may need App Installer to open this package."
  };
}
function _(i, n, e, o) {
  const t = e == null ? void 0 : e.name;
  if (typeof t != "string" || !/^[a-z0-9][a-z0-9_.-]{0,199}$/i.test(t) || e.state !== "uploaded" || !Number.isSafeInteger(e.size) || e.size <= 0)
    return;
  const r = "https://github.com/" + i + "/releases/download/" + n + "/" + t, a = e.browser_download_url, l = "https://github.com/" + i;
  if (typeof a != "string" || a.slice(0, l.length).toLowerCase() !== l.toLowerCase() || a.slice(l.length) !== r.slice(l.length))
    return;
  const c = t.split(".").pop().toLowerCase(), u = {
    msi: "Windows installer",
    msix: "Windows app package",
    msixbundle: "Windows app bundle",
    exe: "Windows executable",
    zip: "ZIP archive"
  };
  if (!t.includes(".") || !Object.hasOwn(u, c) || /linux|darwin|macos|android|freebsd|wasm|symbols|debug|pdb|preinstallkit|source|checksums?|dependencies|portableapps|uninstall|updater|webview2|(?:^|[._-])(sdk|src|test|tests|delta|policy|cli-tools)(?:[._-]|$)/i.test(
    t
  ))
    return;
  const p = /(?:arm[-_]?64|aarch64)/i.test(t), h = /x86[-_]64|x64|amd64|win64|64[-_]?bit/i.test(t);
  if (p && h || /(^|[._-])(i[3-6]86|386|x86(?![-_]64)|win32|ia32|armv7|32[-_]?bit)([._-]|$)/i.test(
    t
  ))
    return;
  const f = p ? "arm64" : h ? "x64" : null;
  if (f && o && f !== o || c === "zip" && !/win(?:dows|64)?[._-]|portable/i.test(t)) return;
  const b = c === "exe" && !/\.(7z|zip|rar)\.exe$/i.test(t) && /setup|installer/i.test(t), w = b ? "Windows installer" : u[c], k = (f && o ? 10 : 0) + (b || c === "msi" ? 5 : c.startsWith("msix") ? 4 : c === "exe" ? 3 : 1);
  return {
    name: t,
    kind: w,
    ...v(t, w, c),
    url: r,
    cpu: f,
    size: e.size,
    digest: e.digest ?? null,
    score: k
  };
}
function W(i) {
  const { state: n, files: e } = i, o = e[0];
  if (!o) return { initial: "" };
  if (n === "match") return { initial: o.name };
  if (e.length === 1)
    return {
      initial: o.name,
      warning: o.cpu ? i.arch ? "Check the project's instructions before using this file." : "Hatch couldn't identify your processor. Check that it supports " + o.cpu + " files." : "The publisher didn't specify a processor in the filename. Check the requirements before downloading."
    };
  let t = "Check the author's instructions before choosing a file.";
  return e.some((r) => /user[-_.]?setup/i.test(r.name)) ? t = "Choose the account installer if only you need the app." : e.some((r) => r.kind === "Windows installer") && e.some((r) => r.kind === "ZIP archive") ? t = "Choose an installer for guided setup or a ZIP to unpack the files." : e.some((r) => /(?:^|[-_.])cli[-_.]/i.test(r.name)) && (t = "Choose a command-line file only if you want to use a terminal."), { initial: "", warning: t };
}
function z(i, n, e) {
  var u;
  if (["x64", "arm64"].includes(e) || (e = null), n === void 0) return { state: "offline", files: [] };
  if (!n || n.draft || n.prerelease || !Array.isArray(n.assets))
    return { state: "none", files: [] };
  const o = n.tag_name;
  if (!i || g("https://github.com/" + i) !== i || typeof o != "string" || !/^[a-z0-9][a-z0-9_.-]{0,99}$/i.test(o))
    return { state: "manual", files: [] };
  if (!n.assets.length) return { state: "source", tag: o, files: [] };
  const t = n.assets.map((p) => _(i, o, p, e)).filter(Boolean).sort((p, h) => h.score - p.score || p.name.localeCompare(h.name)), r = t[0], a = t[1], l = (r == null ? void 0 : r.kind) === "Windows installer" && /\.exe$/i.test(r.name) && (a == null ? void 0 : a.name.toLowerCase()) === r.name.slice(0, -4).toLowerCase() + ".msi" && r.score !== ((u = t[2]) == null ? void 0 : u.score), c = r ? e && r.cpu === e && r.score >= 14 && (r.score !== (a == null ? void 0 : a.score) || l) ? "match" : "review" : "manual";
  return { tag: o, files: t, state: c, arch: e };
}
function y(i) {
  const n = i.trim();
  return g(n.includes("://") ? n : "https://github.com/" + n);
}
function E(i, n, e) {
  const o = z(i, n, e), t = {
    match: "Windows download identified",
    review: "Users need to choose a file",
    manual: "No clear Windows download",
    source: "Source code only",
    none: "No stable release found"
  }[o.state], r = {
    match: "Keep the platform and processor in each filename. Test the installer on a clean PC before publishing.",
    review: "Use distinct names for installers and portable archives. Include the target processor in each filename.",
    manual: "Check the release tag and filenames. Use a simple version tag and label Windows builds with their processor.",
    source: "Attach a Windows installer or portable ZIP as a release asset. GitHub’s automatic source archives don’t contain your built app.",
    none: "Publish a stable release with a Windows build, or document the source setup in your README."
  }[o.state], a = "https://openhatch.app/open.html#" + i;
  return {
    verdict: t,
    advice: r,
    link: a,
    plan: o,
    choice: W(o).initial,
    badge: "[![Open with Hatch](https://openhatch.app/open-with-hatch.svg)](" + a + ")"
  };
}
async function I(i, n, e = fetch) {
  async function o(r, a = !1) {
    const l = await e("https://api.github.com/repos/" + i + r, {
      signal: n,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error"
    });
    if (a && l.status === 404) return null;
    if (!l.ok)
      throw Error(
        l.status === 404 ? "No public repository found. Check the owner and name." : [403, 429].includes(l.status) ? "GitHub limited requests. Try again later." : "GitHub is unavailable. Try again later."
      );
    return l.json();
  }
  const t = await o("");
  if (t.private !== !1 || typeof t.full_name != "string" || t.full_name.toLowerCase() !== i.toLowerCase() || y(t.full_name) !== t.full_name)
    throw Error("Check the public repository address.");
  return {
    slug: t.full_name,
    description: t.description,
    release: await o("/releases/latest", !0)
  };
}
const s = (i) => document.getElementById(i);
let d, m;
function C() {
  d == null || d.abort(), m = null, s("results").hidden = !0, s("status").textContent = "", s("feedback").textContent = "";
}
function x() {
  if (!m) return;
  const { slug: i, description: n, release: e } = m, o = s("arch").value, { verdict: t, advice: r, plan: a, link: l, badge: c, choice: u } = E(
    i,
    e,
    o
  );
  s("name").textContent = i.split("/")[1], s("owner").textContent = i, s("about").textContent = typeof n == "string" ? n.slice(0, 240) : "Add a short repository description on GitHub.", s("tag").textContent = a.tag || "Latest stable release", s("verdict").textContent = t, s("advice").textContent = r, s("choice").textContent = u || "", s("choice").hidden = !u, s("example").textContent = "Example filename: MyApp-Windows-" + o + "-Setup.exe", s("link").value = l, s("badge").value = c, s("try").href = l, s("results").hidden = !1, s("status").textContent = "Checked " + i + " for Windows " + o + ".";
}
s("slug").oninput = C;
s("arch").onchange = x;
s("checker").onsubmit = async (i) => {
  i.preventDefault(), C();
  const n = y(s("slug").value);
  if (!n) {
    s("status").textContent = "Enter owner/repository or a public GitHub project URL.";
    return;
  }
  const e = new AbortController();
  d = e;
  const o = setTimeout(() => e.abort(), 15e3);
  s("status").textContent = "Checking GitHub…";
  try {
    const t = await I(n, e.signal);
    if (d !== e || e.signal.aborted) return;
    m = t, x();
  } catch (t) {
    d === e && (s("status").textContent = t instanceof TypeError || e.signal.aborted ? "Couldn’t reach GitHub. Check your connection and the current repository URL." : t.message);
  } finally {
    clearTimeout(o);
  }
};
s("sample").onclick = () => {
  s("slug").value = "sklzygit/Hatch", s("checker").requestSubmit();
};
for (const i of document.querySelectorAll("[data-copy]"))
  i.onclick = async () => {
    const n = s(i.dataset.copy);
    try {
      await navigator.clipboard.writeText(n.value), s("feedback").textContent = i.dataset.copy === "link" ? "Link copied." : "Markdown copied.";
    } catch {
      n.focus(), n.select(), s("feedback").textContent = "Use your device’s Copy command to copy the selection.";
    }
  };
