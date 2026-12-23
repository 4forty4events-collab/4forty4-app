// Travel-agency intelligence from the text the agencies publish (stored pages, PDFs, OCR of
// adverts): package details around each priced offer. Only what the text says.
import { tx } from './db.mjs';
import { factsFrom } from './extract.mjs';
import { groupOf } from './categories.mjs';

export const DOMESTIC = /\b(oran|tlemcen|constantine|annaba|b[ée]ja[iï]a|gharda[iï]a|timimoun|djanet|tamanrasset|taghit|tizi.?ouzou|jijel|biskra|bou.?sa[aâ]da|el.?oued|s[ée]tif|tipaza|cherchell|skikda|mostaganem|b[ée]ni.?abb[eè]s|illizi|adrar|b[ée]char|bouira|batna|m.?sila|tiaret|blida|chr[ée]a|tikjda|hoggar|tassili|sahara|sud alg[ée]rien|kabylie)\b/i;
const DETAILS = [
  ['duration', /\b(\d{1,2})\s*(jours?|nuits?|days?|nights?|ليال[يٍ]?|أيام)\b/i],
  ['departure', /(au )?d[ée]part (d['e]\s*|de\s+)?(alger|oran|constantine|annaba|s[ée]tif|tlemcen)\b/i],
  ['transport', /\b(vol (direct|aller.?retour|r[ée]gulier|charter)|billets? d.avion|air alg[ée]rie|turkish airlines|tunisair|bus|autocar|car climatis[ée]|transferts?|train|bateau|ferry|navette)\b/i],
  ['board', /\b(pension compl[èe]te|demi.?pension|all.?inclusive|tout compris|petit.?d[ée]jeuner|logement seul|lpd|dp\b|pc\b)\b/i],
  ['hotel_stars', /\b(h[ôo]tel\s*)?([2-5])\s*(\*|étoiles|etoiles|stars)/i],
  ['inclusion', /(le prix comprend|prix inclut|inclus\s*:|comprend\s*:|ce prix comprend|services inclus)[^.\n]{0,160}/i],
  ['exclusion', /(ne comprend pas|non inclus|le prix ne comprend pas|exclus\s*:)[^.\n]{0,160}/i],
  ['visa', /\b(visa (inclus|offert|non inclus|[ée]lectronique|en sus)|sans visa)\b/i],
];

export function packageDetails(context) {
  const out = [];
  for (const [kind, re] of DETAILS) { const m = context.match(re); if (m) out.push({ kind, value: m[0].trim().slice(0, 160) }); }
  return out;
}

export function agencyIntel(db, { log = console.log } = {}) {
  const agencies = db.prepare('select place_id, name, category from places').all().filter((p) => groupOf(p.category) === 'agency');
  const ids = new Set(agencies.map((a) => a.place_id));
  const texts = new Map();
  for (const g of db.prepare("select place_id, url, text from pages where text is not null and text != ''").all()) if (ids.has(g.place_id)) (texts.get(g.place_id) ?? texts.set(g.place_id, []).get(g.place_id)).push(g);
  const insX = db.prepare('insert or ignore into extracted(place_id, source_kind, source_ref, kind, value, price_value, currency, context, confidence) values (?,?,?,?,?,?,?,?,?)');
  const st = { agencies: agencies.length, withPages: texts.size, packages: 0, details: 0, domestic: 0, international: 0, withInclusions: 0 };
  const scope = new Map();
  tx(db, () => {
    db.exec("delete from extracted where source_kind = 'page'");
    for (const [pid, pages] of texts) {
      for (const g of pages) {
        const lines = g.text.split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
        const { facts } = factsFrom(lines);
        for (const f of facts.filter((x) => ['package', 'destination'].includes(x.kind))) {
          insX.run(pid, 'page', g.url, f.kind, f.value, f.price_value ?? null, f.currency ?? null, f.context ?? null, f.confidence);
          if (f.kind === 'package') {
            st.packages++;
            for (const d of packageDetails(f.context ?? '')) { insX.run(pid, 'page', g.url, `pkg_${d.kind}`, `${f.value.slice(0, 60)} :: ${d.value}`, f.price_value, f.currency, f.context, 0.6); st.details++; if (d.kind === 'inclusion') st.withInclusions++; }
          }
          if (f.kind === 'destination') { const s = scope.get(pid) ?? { dom: 0, intl: 0 }; DOMESTIC.test(f.value) ? s.dom++ : s.intl++; scope.set(pid, s); }
        }
      }
    }
  });
  for (const s of scope.values()) { if (s.dom) st.domestic++; if (s.intl) st.international++; }
  log(`agencies: ${JSON.stringify(st)}`);
  return st;
}
