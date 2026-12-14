const minute = 60_000;

export function watchReleases(check, events = window) {
  let last = -Infinity;
  function poll() {
    last = Date.now();
    check();
  }
  function resume() {
    if (Date.now() - last >= 2 * minute) poll();
  }
  poll();
  const timer = events.setInterval(poll, 5 * minute);
  events.addEventListener("focus", resume);
  events.addEventListener("online", poll);
  return () => {
    events.clearInterval(timer);
    events.removeEventListener("focus", resume);
    events.removeEventListener("online", poll);
  };
}

export function retryAt(headers, now = Date.now()) {
  const delay = Number(headers.get("retry-after"));
  const reset = Number(headers.get("x-ratelimit-reset")) * 1000;
  return Math.max(
    now + (delay > 0 ? delay * 1000 : 60_000),
    Number.isFinite(reset) && headers.get("x-ratelimit-remaining") === "0"
      ? reset
      : 0,
  );
}
