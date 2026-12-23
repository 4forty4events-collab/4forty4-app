// Travel packages, consolidated from agency_offers (website, PDF and image OCR rows).
//   - keeps only travel packages (not gym sessions, car-rental fees, menus on agency sites);
//   - reads the destination from the title and its surroundings (French, English, Arabic);
//   - reads the price basis printed next to the price (per person, double room, single, child,
//     infant, "from"), and a struck-through price followed by the sale price;
//   - merges the same package seen on several pages or sources, keeping every source URL;
//   - never invents: a package with no readable destination keeps destination null.
// Rebuilds the local agency_packages table; changes nothing else.
import { tx } from './db.mjs';
import { MIN_PACKAGE_DZD, latestDate } from './extract.mjs';

const TRIP = /voyage|s[ée]jour|circuit|excursion|croisi[èe]re|omra|umrah|hadj|hajj|vol\s*\+|nuit[ée]?s?\b|nights?\b|tour\b|travel|holiday|vacances|طيران|رحلة|رحلات|عمرة|عمره|حج|سياحة|فندق|ليال/i;
const NOT_TRIP = /^visa\b|\bvisa (pour|for|de|d')|location de (voiture|v[ée]hicule)|livraison|kilom[èe]tr|carburant|s[ée]ances?|abonnement|cours\b|coaching|menu|pizza|plat\b|visa seul|frais de visa|assurance seule|billet seul/i;

// destination -> [label, country, domestic]
const PLACES = [
  [/istanbul|اسطنبول|إسطنبول|stamboul|bosphore/i, 'Istanbul', 'Turkey'], [/antalya|انطاليا|أنطاليا/i, 'Antalya', 'Turkey'], [/bodrum|cappadoce|izmir|trabzon|bursa/i, null, 'Turkey'], [/turquie|turkey|تركيا/i, null, 'Turkey'],
  [/hammamet|الحمامات/i, 'Hammamet', 'Tunisia'], [/sousse|سوسة/i, 'Sousse', 'Tunisia'], [/djerba|جربة/i, 'Djerba', 'Tunisia'], [/tabarka|طبرقة/i, 'Tabarka', 'Tunisia'], [/monastir|mahdia|nabeul|tozeur|ain draham/i, null, 'Tunisia'], [/tunisie|tunisia|تونس/i, null, 'Tunisia'],
  [/sharm|شرم/i, 'Sharm El Sheikh', 'Egypt'], [/hurghada|الغردقة/i, 'Hurghada', 'Egypt'], [/le caire|cairo|القاهرة/i, 'Cairo', 'Egypt'], [/[ée]gypte|egypt|مصر/i, null, 'Egypt'],
  [/duba[iï]|دبي/i, 'Dubai', 'United Arab Emirates'], [/abu dhabi|أبوظبي|ابوظبي/i, 'Abu Dhabi', 'United Arab Emirates'],
  [/omra|umrah|عمرة|عمره/i, 'Umrah (Mecca and Medina)', 'Saudi Arabia'], [/hadj|hajj|\bحج\b/i, 'Hajj', 'Saudi Arabia'],
  [/malaisie|malaysia|ماليزيا|kuala/i, null, 'Malaysia'], [/tha[iï]lande|thailand|تايلاند|bangkok|phuket|pattaya/i, null, 'Thailand'], [/bali|indon[ée]sie|indonesia|اندونيسيا|إندونيسيا/i, null, 'Indonesia'],
  [/zanzibar|زنجبار/i, 'Zanzibar', 'Tanzania'], [/maldives|المالديف/i, null, 'Maldives'], [/maurice|mauritius/i, null, 'Mauritius'], [/seychelles/i, null, 'Seychelles'],
  [/bakou|baku|azerba[iï]djan|أذربيجان|اذربيجان/i, null, 'Azerbaijan'], [/g[ée]orgie|georgia|tbilis/i, null, 'Georgia'], [/ouzb[ée]kistan|uzbekistan|samarcande/i, null, 'Uzbekistan'],
  [/moscou|moscow|russie|russia|موسكو|روسيا|saint.p[ée]tersbourg/i, null, 'Russia'], [/jordanie|jordan|الأردن|petra/i, null, 'Jordan'], [/liban|lebanon|beyrouth|لبنان/i, null, 'Lebanon'],
  [/maroc|morocco|المغرب|marrakech|agadir|tanger/i, null, 'Morocco'], [/espagne|spain|barcelone|madrid|إسبانيا/i, null, 'Spain'], [/italie|italy|rome|milan|venise/i, null, 'Italy'], [/france|paris|فرنسا/i, null, 'France'],
  [/portugal|lisbonne|porto\b/i, null, 'Portugal'], [/gr[èe]ce|greece|ath[èe]nes|santorin/i, null, 'Greece'], [/allemagne|germany|berlin|munich/i, null, 'Germany'], [/londres|london|royaume.uni|angleterre/i, null, 'United Kingdom'], [/pays.bas|amsterdam/i, null, 'Netherlands'], [/suisse|switzerland|gen[èe]ve|zurich/i, null, 'Switzerland'], [/autriche|vienne\b/i, null, 'Austria'], [/prague|tch[èe]que/i, null, 'Czechia'], [/budapest|hongrie/i, null, 'Hungary'], [/qatar|doha|الدوحة|قطر/i, null, 'Qatar'], [/oman\b|mascate|muscat/i, null, 'Oman'], [/s[ée]n[ée]gal|dakar/i, null, 'Senegal'], [/mexique|mexico|cuba|br[ée]sil|brazil|argentine/i, null, 'Latin America'], [/new york|[ée]tats.unis|usa\b|canada|montr[ée]al/i, null, 'North America'],
  [/chine|china|الصين/i, null, 'China'], [/japon|japan/i, null, 'Japan'], [/cor[ée]e|korea/i, null, 'South Korea'], [/vietnam/i, null, 'Vietnam'], [/sri lanka/i, null, 'Sri Lanka'], [/kenya|tanzanie|tanzania/i, null, 'Kenya/Tanzania'],
  [/djanet|جانت/i, 'Djanet', 'Algeria'], [/tamanrasset|تمنراست|hoggar|assekrem/i, 'Tamanrasset', 'Algeria'], [/taghit|تاغيت/i, 'Taghit', 'Algeria'], [/timimoun|تيميمون/i, 'Timimoun', 'Algeria'],
  [/gharda[iï]a|غرداية|m.zab/i, 'Ghardaïa', 'Algeria'], [/biskra|بسكرة/i, 'Biskra', 'Algeria'], [/b[ée]ja[iï]a|bejaia|بجاية/i, 'Béjaïa', 'Algeria'], [/jijel|جيجل/i, 'Jijel', 'Algeria'],
  [/oran\b|وهران/i, 'Oran', 'Algeria'], [/constantine|قسنطينة/i, 'Constantine', 'Algeria'], [/tlemcen|تلمسان/i, 'Tlemcen', 'Algeria'], [/el oued|الوادي/i, 'El Oued', 'Algeria'], [/b[ée]char|بشار/i, 'Béchar', 'Algeria'],
  [/sahara|d[ée]sert|الصحراء/i, 'Sahara', 'Algeria'], [/tipaza|تيبازة|cherchell/i, 'Tipaza', 'Algeria'], [/annaba|عنابة/i, 'Annaba', 'Algeria'], [/tikjda|chr[ée]a|الشريعة/i, null, 'Algeria'],
];
export function destinationOf(text) {
  if (!text) return null;
  for (const [re, label, country] of PLACES) if (re.test(text)) return { label: label ?? country, country, domestic: country === 'Algeria' };
  return null;
}

// What the printed price is for, read from the words around it.
export function priceBasis(segment) {
  const s = (segment ?? '').toLowerCase();
  if (/b[ée]b[ée]|infant|رضيع|moins de 2/.test(s)) return 'infant';
  if (/enfant|child|kid|طفل|أطفال/.test(s)) return 'child';
  if (/single|individuel|فردية/.test(s)) return 'single_room';
  if (/triple/.test(s) && /double/.test(s)) return 'per_person_double_or_triple';
  if (/double|chambre de 2|ثنائية/.test(s)) return 'per_person_double';
  if (/triple|ثلاثية/.test(s)) return 'per_person_triple';
  if (/quadruple|رباعية/.test(s)) return 'per_person_quadruple';
  if (/par personne|\/ ?pers|per person|pp\b|للشخص|للفرد/.test(s)) return 'per_person';
  if (/couple|pour 2|deux personnes/.test(s)) return 'per_couple';
  return null;
}
const FROM = /[àa] partir de|d[èe]s\b|from\b|starting|ابتداء|ابتداءً|انطلاقا/i;

// "250.000 DA 210.000 DA · -24%": the first is the struck-through price, the second the sale price.
export function salePrice(snippet, priceText) {
  if (!snippet || !priceText) return null;
  const esc = priceText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = snippet.match(new RegExp(`${esc}\\s+(\\d{1,3}(?:[ .\\u00a0]\\d{3})+|\\d{4,7})\\s*(?:DA|DZD|da|دج)\\b[^·]{0,6}·?\\s*-\\s?\\d{1,2}\\s?%`));
  if (!m) return null;
  const v = Number(m[1].replace(/[ . ]/g, ''));
  return Number.isFinite(v) && v > 0 ? v : null;
}

const fix = (s) => (s ?? '').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
const FRESH_RANK = { published: 0, possibly_stale: 1, last_year: 2, undated_advert: 3, undated_document: 3, dynamic_price: 4, expired: 5, year_not_price: 9 };

export function buildPackages(db, { log = console.log } = {}) {
  db.exec(`create table if not exists agency_packages (
    id integer primary key, place_id text not null, agency text, destination text, country text, domestic integer,
    title text, price_dzd real, price_was_dzd real, price_basis text, price_from integer, dates_text text, freshness text,
    sources text, urls text, mentions integer, evidence text, built_at text)`);
  const kindOf = new Map(db.prepare('select subject, purday_kind from verification').all().map((r) => [r.subject.replace(/^place:/, ''), r.purday_kind]));
  const names = new Map(db.prepare('select place_id, name from places').all().map((r) => [r.place_id, r.name]));
  const rows = db.prepare("select * from agency_offers where kind != 'year_not_price'").all();
  const st = { offers: rows.length, notTravel: 0, belowMinimum: 0, sale: 0, withBasis: 0, withDestination: 0, packages: 0, agencies: 0, current: 0, domestic: 0 };
  const groups = new Map();
  for (const r of rows) {
    const title = fix(r.title); const snippet = fix(r.snippet);
    const seg = snippet.split(' · ').find((x) => r.price_text && x.includes(r.price_text)) ?? title;
    const isAgency = kindOf.get(r.place_id) === 'agency';
    const text = `${title} ${seg}`;
    if (/["{}]\s*:|":"|\bnull\b,/.test(title)) { st.junk = (st.junk ?? 0) + 1; continue; } // booking-engine JSON, not a readable offer
    if (NOT_TRIP.test(seg) || NOT_TRIP.test(title) || (!isAgency && !TRIP.test(`${title} ${snippet}`))) { st.notTravel++; continue; }
    const hotelRate = /\b\d{1,2}(?:[.,]\d)?\s?\/\s?10\b/.test(title); // "Hammamet 7.7 /10": a booking-site hotel rate, unit not printed
    let price = r.price_value; let was = null;
    const sale = r.currency === 'DZD' ? salePrice(snippet, r.price_text) : null;
    if (sale && sale < price) { was = price; price = sale; st.sale++; }
    if (r.currency === 'DZD' && price < MIN_PACKAGE_DZD) { st.belowMinimum++; continue; }
    let path = ''; try { path = decodeURIComponent(new URL(r.url).pathname).replace(/[-_/]/g, ' '); } catch { /* bad url */ }
    const dest = destinationOf(title) ?? destinationOf(seg) ?? destinationOf(r.destination) ?? destinationOf(path) ?? destinationOf(snippet);
    const basis = hotelRate ? 'hotel_rate_unit_not_stated' : priceBasis(seg) ?? priceBasis(title);
    // Departure dates printed in the offer itself, all past -> expired, whatever the page freshness said.
    const ld = latestDate(`${title} ${seg}`); const today = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
    const kind = ld && ld.getTime() < today ? 'expired' : r.kind; if (kind !== r.kind) st.expiredByDate = (st.expiredByDate ?? 0) + 1;
    if (basis) st.withBasis++; if (dest) st.withDestination++;
    const key = `${r.place_id}|${dest?.label ?? title.slice(0, 40).toLowerCase()}|${Math.round(price)}|${basis ?? ''}`;
    const g = groups.get(key) ?? { r, title, dest, price, was, basis, from: FROM.test(seg) || FROM.test(title), dates: r.dates_text, fresh: kind, sources: new Set(), urls: new Set(), n: 0, snippet: seg };
    g.n++; g.sources.add(r.source ?? 'website'); g.urls.add(r.url);
    if ((FRESH_RANK[kind] ?? 6) < (FRESH_RANK[g.fresh] ?? 6)) g.fresh = kind;
    g.dates = g.dates ?? r.dates_text; groups.set(key, g);
  }
  const ins = db.prepare(`insert into agency_packages(place_id, agency, destination, country, domestic, title, price_dzd, price_was_dzd, price_basis, price_from, dates_text, freshness, sources, urls, mentions, evidence, built_at)
    values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'))`);
  const agencies = new Set();
  tx(db, () => {
    db.exec('delete from agency_packages');
    for (const g of groups.values()) {
      ins.run(g.r.place_id, names.get(g.r.place_id) ?? null, g.dest?.label ?? null, g.dest?.country ?? null, g.dest ? (g.dest.domestic ? 1 : 0) : null, g.title.slice(0, 200),
        g.r.currency === 'DZD' ? g.price : null, g.was, g.basis, g.from ? 1 : 0, g.dates, g.fresh, [...g.sources].join(','), JSON.stringify([...g.urls]), g.n, g.snippet.slice(0, 300));
      st.packages++; agencies.add(g.r.place_id); if (g.fresh === 'published') st.current++; if (g.dest?.domestic) st.domestic++;
    }
  });
  st.agencies = agencies.size;
  log(`packages: ${JSON.stringify(st)}`);
  return st;
}
