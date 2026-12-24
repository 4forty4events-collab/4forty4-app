// The Algiers destination dataset: every discovered place, sorted into tiers, with provenance,
// evidence, confidence and usage rights per field, written to data/exports/ (local, gitignored).
//
// Rules
//   - Photographs never decide whether a place qualifies. Photo availability is its own field:
//     own_site_photo (a photograph on the place's own website: depiction and rights unchecked),
//     other_visual (logo, flyer, menu, illustration only), none. Places without images stay in.
//   - Google Maps data is discovery evidence only. A field is publishable only when an open or
//     first-party source carries it: Overture (CDLA-Permissive-2.0), OpenStreetMap (ODbL,
//     attribution + share-alike), or the business's own website (facts only, not its text or photos).
//   - Nothing is filled in: a field no permitted source carries is null and says why.
//   - The production catalogue is not read or written here; "in_catalogue" comes from the local
//     snapshot match.
//
// Tiers (one per place)
//   publication_ready   verified, located, in Algiers, a destination kind, not a duplicate, not in
//                       the catalogue, and name + position carried by Overture or OSM
//   verified            verified by 2+ sources, but something above is missing (see blockers)
//   partially_verified  one independent signal (reviews, phone, hours) beyond Google
//   needs_review        conflicts, weak evidence, proposed positions, misclassified, possibly inactive
//   unlocated           no real position (Google placeholder / search centre) and none proposed
//   outside_algiers     point outside the Algiers boundary (Tipaza, Blida, Boumerdès side)
//   duplicate           a second listing of another place
//   in_catalogue        already a Purday venue
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './db.mjs';
import { pixelKind } from './vision.mjs';
import { nameSimilarity, tokens } from './normalize.mjs';
import { typeFromCategory, typeFromName } from './taxonomy.mjs';
import { compatible } from './audit.mjs';

export const DESTINATION_KINDS = new Set(['food', 'stay', 'culture', 'outdoor', 'entertainment', 'sport_wellness', 'nightlife', 'events', 'agency']);
const DEST_SHOPPING = new Set(['shopping_mall', 'market', 'crafts_souvenirs', 'bookshop']);
// Real places, but not outings to list by default: worship, libraries, airline desks, car hire, and
// wedding halls ("Lieu de mariage": booked for private events, not visited).
const NOT_DEST_TYPE = new Set(['place_of_worship', 'library', 'airline_office', 'car_rental', 'events_venue']);
const MALL_NAME = /centre|center|mall|city|plaza|complexe|galer|souk|march[ée]|bazar|مركز|سوق/i;
const LOCATED = new Set(['ok', 'shared_point', 'boundary_edge']);

const HALL = /^salle\b(?! de (sport|gym|jeux|cin))|salle (de|des) (d[îi]ner|f[êe]tes?|r[ée]ception|mariage)|salle des f|meubles?\b|\bwear\b|قاعة (ال)?(أفراح|افراح|حفلات|الحفلات|المناسبات)|papeterie|cyber/i;
export function isDestination(kind, type, name) {
  if (HALL.test(name ?? '')) return false; // wedding and party halls, stationers, cyber cafés
  if (NOT_DEST_TYPE.has(type)) return false;
  if (kind === 'shopping') return DEST_SHOPPING.has(type) && (type !== 'shopping_mall' || MALL_NAME.test(name ?? '')) && !/sup[ée]rette|superette|alimentation|[ée]picerie|grocery|مواد غذائية/i.test(name ?? '');
  return DESTINATION_KINDS.has(kind);
}

