// Top picks: "best for…" lists, each with the evidence it is built on. Pure.
//
// A list says what a place must be able to show to be on it. It never fills up with popular places
// that show nothing: with fewer than three that qualify there is no list. The order is quality and
// evidence, it does not rotate, and no place is given a number: we compare what is known, not
// everything that exists.
import { signalsOf, evidence, AVERAGE } from './signals';
import { tonight } from './compose';
import { haversineM } from '../geo';

const stated = (s, ...k) => s.reasons.some((r) => k.includes(r.k) && r.how === 'source'); const says = (s, ...k) => s.reasons.some((r) => k.includes(r.k) && (r.how === 'source' || r.how === 'name'));
const good = (s, min = 4.15) => s.q == null || s.q >= min; const quiet = (s) => !s.traits.fast && !s.traits.has.kids && !s.traits.smoke;
export const CLUB = /academy|acad[eé]mie|associa?tion|\bass(oc)?\b/i; // somewhere to join, not somewhere to go tonight
export const PICKS = [
  { key: 'tonight' },
  { key: 'date', per: 4, on: ['view', 'sea', 'garden', 'rooftop', 'live_music', 'terrace', 'setting', 'art'], of: (p, s) => quiet(s) && good(s) && (['restaurant', 'cafe', 'nightlife'].includes(p.category) ? stated(s, 'view', 'sea', 'rooftop', 'live_music', 'garden', 'terrace', 'setting') || says(s, 'rooftop') : ['outdoor', 'tourism', 'culture'].includes(p.category) && says(s, 'view', 'sea', 'garden', 'art') && (s.q != null || stated(s, 'view', 'sea', 'garden', 'art'))) },
  { key: 'atmosphere', on: ['setting', 'view', 'rooftop', 'live_music', 'terrace', 'garden', 'historic', 'sea'], of: (p, s) => ['restaurant', 'cafe', 'nightlife'].includes(p.category) && quiet(s) && good(s, 4) && stated(s, 'setting', 'view', 'rooftop', 'live_music', 'terrace', 'garden', 'historic', 'sea') },
  { key: 'birthday', on: ['play', 'bowling', 'make', 'live_music', 'rooftop'], of: (p, s) => !s.traits.has.kids && good(s, 4) && !CLUB.test(p.title) && says(s, 'play', 'bowling', 'make', 'live_music', 'rooftop') && (s.q != null || stated(s, 'live_music', 'rooftop', 'make')) },
  { key: 'friends', per: 9, on: ['play', 'bowling', 'billiards', 'lounge', 'club', 'live_music', 'bar'], of: (p, s) => !s.traits.has.kids && good(s, 3.9) && says(s, 'play', 'bowling', 'billiards', 'lounge', 'club', 'live_music', 'bar') && !CLUB.test(p.title) },
  { key: 'scenic', on: ['view', 'sea', 'nature', 'garden'], of: (p, s) => ['outdoor', 'tourism', 'culture'].includes(p.category) && !s.traits.has.kids && good(s) && (stated(s, 'view', 'sea', 'nature') || (says(s, 'view', 'sea', 'nature') && s.votes >= 30)) },
  { key: 'travel', far: true, on: ['notable', 'historic', 'nature', 'view', 'sea', 'art'], of: (p, s) => ['outdoor', 'tourism', 'culture'].includes(p.category) && !!p.imageUrl && good(s) && stated(s, 'notable', 'historic', 'nature', 'view', 'sea') },
  { key: 'gems', on: ['little_known'], per: 3, of: (p, s) => s.reasons.some((r) => r.k === 'little_known') && !s.traits.fast && !s.traits.has.kids && (s.q ?? 0) >= 4.25 && (!!p.imageUrl || evidence(s) > 0) },
];
export const pickOf = (key) => PICKS.find((x) => x.key === key) ?? null;
// -> [{ key, rows: [{ item, reasons, km }] }] ; reasons lead with what the list is about.
export function pickList(key, places, { now, centre, limit = 20 } = {}) {
  const d = pickOf(key); if (!d) return []; const km = (p) => (centre && p.latitude != null ? haversineM(centre, { lat: p.latitude, lng: p.longitude }) / 1000 : null);
  if (key === 'tonight') return tonight(places, { now, centre, limit, seed: '', seen: {}, opened: {}, taste: null }).open;
  const rows = places.filter((p) => { const s = signalsOf(p); const k = km(p); return !s.unfit && (k == null || (d.far ? k > 45 : k <= 60)) && d.of(p, s); }).map((p) => {
    const s = signalsOf(p); const lead = s.reasons.filter((r) => d.on.includes(r.k)); return { item: p, km: km(p), reasons: [...lead, ...s.reasons.filter((r) => !d.on.includes(r.k))], score: ((s.q ?? AVERAGE) - AVERAGE) * 2 + 0.5 * lead.filter((r) => r.how === 'source').length + 0.25 * lead.filter((r) => r.how === 'name').length + (p.imageUrl ? 0.3 : 0) };
  }).sort((a, b) => b.score - a.score || String(a.item.id).localeCompare(String(b.item.id)));
  if (!d.per) { if (!d.far) return rows.slice(0, limit); const c = {}; return rows.filter((r) => { const t = r.item.city ?? '?'; c[t] = (c[t] ?? 0) + 1; return c[t] <= 3; }).slice(0, limit); }
  const c = {}; return rows.filter((r) => { const g = signalsOf(r.item).group; c[g] = (c[g] ?? 0) + 1; return c[g] <= d.per; }).slice(0, limit);
}
// The lists that can be shown now, each fronted by a place no other card is using.
export function pickCards(places, { now, centre, used = new Set() } = {}) {
  const faces = new Set(used); return PICKS.map((d) => { const rows = pickList(d.key, places, { now, centre }); if (rows.length < 3) return null; const face = rows.find((r) => r.item.imageUrl && !faces.has(r.item.id)) ?? null; if (!face) return null; faces.add(face.item.id); return { key: d.key, n: rows.length, face }; }).filter(Boolean);
}
