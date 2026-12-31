// An outing as a web address: what was asked for (mood, budget, when, who, currency) and the
// stops that were composed, so a refresh, a bookmark or a shared link reopens the same outing.
// Never carries a position: "near me" is kept as near=1 only, the coordinates stay in memory.
// Pure: no React, no network.
import { VIBES } from './intents';
import { OCCASIONS, LENGTHS } from './day';
import { cityOf } from '../places/cities';

const DATE = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/; const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const people = (n) => Math.min(30, Math.max(1, parseInt(n, 10) || 1));

const VIBE_KEYS = new Set(VIBES.map((v) => v.key));
const WHO_KEYS = new Set(['solo', 'date', 'friends', 'family']);
const WHEN_KEYS = new Set(['tonight', 'weekend', 'daytime']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Route params for an outing (all strings, safe to put in a URL).
export function outingParams(spec, picks = null) {
  const p = {
    vibe: spec.vibe ?? 'surprise',
    budget: String(Math.max(0, Math.round(Number(spec.budget) || 0))),
    when: spec.when ?? 'tonight',
    cur: spec.currency ?? 'DZD',
    m: spec.market ?? 'DZ',
  };
  if (DATE.test(spec.date ?? '')) { delete p.when; p.d = spec.date; p.t = TIME.test(spec.start ?? '') ? spec.start : '10:00'; p.h = String(spec.hours ?? 5); }
  if (people(spec.people) > 1) p.n = String(people(spec.people));
  if (OCCASIONS.includes(spec.occasion)) p.occ = spec.occasion;
  if (spec.who) p.who = spec.who;
  if (spec.near) p.near = '1';
  if (spec.walk) p.walk = '1'; if (spec.indoor) p.in = '1';
  if (cityOf(spec.city)) p.city = spec.city;
  if (picks?.length) { p.stops = encodeStops(picks); if (spec.at?.length === picks.length) p.at = spec.at.map((m) => Math.round(m)).join('.'); if (p.at && spec.stay?.length === picks.length) p.len = spec.stay.map((m) => Math.round(m)).join('.'); }
  return p;
}

export function encodeStops(picks) {
  return picks.map((x) => `${x.kind === 'event' ? 'e' : 'v'}.${x.id}`).join(',');
}

// [{ kind, id }] from a stops param; anything malformed is dropped (max 8 stops).
export function decodeStops(s) {
  if (!s || typeof s !== 'string') return [];
  return s.split(',').slice(0, 8).map((t) => {
    const [k, id] = t.split('.');
    if (!UUID.test(id ?? '') || (k !== 'v' && k !== 'e')) return null;
    return { kind: k === 'e' ? 'event' : 'venue', id: id.toLowerCase() };
  }).filter(Boolean);
}

// A spec from route params. Unknown values fall back to defaults instead of failing.
// `near` is the in-memory position, if this device still has it.
export function specFromParams(params = {}, { near = null } = {}) {
  const vibe = VIBE_KEYS.has(params.vibe) ? params.vibe : 'surprise';
  const budget = Math.min(10_000_000, Math.max(0, parseInt(params.budget, 10) || 0));
  return {
    market: params.m === 'ZW' ? 'ZW' : 'DZ',
    planType: 'single_day',
    budget: budget || 2500,
    currency: params.cur === 'USD' ? 'USD' : 'DZD',
    categories: VIBES.find((v) => v.key === vibe).categories,
    near: params.near === '1' ? near : null,
    nearAsked: params.near === '1',
    city: cityOf(params.city)?.key ?? null,
    walk: params.walk === '1', indoor: params.in === '1',
    who: WHO_KEYS.has(params.who) ? params.who : null,
    vibe,
    // Older links say "tonight" or "weekend"; newer ones carry the day, the time and the length.
    when: DATE.test(params.d ?? '') ? null : WHEN_KEYS.has(params.when) ? params.when : 'tonight',
    date: DATE.test(params.d ?? '') ? params.d : null, start: TIME.test(params.t ?? '') ? params.t : null, hours: LENGTHS.includes(Number(params.h)) ? Number(params.h) : 5,
    at: /^\d{1,4}(\.\d{1,4}){0,7}$/.test(params.at ?? '') ? params.at.split('.').map(Number).filter((m) => m < 1800) : null,
    stay: /^\d{1,3}(\.\d{1,3}){0,7}$/.test(params.len ?? '') ? params.len.split('.').map(Number).filter((m) => m >= 10 && m <= 480) : null,
    people: people(params.n), occasion: OCCASIONS.includes(params.occ) ? params.occ : null,
  };
}
