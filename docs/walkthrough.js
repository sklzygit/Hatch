const browse = document.querySelector("#browse");
browse.hidden = false;
function expand(open) {
  browse.setAttribute("aria-expanded", open);
  browse.textContent = open ? "Hide topics ↑" : "Browse topics ↓";
}
browse.addEventListener("click", () =>
  expand(browse.getAttribute("aria-expanded") !== "true"),
);
const search = document.querySelector("#search");
search.addEventListener("focus", () => expand(true));
const topics = [...document.querySelectorAll("#topics a")];
function filter() {
  expand(true);
  const query = search.value.trim().toLowerCase();
  let count = 0;
  for (const link of topics) {
    const section = document.getElementById(link.hash.slice(1));
    link.hidden = !(
      link.textContent +
      Array.from(section.children)
        .filter((el) => !el.matches(".pager"))
        .map((el) => el.textContent)
        .join(" ")
    )
      .toLowerCase()
      .includes(query);
    if (!link.hidden) count++;
  }
  document.querySelector("[role=status]").textContent = query
    ? count
      ? count + " matching " + (count === 1 ? "topic" : "topics")
      : "No topics found. Try another word."
    : "";
  for (const heading of document.querySelectorAll("#topics strong")) {
    let next = heading.nextElementSibling;
    while (next?.hidden && next.matches("a")) next = next.nextElementSibling;
    heading.hidden = !next?.matches("a");
  }
}
const outline = document.querySelector("#outline");
const articles = [...document.querySelectorAll("article section")];
const install = articles[0];
const methods = [...install.querySelectorAll("h3")].slice(0, 2);
const tabs = document.createElement("div");
tabs.className = "methods";
tabs.setAttribute("role", "group");
tabs.setAttribute("aria-label", "Windows installation method");
methods[0].before(tabs);
const hashes = install.querySelectorAll("h3 ~ pre");
function selectMethod(method) {
  methods.forEach((h, i) => {
    const selected = h === method;
    tabs.children[i].setAttribute("aria-pressed", selected);
    h.nextElementSibling.hidden = !selected;
    h.nextElementSibling.nextElementSibling.hidden = !selected;
    hashes[i].parentElement.hidden = !selected;
  });
}
for (const h of methods) {
  const button = document.createElement("button");
  button.textContent = h.textContent;
  button.onclick = () => {
    location.hash = h.id;
  };
  tabs.append(button);
  h.hidden = true;
}
for (const pre of document.querySelectorAll("pre")) {
  const wrap = document.createElement("div");
  wrap.className = "snippet";
  const button = document.createElement("button");
  button.textContent = "Copy";
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(pre.textContent.trim());
      button.textContent = "Copied";
    } catch {
      window.getSelection().selectAllChildren(pre);
      button.textContent = "Press Ctrl+C";
    }
    setTimeout(() => (button.textContent = "Copy"), 2000);
  };
  pre.before(wrap);
  wrap.append(pre, button);
}
selectMethod(methods[0]);
const verify = install.querySelectorAll("h3")[2];
const panel = document.createElement("details");
const summary = document.createElement("summary");
verify.before(panel);
panel.append(summary);
summary.append(verify);
while (panel.nextElementSibling && !panel.nextElementSibling.matches(".pager"))
  panel.append(panel.nextElementSibling);
panel.addEventListener("toggle", () => {
  if (!panel.open && location.hash === "#" + verify.id)
    history.replaceState(
      null,
      "",
      "#" +
        methods[
          tabs.children[0].getAttribute("aria-pressed") === "true" ? 0 : 1
        ].id,
    );
});

function highlight() {
  expand(false);
  const target = document.getElementById(location.hash.slice(1));
  const active = target?.closest("article section") || articles[0];
  for (const section of articles) section.hidden = section !== active;
  for (const link of topics) {
    if (link.hash === "#" + active.id)
      link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
  if (target === verify) panel.open = true;
  if (methods.includes(target)) selectMethod(target);
  else if (active === install && target !== verify) selectMethod(methods[0]);
  const heads = [...active.querySelectorAll("h3")];
  outline.replaceChildren();
  if (heads.length) {
    const heading = document.createElement("strong");
    heading.textContent = "On this page";
    outline.append(heading);
    for (const h of heads) {
      const a = document.createElement("a");
      a.href = "#" + h.id;
      a.textContent = h.textContent;
      if (h === (heads.includes(target) ? target : heads[0]))
        a.setAttribute("aria-current", "location");
      outline.append(a);
    }
  }
  const edit = document.createElement("a");
  edit.className = "edit";
  edit.href =
    "https://github.com/sklzygit/Hatch/edit/main/docs/" + active.dataset.file;
  edit.textContent = "Edit on GitHub ↗";
  outline.append(edit);
  document.title = active.querySelector("h1").textContent + " · Hatch Docs";
  if (methods.includes(target)) {
    if (
      tabs.getBoundingClientRect().top < 0 ||
      tabs.getBoundingClientRect().bottom > innerHeight
    )
      tabs.scrollIntoView();
  } else if (target?.matches("h3")) target.scrollIntoView();
  else if (location.hash && matchMedia("(max-width:760px)").matches)
    active.scrollIntoView();
  else window.scrollTo(0, 0);
}
document.addEventListener("keydown", (e) => {
  if (
    e.key === "/" &&
    document.activeElement !== search &&
    !e.ctrlKey &&
    !e.metaKey
  ) {
    e.preventDefault();
    search.focus();
  }
});

search.addEventListener("input", filter);
search.addEventListener("keydown", (event) => {
  if (event.key === "Enter") topics.find((link) => !link.hidden)?.click();
});
document.querySelector("#topics").addEventListener("click", (event) => {
  const a = event.target.closest("a");
  if (a && a.hash === location.hash) highlight();
});
window.addEventListener("hashchange", highlight);
highlight();
