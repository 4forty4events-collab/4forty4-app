// Removes the static boot screen from public/index.html once the app has painted its
// first real frame. No-op on native (there is no DOM; the native splash covers it).
export function dismissBootScreen() {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('boot');
  if (!el) return;
  // Two frames: let React commit and the browser paint before fading the cover away.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    el.classList.add('boot-done');
    setTimeout(() => el.remove(), 320);
  }));
}
