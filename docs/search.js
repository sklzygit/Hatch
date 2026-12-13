const search = document.querySelector("#search");
const topics = [...document.querySelectorAll("#topics a")];
function filter() {
  const query = search.value.trim().toLowerCase();
  let count = 0;
  for (const link of topics) {
    const section = document.getElementById(link.hash.slice(1));
    link.hidden = !section.textContent.toLowerCase().includes(query);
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
function highlight() {
  for (const link of topics) {
    if (link.hash === location.hash)
      link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
}
search.addEventListener("input", filter);
search.addEventListener("keydown", (event) => {
  if (event.key === "Enter") topics.find((link) => !link.hidden)?.click();
});
window.addEventListener("hashchange", highlight);
highlight();