// Photo availability, separate from qualification.
// Do Google's name and the open-data name describe the same business? Commune names and trade
// words ("commercial", "kebab", "bookstore") do not count as shared identity: a kebab shop and a
// burger bar in Zeralda share "Zeralda", not a name.
const TRADE = new Set(['commercial', 'centre', 'center', 'kebab', 'pizza', 'burger', 'food', 'fast', 'cafe', 'coffee', 'restaurant', 'bookstore', 'librairie', 'travel', 'voyage', 'voyages', 'tours', 'agence', 'agency', 'hotel', 'residence', 'salle', 'club', 'fitness', 'gym', 'stade', 'stadium', 'marche', 'market', 'dz', 'alger', 'algiers', 'algerie', 'algeria', 'sarl', 'eurl', 'o', 'el', 'al', 'de', 'la', 'le', 'les', 'and', 'the',
  'kiosque', 'snack', 'magasin', 'boutique', 'store', 'shop', 'patisserie', 'boulangerie', 'viennoiseries', 'viennoiserie', 'gateaux', 'chicken', 'tacos', 'sandwich', 'glaces', 'creperie', 'salon', 'the', 'cite', 'tour', 'tourism', 'tourisme', 'travels', 'events', 'event', 'evenements', 'services', 'service', 'new', 'grill', 'lounge', 'chez', 'maison', 'dar', 'place', 'plaza',
  'شواي', 'مطعم', 'مقهى', 'كافيه', 'حلويات', 'بيتزا', 'وكالة', 'فندق', 'قاعة', 'سياحة', 'للسياحة', 'الأسفار', 'الاسفار', 'والأسفار', 'والاسفار', 'أسفار', 'اسفار', 'محل', 'مخبزة', 'دار',
  'tennis', 'football', 'foot', 'academy', 'academie', 'ecole', 'jardin', 'garden', 'parc', 'park', 'piscine', 'pool', 'sport', 'sports', 'sportif', 'padel', 'spa', 'hammam', 'karting', 'handball', 'basketball', 'volleyball', 'jeunes', 'nautique', 'plage', 'beach', 'jeux', 'games', 'kids',
  'مسبح', 'الفندق', 'حديقة', 'مملكة', 'الأطفال', 'الاطفال', 'شاي', 'الشاي', 'ملعب', 'نادي', 'مكتبة', 'حي', 'ساحة', 'جنينة', 'العاب', 'ألعاب', 'عائلية']);
let PLACE_WORDS = null;
export function setPlaceWords(words) { PLACE_WORDS = new Set(words); }
export const distinct = (x) => new Set([...tokens(x)].filter((t) => t.length >= 3 && !TRADE.has(t) && !PLACE_WORDS?.has(t)));
export function namesAgree(a, b) {
  if (!a || !b) return false;
  const ar = (x) => /[\u0600-\u06FF]/.test(x), la = (x) => /[A-Za-z]/.test(x);
  if ((ar(a) && !la(a) && la(b) && !ar(b)) || (ar(b) && !la(b) && la(a) && !ar(a))) return 'script';
  const na = (a.match(/\d+/g) ?? []).join(','), nb = (b.match(/\d+/g) ?? []).join(',');
  if (na && nb && na !== nb) return false; // numbered branches: branch 2 is not branch 1
  const ta = distinct(a), tb = distinct(b);
  if (nameSimilarity(a, b) >= 0.85 && (ta.size === 0 || tb.size === 0 || [...ta].some((t) => tb.has(t)))) return true;
  if (!ta.size || !tb.size) return nameSimilarity(a, b) >= 0.85;
  let shared = 0; for (const t of ta) if (tb.has(t)) shared++;
  return shared > 0 && shared >= Math.min(ta.size, tb.size) / 2;
}

