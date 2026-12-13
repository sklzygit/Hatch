(() => {
  const meta = (key) =>
    document.head.querySelector(
      'meta[name="octolytics-dimension-repository_' + key + '"]',
    )?.content;
  function inspect() {
    const header = document.querySelector(
      "#repo-title-component, #repository-container-header, #repo-header",
    );
    const path = header
      ?.querySelector('a[data-testid="repo-name-link"], [itemprop="name"] a')
      ?.getAttribute("href");
    const badge = header?.querySelector(
      '[data-testid="repo-visibility-label"], .Label',
    )?.textContent;
    return hatchPage(location.href, meta("nwo"), meta("public"), path, badge);
  }
  const current = () => inspect().repo;
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || message !== "repository") return;
    const { repo, reason } = inspect();
    reply({ name: repo?.name, reason });
    schedule();
  });

  function makeLink(className) {
    const a = document.createElement("a");
    a.className = className;
    a.dataset.turbo = "false";
    const prefix = document.createElement("span");
    prefix.textContent = "Open with ";
    a.append(prefix, "Hatch");
    a.addEventListener("click", (event) => {
      const fresh = current();
      if (!event.isTrusted || !fresh || a.getAttribute("href") !== fresh.link) {
        event.preventDefault();
        update();
      }
    });
    return a;
  }
  const button = makeLink("hatch-open-repo");
  const menuLink = makeLink("hatch-menu-link");
  const entry = document.createElement("li");
  entry.append(menuLink);
  let previous, originalLabel, originalTitle;
  function reset() {
    button.remove();
    entry.remove();
    if (previous) {
      previous.removeAttribute("data-hatch-dropdown");
      if (!originalTitle && previous.title === "GitHub Code menu")
        previous.removeAttribute("title");
      if (!originalLabel && previous.getAttribute("aria-label") === "Code")
        previous.removeAttribute("aria-label");
      previous = null;
    }
  }
  function findCode() {
    const candidates = document.querySelectorAll(
      'main button[aria-haspopup], main button[data-variant="primary"],main summary, [data-testid="code-button"]',
    );
    return Array.from(candidates).find(
      (el) =>
        el.getClientRects().length &&
        (((el.textContent.trim() === "Code" ||
          el.getAttribute("aria-label") === "Code") &&
          (el.matches("summary,[aria-haspopup],[data-testid=code-button]") ||
            el.querySelector(".octicon-code"))) ||
          (el.querySelector(".octicon-code") &&
            el.querySelector(".octicon-triangle-down"))),
    );
  }
  function update() {
    const repo = current();
    if (!repo) {
      reset();
      return;
    }
    const code = findCode();
    if (previous !== code) reset();
    for (const a of [button, menuLink]) {
      if (a.getAttribute("href") !== repo.link) {
        a.href = repo.link;
        a.title = "Preview " + repo.name + " in Hatch for Windows";
        a.setAttribute("aria-label", "Open with Hatch: " + repo.name);
      }
    }
    if (code && code.tagName === "BUTTON") {
      if (previous !== code) {
        originalLabel = code.hasAttribute("aria-label");
        originalTitle = code.hasAttribute("title");
      }
      previous = code;
      if (!code.title) code.title = "GitHub Code menu";
      if (!code.hasAttribute("aria-label"))
        code.setAttribute("aria-label", "Code");
      if (
        code.querySelector('[data-component="trailingVisual"]') &&
        code.querySelector('[data-component="text"]')
      ) {
        code.dataset.hatchDropdown = "split";
        const gap =
          parseFloat(getComputedStyle(code.parentElement).columnGap) || 0;
        button.style.marginRight = -gap + "px";
      } else {
        code.dataset.hatchDropdown = "full";
        button.style.marginRight = "";
      }
      if (code.previousElementSibling !== button) code.before(button);
    } else if (code) {
      const details = code.closest("details");
      if (details && details.previousElementSibling !== button)
        details.before(button);
    }
    const list = Array.from(
      document.querySelectorAll(
        'ul[aria-label="Repository actions"], [data-component="AnchoredOverlay"] ul',
      ),
    ).find((ul) =>
      Array.from(ul.querySelectorAll("a[href]")).some((a) =>
        a.href.toLowerCase().startsWith((repo.url + "/archive/").toLowerCase()),
      ),
    );
    if (list) {
      if (entry.parentNode !== list) list.prepend(entry);
    } else entry.remove();
  }
  let timer;
  function schedule() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      update();
    }, 160);
  }
  new MutationObserver(schedule).observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["content", "aria-expanded", "href"],
    characterData: true,
  });
  document.addEventListener("turbo:before-cache", reset);
  document.addEventListener("turbo:load", schedule);
  window.addEventListener("popstate", schedule);
  window.addEventListener("resize", schedule);
  window.addEventListener("load", schedule, { once: true });
  schedule();
})();
