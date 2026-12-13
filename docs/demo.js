document.querySelector("#watch").addEventListener("click", () => {
  const video = document.querySelector("#demo video");
  video.focus({ preventScroll: true });
  video.play().catch(() => {
    // Native controls remain available if the browser blocks playback.
  });
});
