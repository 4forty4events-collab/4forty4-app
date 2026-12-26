// What an item's own page says, in the words a visitor can read, and whether that is enough.
// Pure. This is the step between "found" and "could be shown".
//
// The rule behind all of it: the hidden data beside a page (JSON-LD) is filled in by software and
// is often a default; the visible words were written by somebody. So:
//   - a field is CORRECTED only from an explicit statement on the page (a labelled fact, a row in
//     its list of departures, "retour le 2 janvier"), and the words are kept as a quote;
//   - two statements that disagree are nobody's to choose between: a PROBLEM, a person decides;
//   - what the page doesn't say stays empty. A return date is never worked out from "4 jours".
import { fold, findDates, iso, monthOf, dayOf, WORD, DAYWORD, unescape, titleKey } from './listing.js';
import { townOf, placeIn, english } from './places.js';

const OTHERS = /^(autres? (evenements?|offres?|voyages?|departs?|spectacles?|sorties)|d'autres rendez-vous|vous aimerez|(evenements?|offres?|voyages?) similaires?|a decouvrir aussi|related|similar|you may also|more events|upcoming events|فعاليات اخرى|عروض اخرى)\b/;
export function linesOf(html) {
  const s = String(html ?? '').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|svg|noscript|template|nav|header|footer|form|select)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr|\/td|\/dt|\/dd|\/section|\/span|\/button|\/label|\/a)\b[^>]*>/gi, (m) => (/^<\/(span|a|label)/i.test(m) ? ' ' : '\n'));
  const all = unescape(s.replace(/<[^>]+>/g, ' ')).split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => /[\p{L}\p{N}]/u.test(l));
  const cut = all.findIndex((l, i) => i > 2 && l.length < 60 && OTHERS.test(fold(l))); return cut > 0 ? all.slice(0, cut) : all;
}

const LABELS = {
  dates: "dates?|dates? de l'evenement|periodes? de voyage|quand|start date|التاريخ", time: "heures?|horaires?|heure de debut|heure d'ouverture|opening hours|الساعة|التوقيت",
  place: 'lieux?|lieu principal|espace|salle|venue|pavilion|المكان|القاعة', price: "tarifs?|prix|entree|prix d'entree|price|السعر", organiser: 'organisateurs?|organisatrices?|organise par|organiser|organizer|organised by|المنظم', kind: 'genre|discipline|type',
  from: 'depart de', transport: 'transport', board: 'pension', duration: 'duree|duration', destination: 'destinations?',
};
const LABEL = Object.entries(LABELS).map(([k, v]) => [k, new RegExp(`^(?:[-•*\\d.]+\\s*)?(?:${v})\\s*:\\s*(.+)$`), new RegExp(`^(?:${v})\\s*:?$`)]);
function labelsOf(lines) {
  const out = {};
  lines.forEach((l, i) => { const f = fold(l); for (const [k, same, alone] of LABEL) {
    if (out[k]) continue;
    if (same.test(f)) out[k] = l.slice(l.indexOf(':') + 1).trim(); else if (l.length < 28 && alone.test(f) && lines[i + 1] && lines[i + 1].length < 140) out[k] = k === 'dates' ? lines.slice(i + 1, i + 7).filter((x, n) => n === 0 || findDates(x).length).join(' | ') : lines[i + 1];
  } });
  return out;
}

const YEAR = '(20\\d\\d)'; const D = '(\\d{1,2})(?:er)?'; const M = `(${WORD})\\.?`; const DAY = `(?:(?:${DAYWORD}|lun|mar|mer|jeu|ven|sam|dim)\\.?\\s+)?(?:le\\s+)?`; const TO = '\\s*(?:-+>?|\\u2192|au|to|الى)\\s*(?:le\\s+)?';
// The first time that day and month come round on or after a known start.
const after = (start, d, m, within = 45) => { const y = +start.slice(0, 4); const x = [iso(y, m, d), iso(y + 1, m, d)].find((v) => v && v >= start); return x && Date.parse(x) - Date.parse(start) <= within * 864e5 ? x : null; };
// Every return date the text gives for a trip that leaves on `start`: with or without its year.
export function returnsOf(text, start) {
  const s = fold(text); const out = new Set(); const add = (v) => { if (v && v > start) out.add(v); }; let m;
  const back = new RegExp(`(?:retour|return|العودة)[^|.\\d]{0,24}?${D}\\s*(?:/\\s*(\\d{1,2})(?:/(\\d{2,4}))?|\\s+${M})`, 'g');
  while ((m = back.exec(s))) add(after(start, m[1], m[2] ? +m[2] : monthOf(m[4])));
  const span = new RegExp(`(?<!\\d)${D}(?:\\s+${M})?(?:\\s+${YEAR})?${TO}${DAY}${D}\\s+${M}(?!\\s*\\d{1,2}[h:])`, 'g');
  while ((m = span.exec(s))) { const a = monthOf(m[2] ?? m[5]); if (+m[1] === +start.slice(8) && a === +start.slice(5, 7)) add(after(start, m[4], monthOf(m[5]))); }
  return [...out];
}

