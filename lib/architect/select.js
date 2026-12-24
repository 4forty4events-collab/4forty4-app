// Outing Architect: which real places make up an outing, and how a reshuffle changes them.
//
// Why this exists: the composer used to take the priciest affordable venue in each slot,
// from the few hundred venues that carry a listed per-person price. Restaurants had 6 such
// venues, cafes 0 and nightlife 1, so "Nightlife" always returned the same place and
// Reshuffle could only reorder it. Here:
//   - every live venue of the chosen kinds is a candidate (unknown prices stay unknown and
//     are shown as "price not listed", never as free);
//   - each candidate has a quality score (rating weighted by how many people rated it,
//     photos, hours, menu, description), weighted per category;
//   - picks are drawn at random in proportion to quality, so strong places come up often but
//     not always, and weak ones are not promoted just to fill a slot;
//   - places already shown in this session are excluded on a reshuffle; when a kind runs
//     out, the result says so (`recycled`) instead of pretending they are new;
//   - two branches of one chain never share an outing; "tonight"/"daytime" respect real
//     opening hours when known.
// Pure: no network, no React. rng is injectable for tests.
import { hoursStatus } from '../live/venueHours';

// Places whose name says they belong to an evening out, wherever they are filed.
export const NIGHT_NAME = /\b(lounge|rooftop|roof top|bar|pub|club|night|terrasse|terrace|chicha|shisha|cabaret|karaok[eé]|disco|sky|jazz|live|dj)\b/i;
const NOT_NIGHT = /\b(salad|snack|milk|juice|jus|smoothie|kids?|enfants?)\s*bar\b|\b(parc|park|jardin|garden|attraction|amusement|aquapark|zoo)\b/i;
// Never a stop in an outing, whatever the category says.
const NOT_A_STOP = /\b(h[oô]pital|hospital|clinique|clinic|cpmc|chu|pharmacie|pharmacy|ecole|école|school|lyc[eé]e|universit|minist[eè]re|mairie|apc|daira|wilaya|poste|banque|bank|agence|bureau|assurance|police|gendarmerie|caserne|cimeti[eè]re|cemetery)\b/i;
const GYM = /(gym\b|\bfitness|\bbody\b|house of pain|\bmuscle|\bboxing|\bboxe\b|karat[eé]|\bjudo\b|taekwondo|\bmma\b|musculation|salle de sport|crossfit|body ?building|sport center|sportif)\b/i;

const PHOTO_WEIGHT = { culture: 0.15, tourism: 0.15, outdoor: 0.2, restaurant: 0.3, cafe: 0.3, hotel: 0.3, nightlife: 0.25 };

// Same business, different branch: "KFC Hydra" / "KFC Bab Ezzouar" -> "kfc".
const GENERIC = /^(restaurant|resto|cafe|coffee|salon|salle|le|la|les|el|al|the|chez|hotel|residence|pizza|pizzeria|burger|burgers|snack|fast|food|grill|grillade|sushi|tacos|patisserie|boulangerie|glacier|creperie|club|espace|centre|center|complexe|parc|park|bar|lounge|tea|house|maison|dar|beit|bab|mosquee|musee|museum|plage|beach|gym|fitness|piscine|stade|jardin|place|spa|hammam|marche|market|mall|city|street|art|game|games)$/;
export function chainKey(name) {
  const n = String(name ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9\u0600-\u06ff ]+/g, ' ').trim();
  const words = n.split(/\s+/).filter(Boolean);
  // The brand is the first distinctive word ("KFC Hydra" -> "kfc"); a generic first word
  // keeps the next one too ("Pizza Napoli" -> "pizza napoli"), so unrelated places differ.
  const i = words.findIndex((w) => !GENERIC.test(w) && w.length >= 2);
  if (i === -1) return words.join(' ');
  return words.slice(0, i + 1).join(' ');
}