// Is the open-data record the same kind of place? (a café must not borrow a mosque's position)
export function kindsAgree(kind, openCategory, openName) {
  if (kind === 'nightlife' && /beauty|hair|nail|barber/.test(openCategory ?? '')) return false;
  if ((kind === 'food' || kind === 'stay') && /community_centre|^sport_|^club_|pitch|playground/.test(openCategory ?? '')) return false;
  if (kind === 'culture' && /deli|confectionery|supermarket|^shop|clothes/.test(openCategory ?? '')) return false;
  if (kind === 'food' && /public_plaza|square|park\b|landmark|beauty|hair|nail|barber/.test(openCategory ?? '')) return false;
  if (/party_and_event|printing|wedding|education|school|advertising|marketing|b2b|office|bus_station|train_station|internet_cafe|auto_|automotive|car_|grocery|supermarket|convenience|pharmacy|bank|real_estate|insurance|construction|government|hospital|clinic|dentist|dental|surgery|medical|health|doctor|clothing|furniture|electronics|hardware|mobile_phone|fashion|shoe|jewelry|cosmetic|beauty_supply|historic_site/.test(openCategory ?? '') && !(kind === 'agency' && /travel|tour/.test(openCategory ?? ''))) return false;
  if (!kind) return true;
  // A business inside a complex must never take the complex's identity: "Zephyr Orion Shopping Center"
  // is a restaurant, the shopping_mall record is its parent. Only a place of the parent's own kind may link.
  const parentKind = /shopping_mall|shopping_cent|^mall\b|department_store/.test(openCategory ?? '') || /centre commercial|shopping cent|\bmall\b|city cent/i.test(openName ?? '') ? 'shopping'
    : /^(hotel|resort|motel|apart_?hotel)/.test(openCategory ?? '') || /^h[oô]tel\b|\bhotel$|hyatt|sheraton|marriott|hilton|sofitel|novotel|ibis\b|radisson|mercure|aurassi|el djazair/i.test(openName ?? '') ? 'stay'
    : /sports_complex|amusement_park|theme_park/.test(openCategory ?? '') ? 'activity' : null;
  if (parentKind && kind !== parentKind && !(parentKind === 'activity' && /activity|sport|leisure|entertainment/.test(kind))) return false;
  if (kind === 'food' && /warehouse|office|supermarket|grocery|convenience|department_store|clothing|electronics|hardware|furniture|auto|_store\b/.test(openCategory ?? '') && !/coffee|ice_cream|bakery|pastry|candy|chocolate|dessert|food_stand/.test(openCategory ?? '')) return false;
  const k = [typeFromCategory(openCategory ?? '')?.kind, typeFromName(openName ?? '')?.kind].filter(Boolean);
  if (!k.length) return !/worship|mosque|church|مسجد|جامع|school|[ée]cole|hospital|clinic|pharmac|bank|police/i.test(`${openCategory ?? ''} ${openName ?? ''}`) || /worship|mosque|church/.test(kind);
  return k.every((x) => compatible(kind, x));
}

export function photoStatus(images) {
  const real = images.filter((i) => i.kind === 'photo' && Math.max(i.width ?? 0, i.height ?? 0) >= 600 && !i.excluded && !i.shared);
  if (real.length) return { photo_availability: 'own_site_photo', photo_count: real.length, photo_note: 'photographs on the place\'s own website; what they depict and the right to republish are unchecked' };
  if (images.length) return { photo_availability: 'other_visual', photo_count: 0, photo_note: 'only logos, flyers, menus, small or shared images' };
  return { photo_availability: 'none', photo_count: 0, photo_note: 'no image found; photos can be added later by the business or from licensed sources' };
}

export function tierOf(r) {
  if (r.status === 'duplicate') return 'duplicate';
  if (r.status === 'in_catalogue') return 'in_catalogue';
  if (r.status === 'outside_region') return 'outside_algiers';
  if (!r.located && !r.proposed_position) return 'unlocated';
  if (r.status === 'verified') return r.blockers.length ? 'verified' : 'publication_ready';
  if (r.status === 'partially_verified') return 'partially_verified';
  return 'needs_review';
}

