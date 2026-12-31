// What a place has going for it, and how we know. Pure.
//
// Being popular is not being good, and being near is not being worth it. Each place gets an
// honest quality figure (its rating, pulled towards the average when few people gave one; how MANY
// rated it never adds anything beyond that) and the reasons it could appear for. A reason is a fact
// we hold: its own site or a named source said so, its own name says so, its published hours, or
// its rating. A place with no reason is not recommended; it can still be found by searching.
import { traitsOf, sureOf } from '../occasion/traits';
import { GAMES, nightKind } from '../time/dayParts';

export const AVERAGE = 4.1; const PULL = 60;
// null when nobody rated it: unknown is not average.
export function qualityOf(p) { const r = Number(p.rating); const n = Number(p.reviewCount) || 0; return p.rating == null || !(r > 0) || !n ? null : (r * n + AVERAGE * PULL) / (n + PULL); }

// Kinds of experience, so five ideas are five different things to do and not five cafés.
const GYM = /\bgym(nase|nasium)?\b|fitness|muscul|cross ?fit|salle de sport|body ?boost|\bstad(e|ium)s?\b|public field|\bterrain\b|omnisport|sports? complex|swimming|piscine|ملعب|قاعة رياض/i; // where you train or play for a team; not an outing
const FEW = 15; // under this many ratings, a 5.0 says little
const LIVELY = ['bowling', 'billiards', 'club', 'lounge', 'live_music', 'nightlife', 'bar', 'rooftop'];
export function groupOf(p) {
  const { has } = traitsOf(p); const nk = nightKind(p)?.kind; const c = p.category;
  if (p.kind === 'event') return 'event';
  if (c === 'nightlife') return 'night'; if (nk === 'cinema' || (has.show && c !== 'restaurant' && c !== 'cafe')) return 'show';
  if (has.play || nk === 'bowling' || nk === 'billiards' || ['sports', 'entertainment'].includes(c)) return 'play';
  if (has.make) return 'make'; if (c === 'cafe') return 'coffee'; if (c === 'restaurant') return 'meal'; if (c === 'wellness') return 'rest'; if (c === 'shopping') return 'shop';
  if (has.nature || has.garden || has.sea || c === 'outdoor') return 'outside'; return 'see';
}

const SHOWN = ['rooftop', 'live_music', 'view', 'sea', 'garden', 'nature', 'make', 'play', 'art', 'show', 'historic', 'local_food', 'terrace', 'setting', 'notable', 'kids'];
const memo = new WeakMap();
// -> { q, votes, group, traits, night, reasons: [{ k, how }], unfit }
export function signalsOf(p) {
  if (memo.has(p)) return memo.get(p);
  const tr = traitsOf(p); const m = p.moments ?? {}; const nk = nightKind(p); const q = qualityOf(p); const votes = Number(p.reviewCount) || 0; const reasons = [];
  const how = (k) => (k === 'rooftop' || k === 'live_music' || k === 'setting' ? (m[k] ? 'source' : nk?.kind === k ? nk.from === 'source' ? 'source' : 'name' : null) : tr.has[k]);
  for (const k of SHOWN) { const h = how(k); if (h && h !== 'kind') reasons.push({ k, how: h }); }
  if (reasons.some((r) => r.k === 'rooftop')) { const i = reasons.findIndex((r) => r.k === 'view' && !m.view); if (i >= 0) reasons.splice(i, 1); }
  if (reasons.some((r) => r.k === 'live_music')) { const i = reasons.findIndex((r) => r.k === 'show' && !m.show); if (i >= 0) reasons.splice(i, 1); }
  if (nk && LIVELY.includes(nk.kind) && nk.from !== 'category' && !reasons.some((r) => r.k === nk.kind)) reasons.push({ k: nk.kind, how: nk.from });
  if (Number(p.rating) >= 4.5 && votes >= 15 && votes < 150) reasons.push({ k: 'little_known', how: 'rating' }); else if (Number(p.rating) >= 4.4 && votes >= 150) reasons.push({ k: 'well_rated', how: 'rating' });
  // Not a recommendation for a day out, whatever its rating: somewhere to pray or remember is
  // visited for its own reasons, and a console room or a square is not an idea.
  const unfit = tr.worship ? 'worship' : tr.solemn ? 'solemn' : tr.dull || GAMES.test(p.title ?? '') ? 'dull' : GYM.test(p.title ?? '') && !tr.has.play ? 'gym' : tr.plain ? 'plain' : tr.stage && !m.show ? 'stage' : ['hotel', 'travel', 'other'].includes(p.category) ? 'kind' : null;
  // Known well enough to recommend: a source describes it, or enough people rated it.
  const known = votes >= FEW || reasons.some((r) => r.how === 'source');
  const out = { q, votes, known, special: reasons.some((r) => r.how === 'source' || r.how === 'name'), group: groupOf(p), traits: tr, night: nk, reasons, unfit, lively: !!(nk && LIVELY.includes(nk.kind) && nk.from !== 'category') || !!tr.has.play };
  memo.set(p, out); return out;
}
// 0..1.2: how much of its appeal is stated somewhere, not supposed.
export function evidence(s) { return Math.min(1.2, s.reasons.filter((r) => r.how === 'source' || r.how === 'name').reduce((a, r) => a + 0.45 * sureOf(r.how), 0)); }
