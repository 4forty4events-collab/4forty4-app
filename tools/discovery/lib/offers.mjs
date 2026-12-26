// What an agency's advert really is. "Published" on a page only means the page is up: a hotel rate,
// a hire car or last month's departure is not a trip someone can join. Pure: no I/O.
import { fold } from './inclusion.mjs';

const MONTHS = [/^(jan|janv|janvier|january)$/, /^(fev|fevr|fevrier|feb|february)$/, /^(mars|mar|march)$/, /^(avr|avril|apr|april)$/, /^(mai|may)$/, /^(juin|june?|jun)$/, /^(juil|juillet|july?|jul)$/, /^(aout|august|aug)$/, /^(sept|sep|septembre|september)$/, /^(oct|octobre|october)$/, /^(nov|novembre|november)$/, /^(dec|decembre|december)$/];
const DAY = 86400000;
// Every day+month in the text, as UTC days. A year that is not printed is the next one to come,
// unless the date passed in the last 90 days: an old advert left up is likelier than one ten months early.
export function daysIn(text, now) {
  const t = fold(text); const out = []; const today = Math.floor(now / DAY) * DAY; const add = (d, m, y) => {
    if (m < 0 || m > 11 || d < 1 || d > 31) return; if (y) { y = y < 100 ? 2000 + y : y; const u = Date.UTC(y, m, d); if (new Date(u).getUTCDate() === d && y > 2005 && y < 2100) out.push(u); return; }
    const y0 = new Date(now).getUTCFullYear(); const best = [y0 - 1, y0, y0 + 1].map((q) => Date.UTC(q, m, d)).find((u) => u >= today - 90 * DAY); if (best != null && new Date(best).getUTCDate() === d) out.push(best);
  };
  for (const m of t.matchAll(/\b(\d{1,2})(?:er)?\s*(?:(?:au|to|-|→|et|&)\s*(\d{1,2})\s*)?([a-z]{3,9})\.?(?:\s*(20\d\d))?\b/g)) { const mo = MONTHS.findIndex((re) => re.test(m[3])); if (mo >= 0) { add(+m[1], mo, m[4] ? +m[4] : 0); if (m[2]) add(+m[2], mo, m[4] ? +m[4] : 0); } }
  for (const m of t.matchAll(/(?<![\d.,/])(\d{1,2})\/(\d{1,2})(?:\/(20\d\d|\d\d))?(?![\d/])(?!\s*(?:etoiles|pers))/g)) if (+m[2] !== 10 || m[3]) add(+m[1], +m[2] - 1, m[3] ? +m[3] : 0); // "7/10" is a score
  return [...new Set(out)].sort((a, b) => a - b);
}

// p: agency_packages row. -> { class, starts?, reason, confidence }
export function classifyOffer(p, now) {
  const own = `${p.title ?? ''} ${p.dates_text ?? ''}`; const t = fold(`${p.title ?? ''} ${p.evidence ?? ''}`); const say = (cls, reason, confidence, starts) => ({ class: cls, reason, confidence, ...(starts ? { starts: new Date(starts).toISOString().slice(0, 10) } : {}) });
  if (p.freshness === 'expired') return say('past', 'its own dates or year have passed', 0.9);
  if (/location de (voiture|vehicule)|nos voitures|aeroport .*\bda aller-retour|voiture a l.aeroport|recupere-t-on|car rental|location de voitures/.test(`${t} ${fold(p.agency)}`)) return say('car_hire', 'a hire car, not a trip', 0.9);
  if (p.price_basis === 'hotel_rate_unit_not_stated' || /\b\d{1,2}(?:[.,]\d)?\s?\/\s?10\b/.test(t) || /^l.hotel\b|^(ibis|sheraton|marriott|hilton|le zenith|ville)\b|\bhotel\b.*(situe|etoiles)|★|\bavis\b.*\bdes [\d ]+ ?da\b|\bda (la|\/) ?nuit|voyageurs 1 adulte|booking window|early booking|sejours? \(?1 nuit/.test(t)) return say('hotel_rate', 'a hotel price from a booking engine', 0.85);
  if (/omra|umrah|عمر[هة]|hadj|hajj/.test(t) || /Saudi/.test(p.country ?? '')) return say('pilgrimage', 'Omra or Hajj: listed with the agency, not as something to do', 0.9);
  if (/billet|vol (simple|aller)|flight only|aller simple/.test(t) && !/sejour|circuit|hotel/.test(t)) return say('ticket', 'a plane ticket', 0.8);
  const letters = (p.title ?? '').replace(/[^\p{L}]/gu, ''); if (letters.length < 6 || !p.destination && letters.length < 14) return say('unreadable', 'the text does not say what is being sold', 0.8);
  const today = Math.floor(now / DAY) * DAY; const days = daysIn(own, now); const next = days.find((d) => d >= today);
  if (days.length && next == null) return say('past', 'every date it prints has passed', 0.8);
  if (next != null && next - today > 180 * DAY && !/20\d\d/.test(own)) return say('stale', 'a date without a year, more than six months away: probably last season\'s', 0.6);
  if (next != null) return say(p.domestic ? 'dated_trip_algeria' : p.country ? 'dated_trip_abroad' : 'dated_trip_unknown', 'prints a departure date still to come', /20\d\d/.test(own) ? 0.8 : 0.6, next);
  if (p.freshness === 'possibly_stale') return say('stale', 'the page has not changed in a long time', 0.7);
  return say(p.domestic ? 'undated_trip_algeria' : p.country ? 'undated_trip_abroad' : 'undated_trip_unknown', 'a trip without a departure date: shows what the agency does, not something to join', 0.7);
}

// The place in Algeria a trip goes to, only when the advert's own title says so. A departure city,
// an airport or a hotel is not a destination.
export function tripTo(p, cls, destinationOf) {
  if (!/^(un)?dated_trip/.test(cls)) return null; const t = fold(p.title); if (/^depart\b|aeroport|\bvol\b|\bhotel\b/.test(t)) return null;
  const d = destinationOf(p.title); return d?.domestic && d.label && d.label !== 'Algeria' ? d.label : null;
}

// Where an agency's own evidence stands, and whether reading it again is worthwhile.
const TRIES = 3;
export function agencyState(a) { // { website_kind, status, attempts, phone, domain_shared }
  const tries = a.attempts ?? 0;
  if (a.status === 'ok') return { class: 'site_read', retry: 'no' };
  if (a.status === 'robots_disallow') return { class: 'site_refuses', retry: 'no' };
  if (a.status === 'dead_domain') return { class: 'site_gone', retry: tries < 2 ? 'once' : 'no' };
  if (['http_error', 'error'].includes(a.status)) return { class: 'site_failing', retry: tries < TRIES ? 'yes' : 'no' };
  if (a.website_kind === 'website') return { class: 'site_not_read', retry: 'yes' };
  if (a.website_kind) return { class: 'social_page_only', retry: 'no' };
  return { class: a.phone ? 'phone_only' : 'no_contact', retry: 'no' };
}