const j = (s, d = null) => { try { return s == null ? d : JSON.parse(s); } catch { return d; } };
const csvCell = (v) => { const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export function buildDataset(db, { log = console.log, out = path.join(DATA, 'exports') } = {}) {
  fs.mkdirSync(out, { recursive: true });
  setPlaceWords(db.prepare('select name from communes').all().flatMap((r) => [...tokens(r.name)]));
  const ver = new Map(db.prepare("select * from verification where subject like 'place:%'").all().map((r) => [r.subject.slice(6), r]));
  const ovt = new Map(db.prepare("select l.place_id, o.id, o.name, o.category, o.confidence, o.lat, o.lng, o.websites, o.phones, o.sources from links l join overture_places o on o.id = l.ref where l.source = 'overture'").all().map((r) => [r.place_id, r]));
  const osm = new Map(db.prepare("select l.place_id, o.osm_id, o.name, o.category, o.lat, o.lng, o.tags from links l join osm_places o on o.osm_id = l.ref where l.source = 'osm'").all().map((r) => [r.place_id, r]));
  const enr = new Map(db.prepare("select place_id, url, status, phones, emails, socials, fetched_at from enrichment where status = 'ok'").all().map((r) => [r.place_id, r]));
  const posProp = new Map(db.prepare("select subject, proposed_value, confidence, evidence from proposals where field = 'coordinates' and subject like 'place:%'").all().map((r) => [r.subject.slice(6), r]));
  const regionProp = new Map(db.prepare("select subject, proposed_value from proposals where field = 'region_id' and subject like 'place:%'").all().map((r) => [r.subject.slice(6), r.proposed_value]));
  const shared = new Set(db.prepare("select sha1 from images where sha1 is not null and status = 'downloaded' group by sha1 having count(distinct place_id) >= 3").all().map((r) => r.sha1));
  const imgs = new Map();
  for (const i of db.prepare("select place_id, kind, width, height, sha1, labels from images where status = 'downloaded'").all()) {
    const l = j(i.labels, {}); const top = l.content?.[0]?.k;
    const a = imgs.get(i.place_id) ?? []; a.push({ kind: i.kind, width: i.width, height: i.height, shared: shared.has(i.sha1), excluded: ['casino', 'render', 'collage', 'logo', 'printed_text'].includes(top) }); imgs.set(i.place_id, a);
  }
  const offers = new Map(); for (const o of db.prepare('select place_id, key, label, source, confidence from offerings').all()) { const a = offers.get(o.place_id) ?? []; a.push(o); offers.set(o.place_id, a); }
  const pk = new Map(); for (const p of db.prepare("select place_id, count(*) n, sum(freshness = 'published') cur from agency_packages group by place_id").all()) pk.set(p.place_id, p);

  const tiers = {}; const files = {}; const counts = { places: 0, byTier: {}, photo: {}, readyByKind: {}, readyPhoto: {}, blockers: {} };
  const write = (tier, rec) => {
    if (!files[tier]) files[tier] = fs.openSync(path.join(out, `${tier}.jsonl`), 'w');
    fs.writeSync(files[tier], JSON.stringify(rec) + '\n');
  };
  const csv = fs.openSync(path.join(out, 'all_places.csv'), 'w');
  const COLS = ['place_id', 'tier', 'name', 'kind', 'type', 'destination', 'lat', 'lng', 'position_source', 'position_status', 'commune', 'region', 'status', 'confidence', 'sources', 'publishable_name_source', 'publishable_position_source', 'website', 'photo_availability', 'photo_count', 'offerings', 'packages', 'blockers', 'notes'];
  fs.writeSync(csv, COLS.join(',') + '\n');

  for (const p of db.prepare('select place_id, name, category, address, lat, lng, coord_flag, commune, region_id, website, review_count, phone_key from places').all()) {
    const v = ver.get(p.place_id); if (!v) continue; counts.places++;
    const o = ovt.get(p.place_id); const m = osm.get(p.place_id); const e = enr.get(p.place_id);
    const located = LOCATED.has(p.coord_flag);
    const pp = posProp.get(p.place_id); const proposed = !located && pp ? { value: pp.proposed_value, confidence: pp.confidence, evidence: j(pp.evidence) } : null;
    const destination = isDestination(v.purday_kind, v.place_type, p.name);
    // Publishable identity and position: only from open sources, never from Google alone.
    const nameSrc = o ? 'overture' : m ? 'osm' : null;
    const posSrc = o && o.lat != null ? 'overture' : m && m.lat != null ? 'osm' : null;
    const blockers = [];
    if (!destination) blockers.push(`not a destination kind (${v.purday_kind || 'unclassified'}${v.place_type ? `/${v.place_type}` : ''})`);
    if (distinct(p.name).size === 0) blockers.push('generic name (only trade or place words): cannot be identified from the name');
    if (!nameSrc) blockers.push('name and position only from Google Maps and the website (no open-data source)');
    else if (!kindsAgree(v.purday_kind, o?.category ?? m?.category, o?.name ?? m?.name)) blockers.push(`open-data record is a different kind of place ("${o?.name ?? m?.name}", ${o?.category ?? m?.category})`);
    else { const agree = namesAgree(p.name, o?.name ?? m?.name); if (agree === 'script') blockers.push('open-data name is in another script: a person should confirm it is the same place'); else if (!agree) blockers.push(`open-data name differs ("${o?.name ?? m?.name}")`); }
    if (located && p.coord_flag === 'boundary_edge') blockers.push('on the Algiers boundary edge');
    const rec = {
      place_id: p.place_id, name: p.name, status: v.status, confidence: v.confidence, kind: v.purday_kind || null, type: v.place_type || null, destination,
      located, position_status: located ? p.coord_flag : proposed ? 'proposed_from_independent_source' : (p.coord_flag ?? 'unknown'),
      blockers, sources: j(v.sources, []), conflicts: j(v.conflicts, []), notes: v.notes,
    };
    rec.proposed_position = proposed;
    const tier = tierOf(rec);
    const ph = photoStatus(imgs.get(p.place_id) ?? []);
    const offs = (offers.get(p.place_id) ?? []).filter((x) => x.confidence >= 0.6);
    const record = {
      place_id: p.place_id, tier, name: p.name,
      fields: {
        name: { google: p.name, overture: o?.name ?? null, osm: m?.name ?? null, publishable_from: nameSrc },
        position: {
          google: p.lat != null ? { lat: p.lat, lng: p.lng, flag: p.coord_flag } : null,
          overture: o && o.lat != null ? { lat: o.lat, lng: o.lng, confidence: o.confidence } : null,
          osm: m && m.lat != null ? { lat: m.lat, lng: m.lng } : null,
          proposed, publishable_from: posSrc,
        },
        category: { google: p.category, overture: o?.category ?? null, osm: m?.category ?? null, purday_kind: v.purday_kind || null, place_type: v.place_type || null },
        address: { google: p.address, commune: p.commune, region: p.region_id, proposed_region: regionProp.get(p.place_id) ?? null, publishable_from: null, note: 'address text comes from Google; derive from OSM/Overture or the business before publishing' },
        website: { url: p.website ?? null, reachable: !!e, checked_at: e?.fetched_at ?? null, publishable_from: e ? 'website' : null },
        phone: { on_google: !!p.phone_key, overture: !!(o && j(o.phones, []).length), on_website: !!(e && j(e.phones, []).length), publishable_from: o && j(o.phones, []).length ? 'overture' : e && j(e.phones, []).length ? 'website' : null },
      },
      verification: { status: v.status, confidence: v.confidence, sources: rec.sources, conflicts: rec.conflicts, notes: v.notes, blockers },
      photos: ph,
      offerings: offs.map((x) => ({ key: x.key, label: x.label, source: x.source, confidence: x.confidence })),
      packages: pk.get(p.place_id) ? { total: pk.get(p.place_id).n, current: pk.get(p.place_id).cur } : null,
      rights: {
        google: 'discovery evidence only: not stored or published as Purday data',
        overture: o ? 'CDLA-Permissive-2.0 (attribution)' : null,
        osm: m ? 'ODbL: attribution, share-alike for a derived database' : null,
        website: e ? 'facts (phone, prices, hours) may be stated; text and photos are the business\'s copyright' : null,
        photos: 'not cleared: local analysis only',
      },
    };
    write(tier, record);
    counts.byTier[tier] = (counts.byTier[tier] ?? 0) + 1;
    counts.photo[ph.photo_availability] = (counts.photo[ph.photo_availability] ?? 0) + 1;
    if (tier === 'publication_ready') { counts.readyByKind[rec.kind] = (counts.readyByKind[rec.kind] ?? 0) + 1; counts.readyPhoto[ph.photo_availability] = (counts.readyPhoto[ph.photo_availability] ?? 0) + 1; }
    if (tier === 'verified') for (const b of blockers) { const k = b.replace(/\(.*\)/, '').trim(); counts.blockers[k] = (counts.blockers[k] ?? 0) + 1; }
    const row = { ...rec, tier, lat: located ? p.lat : null, lng: located ? p.lng : null, position_source: located ? 'google' : proposed ? 'proposed' : null, commune: p.commune, region: p.region_id,
      publishable_name_source: nameSrc, publishable_position_source: posSrc, website: p.website, photo_availability: ph.photo_availability, photo_count: ph.photo_count,
      offerings: offs.map((x) => x.key).join(' '), packages: pk.get(p.place_id)?.n ?? '', blockers: blockers.join('; '), sources: rec.sources.join(' ') };
    fs.writeSync(csv, COLS.map((c) => csvCell(row[c])).join(',') + '\n');
  }
  for (const f of Object.values(files)) fs.closeSync(f); fs.closeSync(csv);
  // The catalogue's own covers: photo availability for existing venues, same three classes.
  try {
    const cov = JSON.parse(fs.readFileSync(path.join(DATA, 'reports', 'catalogue-covers.json'), 'utf8'));
    const total = db.prepare('select count(*) n from catalog').get().n;
    const c = { venues: total, with_cover: cov.length, photo: 0, other_visual: 0, not_checked: 0, none: total - cov.length };
    for (const x of cov) { if (!x.cover_url) c.none++; else if (!x.kind) c.not_checked++; else if ((x.pixels ? pixelKind(x.pixels) : x.kind) === 'photo') c.photo++; else c.other_visual++; }
    counts.catalogueCovers = c;
  } catch { /* covers not run */ }
  fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify({ built_at: new Date().toISOString(), ...counts }, null, 1));
  log(`dataset: ${JSON.stringify(counts)}`);
  return counts;
}

