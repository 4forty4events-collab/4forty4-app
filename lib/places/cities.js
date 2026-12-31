// The cities Purday covers: where each one's centre is and how far around it still belongs to a day
// there. Pure. A city is offered to people only when it holds enough places to fill a day (see
// `readyCities`), so a new one appears by itself once its places are in, and never as an empty page.
import { haversineM } from '../geo';

export const CITIES = [
  { key: 'algiers', lat: 36.7538, lng: 3.0588, km: 28 }, { key: 'oran', lat: 35.6987, lng: -0.6349, km: 32 }, { key: 'constantine', lat: 36.365, lng: 6.6147, km: 32 },
  { key: 'bejaia', lat: 36.7509, lng: 5.0567, km: 45 }, { key: 'tizi_ouzou', lat: 36.7118, lng: 4.0459, km: 45 }, { key: 'tipaza', lat: 36.5897, lng: 2.4475, km: 28 },
  { key: 'boumerdes', lat: 36.7664, lng: 3.4772, km: 45, reach: { lat: 36.83, lng: 3.72, km: 26 } }, { key: 'setif', lat: 36.1911, lng: 5.4137, km: 45 }, { key: 'annaba', lat: 36.9, lng: 7.7667, km: 35 },
  { key: 'tlemcen', lat: 34.8783, lng: -1.315, km: 40 }, { key: 'ghardaia', lat: 32.4909, lng: 3.6735, km: 25 },
];
// Where a city's places are, when that is not a circle around its centre: Boumerdès runs east along the coast to
// Dellys, while a circle around the town would take in the suburbs of Algiers.
export const reachOf = (c) => c.reach ?? { lat: c.lat, lng: c.lng, km: c.km };
export const cityOf = (key) => CITIES.find((c) => c.key === key) ?? null;
// The city a point belongs to: the nearest centre whose reach covers it.
export function cityAt(lat, lng) { if (lat == null || lng == null) return null; let best = null; for (const c of CITIES) { const r = reachOf(c); const m = haversineM({ lat, lng }, r); if (m <= r.km * 1000 && (!best || m < best.m)) best = { c, m }; } return best?.c ?? null; }
export const ENOUGH = 8;
// places: [{ latitude, longitude, category }] -> [{ key, n }], fullest first.
export function readyCities(places, enough = ENOUGH) { const n = {}; for (const p of places) { const c = cityAt(p.latitude, p.longitude); if (c) n[c.key] = (n[c.key] ?? 0) + 1; } return CITIES.filter((c) => (n[c.key] ?? 0) >= enough).map((c) => ({ key: c.key, n: n[c.key] })).sort((a, b) => b.n - a.n); }
// The cities to show beside the first one, each with the place that stands for it: a landmark with a
// photo, the one offering most. rows: venues with their facts (moments).
export function cityFaces(rows, { first = 'algiers', enough = 7 } = {}) {
  const by = {}; for (const v of rows) { const c = cityAt(v.latitude, v.longitude); if (c && c.key !== first) (by[c.key] ??= []).push(v); }
  const worth = (v) => (v.moments?.notable ? 10 : 0) + Object.keys(v.moments ?? {}).length + (v.moments?.view ? 2 : 0) + (v.category === 'tourism' ? 1 : 0);
  return CITIES.map((c) => { const l = by[c.key] ?? []; const face = l.filter((v) => v.cover_image_url).sort((a, b) => worth(b) - worth(a) || (a.id < b.id ? -1 : 1))[0]; return l.length >= enough && face ? { key: c.key, n: l.length, face } : null; }).filter(Boolean);
}
