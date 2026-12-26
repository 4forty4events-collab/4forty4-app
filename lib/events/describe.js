// A short French description made only of what the source page states, and the check that any
// description (ours or a person's) says nothing the page doesn't. Pure.
import { fold, WORD, monthOf } from './listing.js';

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const dateFr = (d, withYear = false) => `${+d.slice(8) === 1 ? '1er' : +d.slice(8)} ${MONTHS[+d.slice(5, 7) - 1]}${withYear ? ` ${d.slice(0, 4)}` : ''}`;
const money = (n) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} DA`;
const end = (t) => `${t.trim().replace(/[\s.;,:]+$/, '')}.`; const low = (t) => (/^\p{Lu}\p{Ll}/u.test(t) ? t[0].toLowerCase() + t.slice(1) : t); const cap = (t) => t[0].toUpperCase() + t.slice(1);
const from = (town) => (/^[aeiouyéèêâîh]/i.test(town) ? `d’${town}` : `de ${town}`);
const LATIN = /^[\s\p{Script=Latin}\p{N}\p{P}\p{S}]+$/u;

// facts: what facts.js read under the page's own labels; x: the settled item.
export function describe(x, facts = {}) {
  const f = Object.fromEntries(Object.entries(facts).map(([k, v]) => [k, typeof v === 'string' && LATIN.test(v) && v.length < 170 ? v : typeof v === 'string' ? null : v])); const out = [];
  if (x.trip) {
    const go = f.from && f.from.length < 30 && !/\d/.test(f.from) ? ` ${from(f.from)}` : ''; const by = /^(bus|avion|train|minibus)$/i.test(f.transport ?? '') ? ` en ${f.transport.toLowerCase()}` : '';
    if (x.startDate) out.push(`Départ${go}${by} le ${dateFr(x.startDate)}${x.endDate ? `, retour le ${dateFr(x.endDate)}` : ''}.`);
    const board = /pension|petit-d/i.test(f.board ?? '') && f.board.length < 40 ? `, ${f.board.toLowerCase()}` : '';
    if (x.price > 0) out.push(`${x.from_price ? 'À partir de ' : ''}${money(x.price)}${board}.`);
    if (x.other_dates?.length) out.push(`${x.other_dates.length > 1 ? 'Autres départs' : 'Autre départ'} le ${x.other_dates.slice(0, 3).map((d) => dateFr(d)).join(', le ')}.`);
    return out.length ? out.join(' ') : null;
  }
  const kind = f.kind && !/^(physique|autre)/i.test(f.kind) ? f.kind.replace(/\s+[-–]\s+/g, ' : ') : null; if (!kind && !f.time) return null; // a date and a hall are already on the page
  if (kind) out.push(end(cap(kind))); if (f.edition && +f.edition > 1) out.push(`${+f.edition}e édition.`);
  if (f.time && /\d/.test(f.time)) out.push(end(`Horaires : ${low(f.time)}`));
  if (x.price === 0) out.push('Entrée gratuite.'); else if (x.price > 0 && f.price) out.push(end(`Tarif : ${low(f.price).replace(/\bDZD\b/g, 'DA')}`));
  return out.join(' ').slice(0, 600) || null;
}

// Numbers, dates, times, prices, quoted titles and names in a description that the page doesn't
// have. Empty = supported. `extra` is what else is known from the item itself (its dates, town).
const SMALL = new Set('un une deux trois quatre cinq six sept huit neuf dix onze le la les des du de en et ou au aux par pour avec sans dans sur chaque jour jours depart retour autres autre dates lieu precis horaires billets entree gratuite acces libre ouvert ouverture jusqu programme soirees spectacles spectacle theatre concert concerts exposition ateliers atelier festival course journee vol nuits groupe tarif certaines des seances une'.split(' '));
export function unsupported(description, pageText, extra = []) {
  const page = fold(`${pageText} | ${extra.filter(Boolean).join(' | ')}`).replace(/[’']/g, "'"); const flat = page.replace(/[\s\u00a0\u202f.,'-]/g, ''); const d = String(description ?? ''); const s = fold(d).replace(/[’']/g, "'"); const bad = []; let rest = s;
  const take = (re, f) => { rest = rest.replace(re, (...m) => { if (!f(...m)) bad.push(m[0].trim()); return ' '; }); };
  const days = new Set([...page.matchAll(new RegExp(`(\\d{1,2})(?:er)?\\s*(?:${WORD})`, 'g'))].map((m) => m[0]));
  const hasDay = (n, w) => { const m = monthOf(w); return [...days].some((x) => +/^\d+/.exec(x)[0] === n && monthOf(x.replace(/^\d+(er)?\s*/, '')) === m) || new RegExp(`(?<!\\d)0?${n}\\s*(?:et|au|-|\\u2192)[^|]{0,30}(?:${WORD})`).test(page) || new RegExp(`(?<!\\d)0?${n}/0?${m}(?!\\d)|20\\d\\d-0?${m}-0?${n}(?!\\d)|(?:${WORD})\\.? 0?${n}(?!\\d)|(?<!\\d)0?${n} 0?${m} 20\\d\\d`).test(page); };
  take(/\d{1,3}(?:[ \u00a0\u202f]\d{3})+\s*(?:da|dzd)/g, (m) => flat.includes(m.replace(/\D/g, '')));
  take(/(\d{1,2})\s*h\s*(\d{2})?/g, (_, h, mi = '00') => new RegExp(`(?<!\\d)0?${+h}\\s*[h:]\\s*${mi === '00' ? '(?:00)?(?!\\d)' : mi}|(?<!\\d)${((+h + 11) % 12) + 1}:${mi} ?${+h >= 12 ? 'pm' : 'am'}`).test(page));
  take(new RegExp(`(\\d{1,2})(?:er)?\\s+(${WORD})(?![a-z])`, 'g'), (_, n, w) => hasDay(+n, w));
  take(/\d+(?:[.,]\d+)?/g, (m) => new RegExp(`(?<!\\d)0?${m.replace(/[.,]/, '[.,]')}`).test(page));
  for (const m of d.matchAll(/«\s*([^»]+?)\s*»/g)) if (!flat.includes(fold(m[1]).replace(/[\s'’.,-]/g, ''))) bad.push(m[1]);
  for (const m of d.replace(/«[^»]*»/g, ' ').matchAll(/(?<![.!?:]\s)(?<!^)(?<=[\s(’'])\p{Lu}[\p{L}’'-]{3,}/gu)) { const w = fold(m[0]).replace(/[’']/g, "'"); if (!SMALL.has(w) && !page.includes(w)) bad.push(m[0]); }
  return [...new Set(bad)];
}