const MONEY = /(\d{1,3}(?:[ .,\u00a0\u202f]\d{3})+|\d{2,7})(?:[.,]00)?\s*\|?\s*(da|dzd|dinars?|دج)(?![a-z])/gi;
export const pricesIn = (t) => [...String(t ?? '').matchAll(MONEY)].map((m) => Number(m[1].replace(/\D/g, ''))).filter((n) => n >= 20);
const FREE = /(entree|acces|participation|activites?)\s+(est\s+)?(libre|gratuite?)|^gratuit|free (entry|admission)|الدخول (مجاني|حر)|دخول مجاني/;

// The page's own list of departures: [{ start, end, price }]. A return is never taken for a start.
const LIST = /(dates? de depart|prochains? departs?|upcoming departures|departure dates|periodes? de voyage|choisissez une date|dates disponibles|nos prochaines dates)/;
export function departuresOf(lines, { now }) {
  const at = lines.findIndex((l) => l.length < 60 && LIST.test(fold(l)) && !/\d/.test(l.replace(/\d+ dates/, ''))); if (at < 0) return [];
  const text = lines.slice(at + 1, at + 40).join(' | ').slice(0, 1400); const s = fold(text); const found = findDates(text).map((d) => ({ ...d, back: /(retour|return)[^|\d]{0,16}$/.test(s.slice(Math.max(0, d.at - 22), d.at)) }));
  const today = new Date(now + 3600e3).toISOString().slice(0, 10); const out = []; const firsts = found.filter((d) => !d.back);
  firsts.forEach((d, i) => { const until = firsts[i + 1]?.at ?? d.at + 160; const mine = text.slice(d.at, until); const back = found.find((x) => x.back && x.at > d.at && x.at < until);
    if (!out.some((o) => o.start === d.start)) out.push({ start: d.start, end: d.end ?? back?.start ?? null, price: pricesIn(mine)[0] ?? null }); });
  if (!out.length) for (const m of s.matchAll(new RegExp(`(?<!\\d)${D}\\s+${M}${TO}${DAY}${D}\\s+${M}`, 'g'))) { const start = after(today, m[1], monthOf(m[2]), 330); if (start) out.push({ start, end: after(start, m[3], monthOf(m[4])), price: null, inferred: true }); }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

// What happens on each day of a programme, so a show listed on its own can be recognised in it.
export function partsOf(lines) {
  const re = new RegExp(`^[-•*]?\\s*(?:${DAYWORD})?\\s*,?\\s*${D}\\s+${M}(?:\\s+${YEAR})?[^:]{0,24}?(?:\\d{1,2}[:h]\\d{0,2})?\\s*:\\s*(.{4,})$`); const out = [];
  for (const l of lines) for (const p of l.split(/\s+-\s+(?=\p{L}+ \d{1,2} )/u)) { const m = re.exec(fold(p)); if (m && m[3]) { const d = iso(m[3], monthOf(m[2]), m[1]); if (d) out.push({ date: d, text: p.slice(p.indexOf(':', p.search(/\d{4}/) + 4) + 1).trim().slice(0, 200) }); } }
  return out.slice(0, 60);
}

const TRIP = [/\d+ ?jours?\b[^a-z]{0,6}\d+ ?nuits?/, /par personne/, /depart(s)? (de|d'|depuis)/, /\bretour\b/, /(demi-|\b)pension|pension complete/, /hebergement|maison d'hotes?|bivouac/, /billet d'avion|\bvol\b|transport en bus|circuit|4x4|4×4/, /\bagence\b|travel|tours?\b|voyage organise/];
export const looksLikeTrip = (title, text) => { const s = fold(text); return TRIP.filter((r) => r.test(s)).length >= 4 && !/festival (national|international)|theatre regional|maison de la culture/.test(fold(title)); };
const SPECIALIST = [/chercheurs?|researchers?|باحث/, /universitaires?|enseignants?-chercheurs|doctorants?|اساتذه/, /communications? scientifiques?|appel a communications?|comite scientifique/, /professionnels (du|de la|des) (secteur|metier|filiere)|reserve aux professionnels|trade visitors/, /\bconferences? (et|,) |colloque|seminaire/];
const words = (t) => titleKey(t).split(' ').filter((w) => w.length > 3 && !/^(salle|maison|culture|theatre|centre|palais|bibliotheque|wilaya|galerie|cinema|complexe|regional|national|espace)$/.test(w));
// Are these the same hall? The town's name doesn't count; a bare "Théâtre régional" fits a longer
// name that contains it, and nothing else.
const shares = (a, b) => {
  const town = new Set([a, b].flatMap((t) => fold(placeIn(t)).split(/[^\p{L}]+/u))); const list = (t) => titleKey(t).split(' ').filter((w) => w.length > 3 && !town.has(w)); const own = (t) => words(t).filter((w) => !town.has(w));
  const x = own(a); const y = own(b); if (x.length && y.length) return x.some((w) => y.includes(w));
  const [bare, full] = x.length ? [list(b), list(a)] : [list(a), list(b)]; return bare.every((w) => full.includes(w));
};
const HALL = /salle|theatre|maison|centre|palais|galerie|cinema|bibliotheque|stade|hotel|musee|complexe|opera|villa|dar |parc|jardin|esplanade|place|auditorium|universite|دار|قاعة|مسرح|قصر/;

// "Bibliothèque Demouche Mohamed, Frenda, Tiaret" is in Frenda. Inside Algiers it stays Algiers.
export function townFrom(place) {
  const seg = String(place ?? '').replace(/\([^)]*\)/g, '').split(/,|\s-\s/).map((x) => x.replace(/^\s*(wilaya|commune|ville) (de |d')/i, '').trim()).filter(Boolean); if (seg.length < 2) return null;
  const last = placeIn(seg.at(-1)); if (!last) return null; if (last === 'Alger') return 'Algiers';
  const c = seg.at(-2); return seg.length > 2 && c.length >= 4 && c.length <= 24 && !/\d/.test(c) && !HALL.test(fold(c)) && !/\b(rue|avenue|route|bd|cite|quartier|boulevard|lot)\b/.test(fold(c)) && !PART_OF[fold(c)] ? english(placeIn(c) ?? c) : english(last);
}
const cased = (t) => { const l = t.replace(/[^\p{L}]/gu, ''); if (l.length < 5 || l !== l.toUpperCase() || l === l.toLowerCase()) return t; return t.toLowerCase().replace(/(^|[\s'’(-])(\p{L})(\p{L}*)/gu, (_, a, b, c) => (/^(de|du|des|le|la|les|et|au|aux|en|d|l)$/.test(b + c) && a.trim() === '' && a !== '' ? a + b + c : a + b.toUpperCase() + c)); };
// a race or a trail has a town and a course, not a hall
const RACE = /trail|marathon|\bcourse\b|\brun\b|\d ?km\b|sabak|سباق|ماراطون|randonnee|tournoi|championnat/;
// communes that people simply call by the name of the city they are part of
const PART_OF = { mansourah: 'Tlemcen', imama: 'Tlemcen', 'es senia': 'Oran', 'bir el djir': 'Oran', 'el bouni': 'Annaba', 'el khroub': 'Constantine', 'ali mendjeli': 'Constantine', 'ouled yaich': 'Blida' };
// The hall alone: no street, no bracket, no town at the end.
const hallIn = (t) => { const seg = t.replace(/\s*\(.*$/, '').split(','); const n = seg.findIndex((x, i) => i > 0 && (/^\s*(\d|rue|avenue|route|bd|boulevard|wilaya)/i.test(x) || fold(placeIn(x)) === fold(x).trim())); return (n > 0 ? seg.slice(0, n) : seg).join(',').trim(); };
const quote = (t) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 180) || null;

// Checks one found item against its own page.
//   -> { item, corrections: [{ field, from, to, why, quote }], problems: [codes], quotes, parts, other_dates, facts }
export function settle(found, html, { now = Date.now() } = {}) {
  const lines = linesOf(html); const text = lines.join(' | '); const s = fold(text); const L = labelsOf(lines); const x = { ...found }; const corrections = []; const problems = []; const quotes = {};
  const today = new Date(now + 3600e3).toISOString().slice(0, 10); const bad = (c) => { if (!problems.includes(c)) problems.push(c); };
  const fix = (field, to, why, q) => { if ((x[field] ?? null) === (to ?? null)) return; corrections.push({ field, from: x[field] ?? null, to: to ?? null, why, quote: quote(q) }); x[field] = to ?? null; };
  const near = (needle) => { const i = s.indexOf(fold(needle)); return i < 0 ? null : quote(text.slice(Math.max(0, i - 50), i + 110)); };
  const trip = looksLikeTrip(x.title, text) || x.trip === true; const stated = findDates(text, { now });

  // when
  let deps = trip ? departuresOf(lines, { now }) : [];
  if (deps.length) {
    let d = deps.find((o) => o.start === x.startDate);
    if (!d || d.start <= today) { // a return date read as a start, a date no longer offered, or a coach that has left
      const next = deps.find((o) => o.start > today && !(d && o.start === d.start));
      if (next) { fix('startDate', next.start, d ? 'that departure is over; next one on the page' : deps.some((o) => o.end === x.startDate) ? 'the return date had been read as the start' : 'date in the page’s list of departures', near(next.start) ?? L.dates); d = next; x.endDate = null; } else if (!d) bad('departure_not_listed');
    }
    if (d?.end) fix('endDate', d.end, 'return date given for this departure', L.dates);
    if (d?.price != null) fix('price', d.price, 'price given for this departure', `${d.start}: ${d.price} DA`);
    x.other_dates = deps.filter((o) => o.start > (d?.start ?? x.startDate)).map((o) => o.start).slice(0, 12);
    if (d && d.start <= today) bad('departed'); if (d) { x.currency = x.price != null ? 'DZD' : x.currency; deps = d; } else deps = null;
  }
  if (trip) {
    const nights = Number(/(\d+) ?nuits?|(\d+) nights?/.exec(s)?.slice(1).find(Boolean) ?? 0); const said = returnsOf(`${x.title} | ${text}`, x.startDate); const given = deps?.end ?? null;
    const all = new Set([...(given ? [given] : []), ...said]);
    if (all.size > 1 && !given) bad('two_return_dates'); else if (all.size) { const [end] = given ? [given] : [...all]; if (given && said.length && !said.includes(given)) bad('two_return_dates'); fix('endDate', end, 'return date in the page’s words', near('retour') ?? x.title); } else if (nights || x.endDate) { fix('endDate', null, 'the page gives no return date, only a length', L.duration); bad('return_unstated'); }
  } else {
    const spans = findDates(L.dates ?? '', { now }).filter((d) => !d.inferred); const named = L.dates && spans.length;
    if (named) {
      const hit = spans.find((d) => d.start === x.startDate); const keys = new Set(spans.map((d) => d.start));
      if (!hit && !spans.some((d) => d.start <= x.startDate && (d.end ?? d.start) >= x.startDate)) bad('date_conflict'); else if (hit && (hit.end ?? null) !== (x.endDate ?? null) && (hit.end || spans.length === 1)) fix('endDate', hit.end, 'dates stated on the page', L.dates);
      if (keys.size > 1 && !spans.some((d) => d.end) && !x.endDate) bad('two_dates');
    } else {
      const ends = [...new Set(stated.filter((d) => d.start === x.startDate && d.end).map((d) => d.end))]; const months = [...new Set(returnsOf(text, x.startDate))].filter((d) => !ends.includes(d));
      const e = ends.length === 1 ? ends[0] : null;
      if (ends.length > 1) bad('two_end_dates'); else if (e && x.endDate && e !== x.endDate) { fix('endDate', e, 'the organiser’s text ends on another day than the page’s data', near(fold(text).slice(stated.find((d) => d.end === e).at, stated.find((d) => d.end === e).at + 20))); bad('end_conflict'); } else if (e && !x.endDate) fix('endDate', e, 'dates stated on the page', x.title); else if (!e && x.endDate && months.length === 1 && months[0] !== x.endDate) bad('end_conflict');
    }
    x.parts = partsOf(lines);
  }
  const visible = stated.some((d) => d.start === x.startDate || (d.start < x.startDate && d.end >= x.startDate)) || new RegExp(`(?<!\\d)0?${+x.startDate.slice(8)}(?:er)?\\s*(?:/\\s*0?${+x.startDate.slice(5, 7)}(?!\\d)|\\s+(?:${WORD}))`).test(s);
  if (!visible) bad('date_not_visible'); quotes.date = quote(L.dates) ?? near(`${+x.startDate.slice(8)} `);
  for (const m of s.matchAll(new RegExp(`(${DAYWORD})\\s*,?\\s*(?:le\\s+)?${D}\\s+${M}\\s+${YEAR}`, 'g'))) { const d = iso(m[4], monthOf(m[3]), m[2]); if ((d === x.startDate || d === x.endDate) && new Date(d).getUTCDay() !== dayOf(m[1])) bad('weekday_mismatch'); }
  const ty = [...x.title.matchAll(/\b20\d\d\b/g)].map((m) => m[0]); const ys = [x.startDate, x.endDate].filter(Boolean).map((d) => d.slice(0, 4));
  if (ty.length && !ty.some((y) => ys.includes(y)) && !(trip && ty.some((y) => +y === +ys[0] + 1))) bad('year_conflict');
  const last = x.endDate ?? x.startDate; if (last < today) bad('over'); else if (last === today) bad('last_day'); // too late for anybody to plan it

  // at what time
  const hours = (t) => [...new Set([...fold(t).matchAll(/(?<!\d)([01]?\d|2[0-3])\s*[h:]\s*([0-5]\d)?(?!\d)/g)].map((m) => `${m[1].padStart(2, '0')}:${m[2] ?? '00'}`))];
  if (x.time && !x.endDate) { const h = hours(L.time); const show = [...s.matchAll(/(?:spectacle|concert|debut|coup d'envoi|ouverture du concert)\s*(?::|a)\s*((?:[01]?\d|2[0-3])\s*[h:]\s*(?:[0-5]\d)?)/g)].flatMap((m) => hours(m[1])); const say = h.length ? h : show; const every = [...new Set([...say, ...(x.stated && x.stated !== '00:00' ? [x.stated] : []), ...(x.otherTimes ?? [])])];
    if (say.length && !say.includes(x.time)) { fix('time', null, 'the page gives more than one start time', L.time); x.endTime = null; x.notes = [...(x.notes ?? []), `time_conflict:${every.join('/')}`]; } }
  if (x.time) quotes.time = quote(L.time) ?? near(x.time) ?? near(x.time.replace(':', 'h'));

  // where
  const at = L.place && !findDates(L.place).length ? L.place.replace(/\s*selon la fiche.*$/i, '') : null;
  if (!trip) {
    if (at && HALL.test(fold(at)) && x.venue && !shares(at, x.venue)) fix('venue', hallIn(at), 'hall named on the page', at); else if (!x.venue && at && HALL.test(fold(at))) fix('venue', hallIn(at), 'hall named on the page', at);
    // "… à 10:30 à la salle de cinéma El Assala": the text places the shows somewhere else than its organiser's own house
    const held = /(?:se (?:tient|tiennent|deroulent?|deroule)|\d{1,2}[:h]\d{2}|ont lieu|a lieu)\s+(?:a la|au|a l'|dans la|dans le)\s+((?:salle|theatre|cinema|palais|centre|stade|galerie|esplanade)[^.,|;:(]{4,60})/.exec(s);
    if (held && x.venue && !shares(held[1], x.venue) && !fold(at ?? '').includes(held[1].slice(0, 14))) { x.held = text.slice(s.indexOf(held[1]), s.indexOf(held[1]) + held[1].length).trim(); bad('venue_conflict'); }
    const town = townFrom(at) ?? townFrom(x.title); const known = english(townOf(x.address) ?? placeIn(x.venue) ?? placeIn(x.place));
    if (town) { x.town = town; if (known && known !== town) corrections.push({ field: 'city', from: known, to: town, why: 'town named on the page', quote: quote(at ?? x.title) }); }
    if (x.address && (/emplacement approximatif|approximate location/.test(s) || (town && townOf(x.address) && english(townOf(x.address)) !== town))) fix('address', null, 'the page calls its map position approximate, or the address is in another town', x.address);
    const flat = (t) => fold(t).replace(/[^\p{L}]/gu, ''); const w = x.town ?? known; if (x.venue && w && [flat(w), flat(w === 'Algiers' ? 'Alger' : w)].includes(flat(x.venue))) x.venue = null;
    if (!x.venue) { if (!RACE.test(fold(x.title))) bad('venue_unstated'); } else if (w && new RegExp(`(pres|proximite) de (la )?(ville )?([a-z]+ )?(de )?${fold(w)}`).test(s)) bad('town_approximate');
    if (w && new RegExp(`(pres|proximite) de (la )?(ville )?([a-z]+ )?(de )?${fold(w)}`).test(s)) bad('town_approximate');
  }
  quotes.place = quote(L.place) ?? (x.venue ? near(x.venue) : null);

  // for how much
  const money = pricesIn(text); const label = L.price && L.price.length < 200 ? L.price : null; const said = pricesIn(label); const day = +x.startDate.slice(8);
  if (/tarifs? (agences?|revendeurs?|b2b|nets?)|prix (agences?|revendeurs?)/.test(s)) bad('trade_rate');
  const overNewYear = x.startDate.slice(5, 7) === '12' && (x.endDate ?? '') > x.startDate.slice(0, 4); // away on New Year's Eve
  const extra = text.split(/\||\n/).filter((l) => /suppl|\+ ?\d|زيادة/.test(fold(l)) && pricesIn(l).length && (new RegExp(`(?<!\\d)0?${day}(?!\\d)`).test(l.replace(MONEY, ' ')) || (/reveillon|fin d'annee|nouvel an/.test(fold(l)) && overNewYear)));
  if (trip && extra.length && x.price != null && !(deps?.price != null && money.some((p) => p < deps.price && extra.some((l) => pricesIn(l).includes(deps.price - p))))) { bad('price_supplement'); quotes.price = quote(extra[0]); }
  if (!trip) {
    if (label && FREE.test(fold(label)) && !said.length) { fix('price', 0, 'free entry stated on the page', label); x.currency = 'DZD'; } else if (said.length) { fix('price', Math.min(...said), said.length > 1 ? 'lowest price stated on the page' : 'price stated on the page', label); x.currency = 'DZD'; } else if (x.price == null && !money.length && FREE.test(s)) { fix('price', 0, 'free entry stated on the page', near('gratuit') ?? near('libre')); x.currency = 'DZD'; }
  }
  if (x.price != null && x.price > 0 && x.currency === 'DZD' && !(!money.length && (x.evidence === 'structured' || pricesIn(x.snippet).includes(x.price))) && !money.includes(x.price) && !said.includes(x.price)) { fix('price', null, 'this price is not written anywhere on the page', null); x.currency = null; }
  if (x.price == null && !trip) x.currency = null;
  quotes.price ??= quote(label) ?? (x.price ? near(String(x.price)) ?? near(x.price.toLocaleString('fr-FR').replace(/\u202f/g, ' ')) : null);
  x.from_price = x.price > 0 && (new RegExp('a partir de').test(s) || new Set(money).size > 1);

  // what it is, and who puts it on
  const keys = titleKey(x.title).split(' ').filter((w) => w.length > 2); if (keys.length && keys.filter((w) => s.includes(w)).length / keys.length < 0.6) bad('title_not_on_page');
  if (SPECIALIST.filter((r) => r.test(s)).length >= 2 && !trip) x.specialist = true;
  if (/guichets? ferm|ventes? (terminee|close|cloturee)|inscriptions? (closes|fermees)/.test(s)) bad('sales_closed');
  if (L.organiser) { x.organisers = L.organiser.replace(/\s*[(,]\s*(sous|avec|en coordination|en partenariat).*$/i, '').replace(/[.;]\s*$/, '').trim().slice(0, 140); quotes.organiser = quote(L.organiser); }
  fix('title', cased(trip ? x.title.replace(new RegExp(`\\s*\\((?=[^)]*(?:${WORD}|janvier|février|décembre|août))[^)]*\\)\\s*$`, 'i'), '').trim() || x.title : x.title), 'dates or capitals removed from the title', x.title);
  x.trip = trip; const facts = { ...L, trip, edition: /(\d{1,2})\s*(?:e|eme|ere|er|th|rd|nd|st)\s+edition/.exec(s)?.[1] ?? null };
  return { item: x, corrections, problems, quotes, facts, text };
}