// 0..1. A 4.6 from 300 people beats a 5.0 from 2. Photos matter less for landmarks.
export function qualityScore(v) {
  const r = Number(v.rating);
  const n = Number(v.reviewCount ?? v.review_count ?? 0) || 0;
  const prior = 4.0, m = 25;
  const bayes = Number.isFinite(r) && r > 0 ? (r * n + prior * m) / (n + m) : 3.7;
  const ratingPart = Math.max(0, Math.min(1, (bayes - 3.3) / 1.5));
  const photos = (v.imageUrls?.length ?? 0) || (v.imageUrl ? 1 : 0);
  const photoPart = photos >= 3 ? 1 : photos === 2 ? 0.8 : photos === 1 ? 0.55 : 0;
  const pw = PHOTO_WEIGHT[v.category] ?? 0.25;
  let info = 0;
  if (v.hours && Object.keys(v.hours).length) info += 0.4;
  if (v.description && String(v.description).length > 40) info += 0.3;
  if (v.hasMenu || (Array.isArray(v.menu) && v.menu.length)) info += 0.3;
  const popularity = Math.min(1, Math.log10(1 + n) / 3); // 1,000 ratings = 1
  return Math.max(0.02, (1 - pw - 0.2 - 0.1) * ratingPart + pw * photoPart + 0.2 * info + 0.1 * popularity);
}

// Is it open at the outing's time? true / false / null (hours unknown).
export function openAtTime(hours, when) {
  if (!when || !hours) return null;
  const st = hoursStatus(hours, when);
  if (!st || st.open == null) return null;
  return !!st.open;
}

// The moment an outing is for: tonight = 20:00, daytime = 12:00, weekend = Saturday 12:00.
export function outingMoment(whenKey, now = new Date()) {
  const d = new Date(now);
  if (whenKey === 'weekend') { const add = (6 - d.getDay() + 7) % 7; d.setDate(d.getDate() + add); d.setHours(12, 0, 0, 0); return d; }
  if (whenKey === 'daytime') { if (d.getHours() >= 17) d.setDate(d.getDate() + 1); d.setHours(12, 0, 0, 0); return d; }
  if (whenKey === 'tonight') { d.setHours(Math.max(20, d.getHours()), 0, 0, 0); return d; }
  return null;
}

// Narrow a candidate list to what fits the vibe and the moment. Venues known to be closed
// are dropped; unknown hours are kept (and lose a little weight later).
export function eligible(cands, { vibe = null, when = null } = {}) {
  return cands.filter((c) => {
    const name = c.title ?? c.rawTitle ?? '';
    if (c.category === 'travel' || c.category === 'hotel' || c.category === 'other' || NOT_A_STOP.test(name)) return false;
    if (vibe === 'nightlife') {
      if (NOT_NIGHT.test(name) || /\b(spa|hammam|massage|institut|beaut[eé]|coiffure)\b/i.test(name)) return false;
      // Dinner and a late coffee belong to a night out: any restaurant or cafe known to be
      // open at the outing time qualifies; with unknown hours only an evening name does.
      if ((c.category === 'restaurant' || c.category === 'cafe') && !NIGHT_NAME.test(name)
        && !(when && openAtTime(c.hours, when) === true)) return false;
      if (c.category === 'outdoor' || c.category === 'sports') return false;
    }
    // A gym is a membership, not an outing: only the Outdoors (active) vibe may include one.
    if (vibe !== 'outdoors' && GYM.test(name)) return false;
    if (when) {
      const h = when.getHours();
      if ((h >= 22 || h < 6) && ['outdoor', 'tourism', 'culture', 'shopping', 'sports'].includes(c.category)) return false;
      if (openAtTime(c.hours, when) === false) return false;
    }
    return true;
  });
}

function weightedPick(list, weight, rng) {
  let total = 0;
  const ws = list.map((x) => { const w = Math.max(0, weight(x)); total += w; return w; });
  if (total <= 0) return null;
  let r = rng() * total;
  for (let i = 0; i < list.length; i += 1) { r -= ws[i]; if (r <= 0) return list[i]; }
  return list[list.length - 1];
}