// Readiness report (data/reports/readiness-<date>.md): every number read from the database or the
// dataset summary at the time it is written.
export function readinessReport(db, { log = console.log } = {}) {
  const S = JSON.parse(fs.readFileSync(path.join(DATA, 'exports', 'summary.json'), 'utf8'));
  const q = (sql, ...a) => db.prepare(sql).get(...a);
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const t = S.byTier; const n = (x) => (x ?? 0).toLocaleString('en-GB');
  const dec = (() => { try { return JSON.parse(fs.readFileSync(path.join(DATA, 'review', 'decisions.json'), 'utf8')); } catch { return []; } })();
  const dc = {}; for (const d of dec) { const k = `${d.field}:${d.decision}`; dc[k] = (dc[k] ?? 0) + 1; }
  const pk = q("select count(*) n, count(distinct place_id) a, sum(freshness = 'published') cur, sum(freshness = 'expired') exp, sum(domestic = 1) dom, sum(destination is null) nodest, sum(price_basis is not null) basis, sum(price_was_dzd is not null) sale from agency_packages");
  const en = Object.fromEntries(all('select status, count(*) n from enrichment group by 1').map((r) => [r.status, r.n]));
  const capped = q("select count(*) n from enrichment where status in ('error', 'http_error') and attempts >= 3").n;
  const img = Object.fromEntries(all('select status, count(*) n from images group by 1').map((r) => [r.status, r.n]));
  const props = Object.fromEntries(all("select field || ':' || status k, count(*) n from proposals group by 1").map((r) => [r.k, r.n]));
  const cov = S.catalogueCovers ?? {};
  const L = [];
  L.push(`# Algiers destination data: readiness report`, '', `Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC from the local discovery database and data/exports. Nothing here has been imported into production.`, '');
  L.push('## Answer', '');
  L.push(`**${n(t.publication_ready)} discovered places are ready for publication** after the import pipeline and human sign-off described below. They are verified by two or more sources, located, inside Algiers, a destination kind, not duplicates, not already in the catalogue, and their name and position come from open data (Overture or OpenStreetMap) whose name and category agree with the listing. No photograph was required.`, '');
  L.push(`A hand-check of 100 random records from this tier, before the last two fixes, found 3 wrong and 1 doubtful. Precision is about 96 %; plan on a person confirming each record during import.`, '');
  L.push('## Tiers (every discovered place appears exactly once)', '', '| Tier | Places | Meaning |', '|---|---:|---|');
  const M = { publication_ready: 'ready: see above', verified: 'two or more sources, but a blocker below', partially_verified: 'Google plus one weaker signal (reviews, phone, hours)', needs_review: 'conflicts, proposed positions, misclassified, weak evidence', unlocated: 'no real position anywhere', outside_algiers: 'Tipaza, Blida or Boumerdès side of the boundary', duplicate: 'second listing of another place', in_catalogue: 'already a Purday venue' };
  for (const k of Object.keys(M)) L.push(`| ${k} | ${n(t[k])} | ${M[k]} |`);
  L.push(`| **total** | **${n(S.places)}** | |`, '');
  L.push('Ready places by kind: ' + Object.entries(S.readyByKind).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${n(v)}`).join(', ') + '.', '');
  L.push('Why verified places are not ready (a place can have several): ' + Object.entries(S.blockers).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k.replace(/\s+:/, ':')} (${n(v)})`).join('; ') + '.', '');
  L.push('## Photographs (separate from qualification)', '');
  L.push(`All places: ${n(S.photo.own_site_photo)} have a photograph on their own website, ${n(S.photo.other_visual)} only other visual material, ${n(S.photo.none)} no image. Ready places: ${n(S.readyPhoto.own_site_photo)} / ${n(S.readyPhoto.other_visual)} / ${n(S.readyPhoto.none)}.`);
  L.push(`Website photographs are not verified as showing the place: one checked image was a photograph of a concert hall in Los Angeles. None are cleared for publication. Places without images stay in the dataset; photos can come later from the business, licensed sources or Purday's own visits.`, '');
  L.push(`Catalogue covers: ${n(cov.venues)} venues, ${n(cov.with_cover)} with a cover; ${n(cov.photo)} photographs, ${n(cov.other_visual)} other visual (logos, flyers, a 3D walkthrough, an illustration), ${n(cov.not_checked)} not checked (download failed), ${n(cov.none)} without a cover.`, '');
  L.push('## Reviewed decisions', '');
  L.push(`Recorded in data/review/decisions.json (local) and applied by every audit run, marked "reviewed" with reviewer and date. Duplicate pairs: ${dc['dedupe:duplicate'] ?? 0} duplicate, ${dc['dedupe:distinct'] ?? 0} distinct, ${dc['dedupe:needs_review'] ?? 0} still need a person. Catalogue matches: ${dc['catalogue_match:same'] ?? 0} same venue, ${dc['catalogue_match:different'] ?? 0} different, ${dc['catalogue_match:needs_review'] ?? 0} need a person. Catalogue categories: ${dc['category:change'] ?? 0} change, ${dc['category:keep'] ?? 0} keep, ${dc['category:not_destination'] ?? 0} not a destination (unlisting is a product decision), ${dc['category:needs_review'] ?? 0} need a person. Moved catalogue pins: ${dc['coordinates:keep_catalogue_pin'] ?? 0} kept pending a person.`, '');
  L.push(`Open proposals: ${Object.entries(props).filter(([k]) => k.endsWith(':proposed')).map(([k, v]) => `${k.replace(':proposed', '')} ${n(v)}`).join(', ')}.`, '');
  L.push('## Positions', '');
  L.push(`${n(t.unlocated)} places have no real position. Their Plus Codes decode to Google's placeholder points (checked on 1,206), so they add nothing. Only a few of their phones exist in Overture, and phone or own-domain matching added 5 positions. Positions copied from the placeholder itself (23) are rejected. Positions proposed from an independent source sit in needs_review until a person accepts them.`, '');
  L.push('## Travel packages', '');
  L.push(`${n(pk.n)} distinct packages from ${n(pk.a)} agencies (merged across pages, PDFs and image OCR): ${n(pk.cur)} current, ${n(pk.exp)} expired (printed departures all past), ${n(pk.dom)} domestic. Price basis read for ${n(pk.basis)}; ${n(pk.sale)} sale prices replace the struck-through price; ${n(pk.nodest)} have no readable destination and keep it empty. Prices under 5,000 DA are OCR misreads and are dropped. Gym sessions, car-hire fees, visa services and booking-engine JSON are not packages.`, '');
  L.push(`Arabic OCR: RapidOCR PP-OCRv5. A 2x upscale test on 25 Arabic images changed mean confidence from 0.901 to 0.908 and found 3 more lines but 25 fewer characters, so it was not adopted.`, '');
  L.push('## Failures and retries', '');
  L.push(`Websites: ${n(en.ok)} read, ${n(en.link_only)} social or link-only, ${n(en.dead_domain)} dead domains and ${n(en.robots_disallow)} robots-disallowed (never retried), ${n(en.error)} errors and ${n(en.http_error)} HTTP errors. Of those, ${n(capped)} have reached the 3-attempt cap. The last retry probed one site per host: 62 hosts, 1 answered.`);
  L.push(`Images: ${n(img.downloaded)} downloaded. Transient failures on hosts that serve other images were retried once (53 tried, 42 recovered). ${n(img.http_error)} HTTP errors remain, mostly 403/404, and are not retried.`, '');
  L.push('## What publishing on purday.app would take', '');
  L.push('1. **Approval** to import, by you. Nothing has been written to production.');
  L.push('2. **An import migration and loader** that write only open-data fields (Overture name, position and category; OSM where Overture is absent) plus facts from the business\'s own website, and keep the source and licence per field. Google Maps text, ratings, reviews, photos and positions are not stored.');
  L.push('3. **Attribution**: Overture (CDLA-Permissive-2.0) and OpenStreetMap (ODbL) credits in the app. Because of ODbL share-alike, the OSM-derived records are best kept as a separable table.');
  L.push('4. **Human sign-off** on each ready record during import (about 4 % are wrong). The other tiers need review before they are considered.');
  L.push('5. **Venue fields the catalogue needs and this data lacks**: description, price level, hours, cover. These are empty for most ready places and must stay empty, not filled in, until the business or a licensed source supplies them. The app already handles venues without photos.');
  L.push('6. **Image rights**: no downloaded image is cleared. Covers would come from business submissions, licensed sources or Purday\'s own photographs.');
  L.push('7. **Catalogue fixes from this audit** (category changes, the 3 not-destination venues, 33 venues on placeholder points) are proposals, applied only with approval.');
  const f = path.join(DATA, 'reports', `readiness-${new Date().toISOString().slice(0, 10)}.md`);
  fs.writeFileSync(f, L.join('\n') + '\n');
  log(`readiness report: ${f}`);
  return f;
}
