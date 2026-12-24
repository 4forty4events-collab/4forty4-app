// An outing as a web address: what was asked for (mood, budget, when, who, currency) and the
// stops that were composed, so a refresh, a bookmark or a shared link reopens the same outing.
// Never carries a position: "near me" is kept as near=1 only, the coordinates stay in memory.
// Pure: no React, no network.
import { VIBES } from './intents';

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
  if (spec.who) p.who = spec.who;
  if (spec.near) p.near = '1';
  if (picks?.length) p.stops = encodeStops(picks);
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
    who: WHO_KEYS.has(params.who) ? params.who : null,
    vibe,
    when: WHEN_KEYS.has(params.when) ? params.when : 'tonight',
  };
}