const DAY_TYPE = {
  restaurant: 'eat', cafe: 'cafe',
  nightlife: 'do', music_event: 'do', festival: 'do', sports: 'do',
  outdoor: 'do', tourism: 'do', culture: 'do', entertainment: 'do',
  wellness: 'relax', shopping: 'extra', hotel: 'extra', education: 'extra', meetup: 'extra', other: 'extra',
};
export const dayTypeOf = (c) => DAY_TYPE[c] ?? 'extra';
const DAY_ORDER = ['eat', 'do', 'cafe', 'relax', 'extra'];
// For a night out the order is different: a drink or a show, then food, then later spots.
const NIGHT_ORDER = ['do', 'eat', 'do', 'cafe'];

// cands: normalized listings with plannerCost (number|null) and priceKnown.
// exclude: Set of `${kind}-${id}` already shown this session.
// Returns { picked, spent, typeCount, recycled, poolSize, freshPool }.
export function selectOuting(cands, { budget, maxItems = 4, exclude = new Set(), near = null, distanceOf = null, vibe = null, when = null, rng = Math.random } = {}) {
  const pool = eligible(cands, { vibe, when });
  const key = (c) => `${c.kind}-${c.id}`;
  const fresh = pool.filter((c) => !exclude.has(key(c)));
  const byType = new Map();
  const addTo = (map, c) => { const t = dayTypeOf(c.category); if (!map.has(t)) map.set(t, []); map.get(t).push(c); };
  fresh.forEach((c) => addTo(byType, c));
  const allByType = new Map();
  pool.forEach((c) => addTo(allByType, c));

  const order = (vibe === 'nightlife' ? NIGHT_ORDER : DAY_ORDER).filter((t) => allByType.has(t));
  const weight = (c) => {
    let w = qualityScore(c) ** 2;
    if (when && openAtTime(c.hours, when) == null) w *= 0.6;
    if (near && distanceOf) { const d = distanceOf(c); if (d != null) w *= d <= 3000 ? 1 : d <= 8000 ? 0.7 : d <= 20000 ? 0.4 : 0.15; }
    return w;
  };

  const picked = []; const chains = new Set(); const usedCats = {};
  let spent = 0; let recycled = 0;
  // Draw from the strongest part of each slot's pool: the best ~30 (or top 10%) by weight.
  // Reshuffles exclude what was shown, so later rounds move down through good places
  // rather than jumping to weak ones; weak places come up only when nothing better is left.
  const tier = (list) => {
    if (list.length <= 30) return list;
    const ranked = [...list].sort((a, b) => weight(b) - weight(a));
    return ranked.slice(0, Math.max(30, Math.ceil(list.length * 0.1)));
  };
  const fits = (c) => !picked.includes(c) && !chains.has(chainKey(c.title ?? c.rawTitle)) && (usedCats[c.category] ?? 0) < 1
    && (c.priceKnown === false || c.plannerCost == null || spent + c.plannerCost <= budget);

  // One pick per slot in day order; then, if room is left, one more round over the same slots.
  const slots = [...order, ...order].slice(0, Math.max(maxItems, order.length) * 2);
  for (const t of slots) {
    if (picked.length >= maxItems) break;
    let c = weightedPick(tier((byType.get(t) ?? []).filter(fits)), weight, rng);
    if (!c) { c = weightedPick(tier((allByType.get(t) ?? []).filter(fits)), weight, rng); if (c) recycled += 1; }
    if (!c) continue;
    picked.push(c); chains.add(chainKey(c.title ?? c.rawTitle));
    usedCats[c.category] = (usedCats[c.category] ?? 0) + 1;
    if (c.priceKnown !== false && c.plannerCost != null) spent += c.plannerCost;
  }
  const typeCount = new Set(picked.map((p) => dayTypeOf(p.category))).size;
  return { picked, spent, typeCount, recycled, poolSize: pool.length, freshPool: fresh.length };
}
