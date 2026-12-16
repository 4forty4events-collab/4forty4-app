// Taste: what kinds of places someone actually goes for, read from what they did in
// Purday — never asked, never guessed.
//
// Signals (each one is a real row or a real on-device record):
//   favorite  a place saved to Favorites        weight 3
//   stop      a place they put in an outing     weight 3
//   wishlist  a place saved to Want to go       weight 2
//   view      a place page they opened          weight 1
// Older signals count for less (half-life 45 days), and one place counts once per kind.
//
// Below MIN_SIGNALS distinct places there is no taste (null) — the app then shows its
// ordinary, non-personal results instead of pretending to know someone.
export const MIN_SIGNALS = 3;
const WEIGHT = { favorite: 3, stop: 3, wishlist: 2, view: 1 };
const SOURCE = { favorite: 'saves', wishlist: 'saves', stop: 'stops', view: 'views' };
const HALF_LIFE_DAYS = 45;
const DAY = 864e5;

// signals: [{ id, category, type, at (ISO|ms|null) }]
export function buildTaste(signals, { now = Date.now() } = {}) {
  const latest = new Map(); // `${type}:${id}` -> signal (newest wins)
  for (const s of signals ?? []) {
    if (!s || !s.id || !s.category || !WEIGHT[s.type]) continue;
    const k = `${s.type}:${s.id}`;
    const at = s.at != null ? new Date(s.at).getTime() : now;
    const prev = latest.get(k);
    if (!prev || at > prev.at) latest.set(k, { ...s, at: Number.isFinite(at) ? at : now });
  }
  const places = new Set([...latest.values()].map((s) => s.id));
  if (places.size < MIN_SIGNALS) return null;

  const byCat = {};
  const bySource = { saves: 0, stops: 0, views: 0 };
  const counts = { saves: 0, stops: 0, views: 0 };
  for (const s of latest.values()) {
    const age = Math.max(0, (now - s.at) / DAY);
    const w = WEIGHT[s.type] * 0.5 ** (age / HALF_LIFE_DAYS);
    byCat[s.category] = (byCat[s.category] ?? 0) + w;
    bySource[SOURCE[s.type]] += w;
    counts[SOURCE[s.type]] += 1;
  }
  const total = Object.values(byCat).reduce((a, b) => a + b, 0);
  if (!(total > 0)) return null;
  const share = {};
  for (const [c, w] of Object.entries(byCat)) share[c] = w / total;
  const ranked = Object.keys(share).sort((a, b) => share[b] - share[a]);
  // A "top" category must carry real weight; the strongest one always qualifies.
  const top = ranked.filter((c, i) => i === 0 || share[c] >= 0.2).slice(0, 3);
  const why = Object.keys(bySource).sort((a, b) => bySource[b] - bySource[a])[0];
  return { top, share, why, counts, places: places.size, knownIds: [...places] };
}

// 0..1: how close a category is to the person's strongest one (0 without a taste).
export function tasteFit(taste, category) {
  if (!taste || !category) return 0;
  const best = taste.share[taste.top[0]] ?? 0;
  return best > 0 ? Math.min(1, (taste.share[category] ?? 0) / best) : 0;
}

// Is this one of their top kinds of place? (drives the "For you" tag)
export function isForYou(taste, category) {
  return !!taste && taste.top.includes(category) && tasteFit(taste, category) >= 0.5;
}
