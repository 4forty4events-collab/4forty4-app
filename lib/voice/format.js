// Pure helpers for voice notes.
export const MAX_MS = 5 * 60_000;
export const MIN_MS = 700; // shorter than this is a slip of the finger, not a message
export const BARS = 40;
export const SPEEDS = [1, 1.5, 2];

export function clock(ms) {
  const s = Math.max(0, Math.round((ms ?? 0) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Loudness samples (0..1) taken while recording -> a fixed number of bars, 0..100. Each bar
// is the loudest moment of its slice, scaled to the loudest of the recording, so a quiet
// voice still draws a readable wave. Silence stays flat: it isn't dressed up.
export function toBars(samples, n = BARS) {
  if (!samples?.length) return Array(n).fill(0);
  const top = Math.max(...samples);
  if (top < 0.01) return Array(n).fill(0);
  return Array.from({ length: n }, (_, i) => {
    const a = Math.floor((i * samples.length) / n); const b = Math.max(a + 1, Math.floor(((i + 1) * samples.length) / n));
    return Math.round((Math.max(...samples.slice(a, b)) / top) * 100);
  });
}

export const nextSpeed = (s) => SPEEDS[(SPEEDS.indexOf(s) + 1) % SPEEDS.length];

// What a finger movement during press-and-hold means. `dx` is towards the start edge
// (left in English, right in Arabic), `dy` upwards; both positive.
export function dragIntent(dx, dy) {
  if (dx > 90 && dx > dy) return 'cancel';
  if (dy > 70) return 'lock';
  return null;
}
