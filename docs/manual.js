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
    link.hidden = !(link.textContent + section.textContent)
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
  if (target?.matches("h3")) target.scrollIntoView();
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
