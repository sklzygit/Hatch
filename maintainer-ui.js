import { inspect, repository, report } from "./maintainers.js";
const el = (id) => document.getElementById(id);
let active, data;
function clear() {
  active?.abort();
  data = null;
  el("results").hidden = true;
  el("status").textContent = "";
  el("feedback").textContent = "";
}
function render() {
  if (!data) return;
  const { slug, description, release } = data,
    arch = el("arch").value;
  const { verdict, advice, plan, link, badge, choice } = report(
    slug,
    release,
    arch,
  );
  el("name").textContent = slug.split("/")[1];
  el("owner").textContent = slug;
  el("about").textContent =
    typeof description === "string"
      ? description.slice(0, 240)
      : "Add a short repository description on GitHub.";
  el("tag").textContent = plan.tag || "Latest stable release";
  el("verdict").textContent = verdict;
  el("advice").textContent = advice;
  el("choice").textContent = choice || "";
  el("choice").hidden = !choice;
  el("example").textContent =
    "Example filename: MyApp-Windows-" + arch + "-Setup.exe";
  el("link").value = link;
  el("badge").value = badge;
  el("try").href = link;
  el("results").hidden = false;
  el("status").textContent = "Checked " + slug + " for Windows " + arch + ".";
}
el("slug").oninput = clear;
el("arch").onchange = render;
el("checker").onsubmit = async (event) => {
  event.preventDefault();
  clear();
  const slug = repository(el("slug").value);
  if (!slug) {
    el("status").textContent =
      "Enter owner/repository or a public GitHub project URL.";
    return;
  }
  const ctrl = new AbortController();
  active = ctrl;
  const timeout = setTimeout(() => ctrl.abort(), 15000);
  el("status").textContent = "Checking GitHub…";
  try {
    const result = await inspect(slug, ctrl.signal);
    if (active !== ctrl || ctrl.signal.aborted) return;
    data = result;
    render();
  } catch (e) {
    if (active === ctrl)
      el("status").textContent =
        e instanceof TypeError || ctrl.signal.aborted
          ? "Couldn’t reach GitHub. Check your connection and the current repository URL."
          : e.message;
  } finally {
    clearTimeout(timeout);
  }
};
el("sample").onclick = () => {
  el("slug").value = "sklzygit/Hatch";
  el("checker").requestSubmit();
};
for (const button of document.querySelectorAll("[data-copy]")) {
  button.onclick = async () => {
    const field = el(button.dataset.copy);
    try {
      await navigator.clipboard.writeText(field.value);
      el("feedback").textContent =
        button.dataset.copy === "link" ? "Link copied." : "Markdown copied.";
    } catch {
      field.focus();
      field.select();
      el("feedback").textContent =
        "Use your device’s Copy command to copy the selection.";
    }
  };
}
