// Catalogue classification and verification audit (local only).
// Writes: offerings (non-image sources), verification (one verdict per place and per catalogue
// venue) and proposals (the audit trail of proposed corrections). Original rows in places and
// catalog are never modified; production is never touched.
import fs from 'node:fs';
import path from 'node:path';
import { DATA, tx } from './db.mjs';
import { metres, inGeometry } from './geo.mjs';
import { nameSimilarity, weakName, domainKey, addPlaceWords, tokens, phoneKey } from './normalize.mjs';
import { LOCATED, communeFromAddress } from './quality.mjs';
import { eventsIn } from './extract.mjs';
import { typeFromCategory, typeFromName, kindOfType, OFFERINGS, ABOUT_MAP, offeringsInText, plausible, fold } from './taxonomy.mjs';

const NAME_KIND = { hotel: 'stay', restaurant: 'food', pizzeria: 'food', cafe: 'food', patisserie: 'food', travel_agency: 'agency', pharmacy_health: 'services', museum: 'culture',
  beach: 'outdoor', events_venue: 'events', gym: 'sport_wellness', car_rental: 'agency', supermarket: 'shopping', school: 'education', real_estate: 'other', mosque: 'culture' };
// Kinds that legitimately coexist in one establishment (a hotel's restaurant, a mall's café):
// a disagreement between them is a second offering, not a misclassification.
const COMPATIBLE = new Set(['stay|food', 'food|stay', 'events|food', 'food|events', 'food|nightlife', 'nightlife|food', 'culture|outdoor', 'outdoor|culture',
  'entertainment|sport_wellness', 'sport_wellness|entertainment', 'shopping|food', 'food|shopping', 'agency|services', 'services|agency', 'stay|sport_wellness', 'sport_wellness|stay',
  'entertainment|food', 'food|entertainment', 'stay|events', 'events|stay', 'outdoor|sport_wellness', 'sport_wellness|outdoor', 'entertainment|outdoor', 'outdoor|entertainment', 'culture|entertainment', 'entertainment|culture']);
export const compatible = (a, b) => a === b || COMPATIBLE.has(`${a}|${b}`);
// Purday catalogue categories -> kinds they may hold.
const CAT_KINDS = { restaurant: ['food'], cafe: ['food'], hotel: ['stay'], culture: ['culture'], outdoor: ['outdoor'], entertainment: ['entertainment', 'events'],
  wellness: ['sport_wellness'], sports: ['sport_wellness'], nightlife: ['nightlife', 'events'], shopping: ['shopping'], tourism: ['agency', 'outdoor', 'culture', 'stay'], other: null };
const COMMERCIAL = /\b(sarl|eurl|spa\b|snc|ets\b|etablissement|magasin|boutique|pharmacie|epicerie|superette|alimentation|quincaillerie|boucherie|cosmetique|telephon|mobile|informatique|auto\b|garage|pieces|materiaux|bureau|cabinet|agence (immobiliere|commerciale)|import|export|distribution)\b/;
const NOT_TRAVEL = /\b(immobili\w*|transit\w*|import|export|marchandises?|demenagement|auto.?ecole|assurances?|communication|publicite|informatique|batiment|construction|recrutement|formation|douanes?|imprimerie|nettoyage|securite|logistique|fret)\b/;
const ACTIVITY_SEARCH = new Set(['attraction', 'entertainment', 'outdoor', 'sports_wellness', 'nightlife']);
const GENERIC_ACT = new Set(['wifi', 'parking', 'card_payment', 'wheelchair_access', 'delivery', 'takeaway', 'reservations', 'breakfast', 'kids_facilities', 'prayer_room', 'restaurant_on_site', 'rooms', 'coffee']);
const TYPE_OFFER = { hotel: ['rooms'], apart_hotel: ['apartments'], guest_house: ['rooms'], hostel: ['rooms'], camping: ['camping'], swimming_pool: ['swimming'], beach: ['beach_day'],
  bowling: ['bowling'], karting: ['karting'], escape_game: ['escape_game'], laser_paintball: ['paintball_laser'], game_room: ['arcade_vr'], kids_play: ['kids_play'], amusement_park: ['amusement_rides'],
  gym: ['fitness'], spa_hammam: ['spa'], cinema: ['cinema'], theatre: ['shows'], museum: ['museum_visit'], historic_site: ['heritage_visit'], equestrian: ['horse_riding'],
  diving_watersports: ['diving'], events_venue: ['event_hosting'], hajj_omra_agency: ['omra_hajj'], car_rental: ['car_rental'], pizzeria: ['pizza'], fast_food: ['burgers_sandwiches'],
  seafood_restaurant: ['seafood'], grill_restaurant: ['grill'], pastry_shop: ['pastries'], ice_cream: ['ice_cream'], cafe: ['coffee'], tea_room: ['tea'], juice_bar: ['juices'],
  viewpoint: ['panoramic_view'], shopping_mall: ['shopping'], market: ['shopping'], forest: ['hiking'], martial_arts_dance: ['martial_arts'], zoo: ['amusement_rides'], art_gallery: ['museum_visit'] };
// Share of distinctive words two names have in common (kind, place and generic words removed).
const STOP = new Set(('pharmacie superette supermarche epicerie alimentation restaurant resto cafe cafeteria pizzeria pizza patisserie boulangerie hotel hostel residence residences agence voyage voyages travel trips tours tour tourisme ' +
  'salle fetes fete sport sports gym fitness club stade parc jardin plage beach marche centre center food fast burger burgers tacos snack location voiture voitures cars car auto ecole clinique cabinet ' +
  'mosquee poste station point depart grillade grillades telepherique metro tramway gare arret bus parking lot inn coffee tea house shop store market express city grand petit chez the and of de des du la le les el al del di da et a au aux en sur casa dar bait beit maison ' +
  'studio deluxe family apartment appartement chambre vue view pool sea mer lounge bar grill cuisine traditionnelle algerien algerienne alger algiers dz sarl eurl spa group groupe service services').split(' '));
const distinctTokens = (n) => new Set([...tokens(n)].filter((t) => t.length >= 3 && !STOP.has(t)));
export function tokenOverlap(a, b) { const A = distinctTokens(a), B = distinctTokens(b); if (!A.size || !B.size) return 0; let n = 0; for (const t of A) if (B.has(t)) n++; return n / (A.size + B.size - n); }
// Names that identify nothing on their own: a place name or a bare kind word.
const GENERIC_NAME = /^(el |al |la |le )?(alger|algiers|alger centre|alger center|algerie|algeria|جزائر|الجزائر|plage|yoga|stade|cafe|restaurant|hotel|parc|jardin|mosquee|مسجد|musee|cinema|parking|parking lot|pharmacie|superette|مقهى|مقهي|مطعم|صيدلية)\s*\d*$/;
const isGenericName = (n) => weakName(n) || GENERIC_NAME.test(fold(n).trim());
const BOUMERDES = /boumerd|boudouaou|ouled hedadj|hammedi|khemis el khechna|corso|tidjelabine|thenia|larbatache|keddara|ouled moussa|bordj menaiel|zemmouri|si mustapha|bouzegza|بومرداس|بودواو/;

export async function audit(db, { log = console.log } = {}) {
  const t0 = Date.now(); const stats = {};
  addPlaceWords(db.prepare('select name from communes').all().map((c) => c.name));
  const P = db.prepare(`select p.place_id, p.name, p.category, p.categories, p.address, p.lat, p.lng, p.phone_key, p.website, p.website_kind, p.rating, p.review_count, p.hours,
      p.region_id, p.commune, p.coord_flag, p.first_job, json_extract(p.raw, '$.about') about, m.verdict, m.venue_id, m.method mmethod, m.score mscore, m.distance_m mdist,
      k.category search_cat from places p left join matches m using(place_id) left join jobs j on j.id = p.first_job left join keywords k on k.id = j.keyword_id`).all();
  const byId = new Map(P.map((p) => [p.place_id, p]));
  const ovt = new Map(db.prepare("select l.place_id, o.category, o.confidence, o.websites, o.lat, o.lng from links l join overture_places o on o.id = l.ref where l.source = 'overture'").all().map((r) => [r.place_id, r]));
  const osm = new Map(db.prepare("select l.place_id, o.category, o.tags, o.lat, o.lng from links l join osm_places o on o.osm_id = l.ref where l.source = 'osm'").all().map((r) => [r.place_id, r]));
  const enr = new Map(); for (const e of db.prepare('select place_id, status, title, description, error from enrichment').all()) enr.set(e.place_id, e);
  const pageText = new Map(); for (const g of db.prepare("select place_id, title, text from pages where text is not null and text != ''").all()) pageText.set(g.place_id, (pageText.get(g.place_id) ?? '') + `\n${g.title ?? ''}\n${g.text}`.slice(0, 40000));
  const menuText = new Map(); for (const x of db.prepare("select place_id, group_concat(value, ' | ') v from extracted where kind = 'menu_item' group by place_id").all()) menuText.set(x.place_id, x.v);

  // Re-runnable: this audit owns these rows.
  db.exec("delete from offerings where source in ('google_category','google_about','website_text','overture','osm','menu_ocr','pdf_text','website_event')");
  // A photo reused by 3+ places (chain template, stock) says nothing about any one of them.
  db.exec(`delete from offerings where source = 'image_clip' and json_extract(evidence, '$.image') in
    (select url from images where sha1 in (select sha1 from images where sha1 is not null and status = 'downloaded' group by sha1 having count(distinct place_id) >= 3))`);
  db.exec("delete from proposals where status in ('proposed', 'reviewed')");
  // Reviewed decisions (data/review/decisions.json, local: they name real businesses). Each one
  // overrides the automatic verdict for its subject and is recorded with reviewer and date.
  const DEC = new Map(); try { for (const x of JSON.parse(fs.readFileSync(path.join(DATA, 'review', 'decisions.json'), 'utf8'))) DEC.set(`${x.subject}|${x.field}`, x); } catch { /* none yet */ }
  const decided = (subject, field) => DEC.get(`${subject}|${field}`);
  const revNote = (x) => `reviewed ${x.reviewed_at} by ${x.reviewer}: ${x.note}`;
  const sameVenue = new Map();
  db.exec('delete from verification');
  const insOff = db.prepare(`insert into offerings(place_id, type, key, label, status, source, evidence, confidence) values (?,?,?,?,?,?,?,?)
    on conflict(place_id, key, source) do update set confidence = max(confidence, excluded.confidence)`);
  const insProp = db.prepare('insert or ignore into proposals(subject, field, current_value, proposed_value, reason, evidence, confidence) values (?,?,?,?,?,?,?)');
  const insVer = db.prepare('insert or replace into verification(subject, status, place_type, purday_kind, confidence, sources, conflicts, notes) values (?,?,?,?,?,?,?,?)');
  const insPropR = db.prepare("insert or ignore into proposals(subject, field, current_value, proposed_value, reason, evidence, confidence, status) values (?,?,?,?,?,?,?,'reviewed')");
  const prop = (subject, field, cur, next, reason, evidence, conf, reviewed = false) => (reviewed ? insPropR : insProp).run(subject, field, cur == null ? null : String(cur), next == null ? null : String(next), reason, JSON.stringify(evidence), conf);
  const addOff = (pid, key, status, source, evidence, conf) => { const o = OFFERINGS[key]; if (!o) return; insOff.run(pid, o[0], key, o[1], status, source, evidence, conf); };

  // ---------- 1. Classification + offerings for every place ----------
  const C = { audited: 0, misclassified: 0, refinedAttraction: 0, commercialAttraction: 0, notTravel: 0, vagueName: 0, nameConflictUnconfirmed: 0, notAnActivity: 0, unclassified: 0, compatibleSecond: 0 };
  const placeInfo = new Map();
  tx(db, () => {
    for (const p of P) {
      C.audited++;
      const cats = (() => { try { return JSON.parse(p.categories ?? '[]'); } catch { return []; } })();
      const prim = typeFromCategory(p.category);
      const secT = cats.slice(1).map(typeFromCategory).filter(Boolean);
      const nameT = typeFromName(p.name); const nameKind = nameT ? (NAME_KIND[nameT] ?? kindOfType(nameT)) : null;
      const o = ovt.get(p.place_id); const ovT = o ? typeFromCategory(String(o.category ?? '').replace(/_/g, ' ')) : null;
      const s = osm.get(p.place_id); const osT = s ? typeFromCategory(`${s.category ?? ''} ${Object.values(JSON.parse(s.tags ?? '{}')).join(' ')}`) : null;
      const e = enr.get(p.place_id); const webT = e?.status === 'ok' ? typeFromCategory(`${e.title ?? ''}`) : null;
      let type = prim?.type ?? secT[0]?.type ?? ovT?.type ?? osT?.type ?? 'unclassified';
      let kind = prim?.kind ?? secT[0]?.kind ?? ovT?.kind ?? osT?.kind ?? null;
      const conflicts = []; const notes = []; let status = null;
      const evidence = { google_category: p.category, google_categories: cats, name: p.name, overture: o?.category ?? null, osm: s?.category ?? null, website_title: e?.title ?? null };
      // a) name says one kind, Google another
      if (nameKind && kind && !compatible(nameKind, kind)) {
        // Only independent directories corroborate; the business's own website title can describe
        // what it sells to (gym software, sports nutrition) rather than what it is.
        const corroborated = [ovT?.kind, osT?.kind].filter((k) => k === nameKind).length;
        if (corroborated) {
          prop(`place:${p.place_id}`, 'place_type', type, nameT, `name says ${nameKind}, Google category says ${kind}; ${corroborated} independent source(s) agree with the name`, evidence, 0.8);
          type = nameT; kind = nameKind; status = 'misclassified'; C.misclassified++;
        } else { conflicts.push(`name suggests ${nameKind}, Google category ${p.category}`); C.nameConflictUnconfirmed++; }
      } else if (nameKind && kind && nameKind !== kind) { notes.push(`also ${nameKind} by name`); C.compatibleSecond++; }
      // b) generic "tourist attraction": refine from more specific evidence, or flag ordinary businesses
      if (type === 'tourist_attraction') {
        const better = secT.find((t) => t.type !== 'tourist_attraction') ?? (ovT?.type !== 'tourist_attraction' ? ovT : null) ?? (osT?.type !== 'tourist_attraction' ? osT : null);
        if (COMMERCIAL.test(fold(p.name))) { prop(`place:${p.place_id}`, 'place_type', type, better?.type ?? 'business', 'listed as a tourist attraction, but the name is an ordinary business', evidence, 0.75); type = better?.type ?? 'business'; kind = better?.kind ?? 'other'; status = 'misclassified'; C.commercialAttraction++; }
        else if (better) { prop(`place:${p.place_id}`, 'place_type', type, better.type, 'generic "tourist attraction" refined from a more specific category', evidence, 0.7); type = better.type; kind = better.kind; C.refinedAttraction++; }
      }
      // c) "travel agencies" that are not
      if (kind === 'agency' && NOT_TRAVEL.test(fold(p.name)) && !(type === 'car_rental' && /location|rent|cars?\b/.test(fold(p.name)) && !/marchandise|transit|logistique|fret|douane/.test(fold(p.name)))) { prop(`place:${p.place_id}`, 'place_type', type, 'office', `categorised as ${type === 'car_rental' ? 'car rental' : 'a travel agency'}, but the name is another trade`, evidence, 0.75); type = 'office'; kind = 'other'; status = 'misclassified'; C.notTravel++; }
      // d) vague listings: nothing distinctive in the name
      if (weakName(p.name) || fold(p.name).trim().length <= 3) { notes.push('vague name: identity cannot be confirmed from the name'); C.vagueName++; }
      // e) results of activity searches that are ordinary commerce
      if (ACTIVITY_SEARCH.has(p.search_cat) && ['services', 'other', 'education', 'transport'].includes(kind)) { notes.push(`found by a ${p.search_cat} search but is ${type}: not an activity`); C.notAnActivity++; }
      if (type === 'unclassified') C.unclassified++;

      // Offerings
      for (const k of TYPE_OFFER[type] ?? []) addOff(p.place_id, k, 'listed', 'google_category', JSON.stringify({ category: p.category }), 0.75);
      for (const c of cats) for (const f of offeringsInText(c)) if (f.type !== 'stay' || kind === 'stay') addOff(p.place_id, f.key, 'listed', 'google_category', JSON.stringify({ category: c }), c === p.category ? 0.75 : 0.65);
      if (p.about) { try { for (const sec of JSON.parse(p.about)) for (const op of sec.options ?? []) if (op.enabled) { const t = fold(op.name); for (const [re, key] of ABOUT_MAP) if (re.test(t)) addOff(p.place_id, key, 'listed', 'google_about', JSON.stringify({ section: sec.name, option: op.name }), 0.7); } } catch { /* bad json */ } }
      const txt = pageText.get(p.place_id) ?? (e?.status === 'ok' ? `${e.title ?? ''} ${e.description ?? ''}` : '');
      if (txt) for (const f of offeringsInText(txt)) if (plausible(kind, f.type, f.key)) addOff(p.place_id, f.key, 'stated', 'website_text', JSON.stringify({ snippet: f.hit.slice(0, 160) }), 0.6);
      if (o) for (const f of offeringsInText(String(o.category ?? '').replace(/_/g, ' '))) addOff(p.place_id, f.key, 'listed', 'overture', JSON.stringify({ category: o.category }), 0.55);
      if (s) { const tg = JSON.parse(s.tags ?? '{}'); const t = ['cuisine', 'leisure', 'sport', 'amenity', 'tourism', 'shop'].map((k) => tg[k] ? `${k} ${tg[k]}` : '').join(' ').replace(/[_;]/g, ' ');
        for (const f of offeringsInText(t)) addOff(p.place_id, f.key, 'listed', 'osm', JSON.stringify({ tags: t.slice(0, 120) }), 0.6); }
      if (txt && ['culture', 'entertainment', 'nightlife', 'events', 'stay', 'outdoor', 'food', 'sport_wellness', 'shopping'].includes(kind)) {
        for (const ev of eventsIn(txt.split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean))) {
          C.eventsSeen = (C.eventsSeen ?? 0) + 1;
          if (!ev.upcoming) { C.eventsPast = (C.eventsPast ?? 0) + 1; continue; }
          insOff.run(p.place_id, 'event', `event:${ev.date}:${fold(ev.title).replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`, ev.title, 'advertised', 'website_event', JSON.stringify({ date: ev.date, context: ev.context }), 0.6);
          C.eventsUpcoming = (C.eventsUpcoming ?? 0) + 1;
        }
      }
      const mt = menuText.get(p.place_id); if (mt) for (const f of offeringsInText(mt)) if (f.type === 'food') addOff(p.place_id, f.key, 'stated', 'menu_ocr', JSON.stringify({ items: mt.slice(0, 160) }), 0.7);
      placeInfo.set(p.place_id, { type, kind, status, conflicts, notes, evidence });
    }
  });
  stats.classification = C; log(`audit: classification ${JSON.stringify(C)}`);

  // ---------- 2. Duplicate pairs within Google ----------
  const D = { pairs: 0, duplicate: 0, distinct: 0, review: 0 };
  const dupOf = new Map();
  tx(db, () => {
    for (const d of db.prepare('select a, b, score, method from internal_dupes').all()) {
      const a = byId.get(d.a), b = byId.get(d.b); if (!a || !b) continue; D.pairs++;
      const dist = a.lat != null && b.lat != null ? metres(a, b) : null; const s = nameSimilarity(a.name, b.name);
      // 'other' (offices, construction...) and unclassified say too little to separate two listings.
      const known = (k) => (k && k !== 'other' ? k : null);
      const ka = known(placeInfo.get(a.place_id)?.kind), kb = known(placeInfo.get(b.place_id)?.kind);
      const samePhone = a.phone_key && a.phone_key === b.phone_key; const sameDom = domainKey(a.website) && domainKey(a.website) === domainKey(b.website);
      let verdict, conf, reason;
      const ov = tokenOverlap(a.name, b.name); const generic = isGenericName(a.name) || isGenericName(b.name);
      const nta = typeFromCategory(a.name), ntb = typeFromCategory(b.name);
      if (ka && kb && !compatible(ka, kb)) { verdict = 'distinct'; conf = 0.75; reason = `different kinds of place (${ka} / ${kb}) sharing a name or phone: e.g. a hotel and its restaurant`; }
      else if (ka && kb && ka !== kb) { verdict = 'distinct'; conf = 0.65; reason = `same establishment family, different offering (${ka} / ${kb}): keep one place, record the second as an offering`; }
      else if ((a.name.match(/\d+/g) ?? []).join() !== (b.name.match(/\d+/g) ?? []).join() && (a.name.match(/\d+/g) ?? []).length && (b.name.match(/\d+/g) ?? []).length) { verdict = 'distinct'; conf = 0.7; reason = 'numbered branches or stops (different numbers in the names)'; }
      else if (nta && ntb && nta.kind !== ntb.kind) { verdict = 'distinct'; conf = 0.7; reason = `the names say different kinds of place (${nta.type} / ${ntb.type}): separate establishments or one complex with two offerings`; }
      else if (nta && ntb && nta.type !== ntb.type && !samePhone) { verdict = 'review'; conf = 0.5; reason = `the names say different trades (${nta.type} / ${ntb.type})`; }
      else if (samePhone && s >= 0.6 && ov >= 0.5) { verdict = 'duplicate'; conf = 0.9; reason = 'same phone and the same distinctive name'; }
      else if (sameDom && ov >= 0.5 && (dist ?? 0) < 300) { verdict = 'duplicate'; conf = 0.85; reason = 'same website and the same distinctive name, close together'; }
      else if (samePhone && ov < 0.5) { verdict = 'review'; conf = 0.5; reason = 'same phone, different names: a shared switchboard or a renamed business'; }
      else if (generic) { verdict = 'review'; conf = 0.5; reason = 'generic name (kind or place word only): could be neighbours'; }
      else if (ov >= 0.99 && s >= 0.95 && (dist ?? 999) < 40) { verdict = 'duplicate'; conf = 0.8; reason = `same distinctive name ${Math.round(dist)} m apart`; }
      else if (ov >= 0.66 && s >= 0.9 && (dist ?? 999) < 60) { verdict = 'duplicate'; conf = 0.7; reason = `mostly the same distinctive name ${Math.round(dist)} m apart`; }
      else if (ov < 0.5) { verdict = 'distinct'; conf = 0.7; reason = `different distinctive names (${Math.round(ov * 100)}% shared words): neighbours, not one business`; }
      else { verdict = 'review'; conf = 0.5; reason = 'inconclusive'; }
      const rv = decided(`pair:${a.place_id}|${b.place_id}`, 'dedupe');
      if (rv) { verdict = rv.decision === 'needs_review' ? 'review' : rv.decision; conf = rv.confidence; reason = revNote(rv); D.reviewed = (D.reviewed ?? 0) + 1; }
      const score = (p) => (LOCATED.has(p.coord_flag) ? 4 : 0) + Math.log10((p.review_count ?? 0) + 1) + (p.website ? 1 : 0) + (p.phone_key ? 0.5 : 0);
      const [keep, drop] = score(a) >= score(b) ? [a, b] : [b, a];
      const ev = { a: { id: a.place_id, name: a.name, category: a.category, reviews: a.review_count, phone: !!a.phone_key }, b: { id: b.place_id, name: b.name, category: b.category, reviews: b.review_count }, distance_m: dist == null ? null : Math.round(dist), name_similarity: +s.toFixed(2), method: d.method };
      if (rv) ev.reviewed = { by: rv.reviewer, at: rv.reviewed_at, decision: rv.decision };
      if (verdict === 'duplicate') { prop(`place:${drop.place_id}`, 'duplicate_of', null, keep.place_id, reason, ev, conf, !!rv); dupOf.set(drop.place_id, keep.place_id); D.duplicate++; }
      else if (verdict === 'distinct') { prop(`pair:${a.place_id}|${b.place_id}`, 'dedupe', 'possible duplicate', 'distinct', reason, ev, conf, !!rv); D.distinct++; }
      else { prop(`pair:${a.place_id}|${b.place_id}`, 'dedupe', 'possible duplicate', 'needs_review', reason, ev, conf, !!rv); D.review++; }
    }
  });
  stats.duplicates = D; log(`audit: duplicates ${JSON.stringify(D)}`);

  // ---------- 3. Possible matches against the catalogue ----------
  const cat = db.prepare('select * from catalog').all(); const catById = new Map(cat.map((v) => [v.venue_id, v]));
  const M = { possible: 0, same: 0, different: 0, review: 0 };
  tx(db, () => {
    for (const p of P.filter((x) => x.verdict === 'possible')) {
      const v = catById.get(p.venue_id); if (!v) continue; M.possible++;
      const s = nameSimilarity(p.name, v.name); const d = p.lat != null && v.lat != null ? metres(p, v) : null;
      const pk = placeInfo.get(p.place_id)?.kind; const vk = CAT_KINDS[v.category];
      // Same establishment needs the same kind: a hotel's café is a separate catalogue entry.
      const OPEN = new Set(['outdoor', 'culture', 'entertainment']);
      const kindOk = !vk || !pk || pk === 'other' || vk.some((k) => k === pk || (OPEN.has(k) && OPEN.has(pk))); const ov = tokenOverlap(p.name, v.name);
      const samePhone = p.phone_key && p.phone_key === v.phone_key;
      let verdict, conf, reason;
      if (samePhone && ov >= 0.5 && kindOk) { verdict = 'same'; conf = 0.85; reason = 'same phone, same distinctive name and kind'; }
      else if (samePhone && !kindOk) { verdict = 'different'; conf = 0.7; reason = `shared phone but different kind (${pk} vs catalogue ${v.category}): a switchboard shared with a business inside or beside it`; }
      else if (s >= 0.85 && ov >= 0.66 && (d ?? 999) <= 100 && kindOk && !isGenericName(v.name)) { verdict = 'same'; conf = 0.8; reason = `same distinctive name at ${Math.round(d)} m, same kind`; }
      else if (!kindOk) { verdict = 'different'; conf = 0.7; reason = `different kind of place (${p.category} vs catalogue ${v.category}) sharing a name nearby: a separate establishment (e.g. a hotel's restaurant, a café named after a square)`; }
      else if (s < 0.5) { verdict = 'different'; conf = 0.7; reason = `names differ (${s.toFixed(2)})`; }
      else { verdict = 'needs_review'; conf = 0.5; reason = `name ${s.toFixed(2)} at ${d == null ? '?' : Math.round(d)} m`; }
      const rv = decided(`place:${p.place_id}`, 'catalogue_match');
      if (rv) { verdict = rv.decision; conf = rv.confidence; reason = revNote(rv); M.reviewed = (M.reviewed ?? 0) + 1; }
      if (verdict === 'same') sameVenue.set(p.place_id, v.venue_id);
      M[verdict === 'needs_review' ? 'review' : verdict]++;
      prop(`place:${p.place_id}`, 'catalogue_match', `possible venue:${v.venue_id}`, verdict === 'same' ? `venue:${v.venue_id}` : verdict === 'different' ? 'new (not this venue)' : 'needs_review', reason,
        { place: { name: p.name, category: p.category, phone: !!p.phone_key }, venue: { id: v.venue_id, name: v.name, category: v.category }, name_similarity: +s.toFixed(2), distance_m: d == null ? null : Math.round(d), ...(rv ? { reviewed: { by: rv.reviewer, at: rv.reviewed_at } } : {}) }, conf, !!rv);
    }
  });
  stats.possibleMatches = M; log(`audit: possible matches ${JSON.stringify(M)}`);

  // ---------- 4. Catalogue venues ----------
  const regions = new Map(db.prepare('select id, geometry from regions').all().map((r) => [r.id, JSON.parse(r.geometry)]));
  const placeholderPts = new Set(db.prepare("select printf('%.6f,%.6f', lat, lng) k from places where coord_flag = 'placeholder_point'").all().map((r) => r.k));
  const located = P.filter((p) => LOCATED.has(p.coord_flag));
  const ovAll = db.prepare('select id, name, category, lat, lng, confidence, phones, websites from overture_places').all();
  const osmAll = db.prepare('select osm_id, name, category, lat, lng from osm_places').all();
  const dupByVenue = new Map(); for (const p of P) if (p.verdict === 'duplicate' && p.venue_id) (dupByVenue.get(p.venue_id) ?? dupByVenue.set(p.venue_id, []).get(p.venue_id)).push(p);
  let covers = []; try { covers = JSON.parse(fs.readFileSync(path.join(DATA, 'reports', 'catalogue-covers.json'), 'utf8')); } catch { /* covers not analysed yet */ }
  const coverBy = new Map(covers.map((c) => [c.venue_id, c]));
  const V = { venues: cat.length, onPlaceholder: 0, placeholderResolved: 0, placeholderOutside: 0, placeholderUnresolved: 0, refound: 0, notRefound: 0, outsideAlgiers: 0, categoryMismatch: 0, moved: 0, coverNotPhoto: 0, coverStock: 0, verified: 0 };
  tx(db, () => {
    for (const v of cat) {
      const subj = `venue:${v.venue_id}`; const notes = []; const conflicts = []; let status = 'partially_verified'; let conf = 0.5;
      const inAlg = v.lat != null && inGeometry({ lat: v.lat, lng: v.lng }, regions.get('algiers'));
      if (v.lat != null && !inAlg) { V.outsideAlgiers++; notes.push('coordinates are outside Algiers province'); }
      const onPh = v.lat != null && placeholderPts.has(`${v.lat.toFixed(6)},${v.lng.toFixed(6)}`);
      if (onPh) {
        V.onPlaceholder++; status = 'needs_review';
        // Look for a genuinely located copy of this venue: Google located listings, Overture, OSM.
        const cands = [];
        for (const p of located) { const s = nameSimilarity(v.name, p.name); if (s >= 0.82) cands.push({ src: 'google', id: p.place_id, name: p.name, lat: p.lat, lng: p.lng, s, category: p.category }); }
        for (const o of ovAll) { const s = nameSimilarity(v.name, o.name); if (s >= 0.85) cands.push({ src: 'overture', id: o.id, name: o.name, lat: o.lat, lng: o.lng, s, category: o.category, conf: o.confidence }); }
        for (const o of osmAll) { const s = nameSimilarity(v.name, o.name); if (s >= 0.85) cands.push({ src: 'osm', id: o.osm_id, name: o.name, lat: o.lat, lng: o.lng, s, category: o.category }); }
        const strong = isGenericName(v.name) ? [] : cands.filter((c) => tokenOverlap(v.name, c.name) >= 0.66).sort((a, b) => b.s - a.s);
        // Two sources agreeing within 150 m, or one exact-name independent source.
        let pick = null;
        for (const c of strong) { const agree = strong.filter((x) => x.src !== c.src && metres(x, c) < 150); if (agree.length) { pick = { ...c, agree: agree.map((x) => x.src) }; break; } }
        if (!pick) pick = strong.find((c) => c.src !== 'google' && c.s >= 0.95) ?? null;
        if (pick) {
          const outside = !inGeometry(pick, regions.get('algiers'));
          prop(subj, 'coordinates', `${v.lat},${v.lng} (Google placeholder point)`, `${pick.lat.toFixed(6)},${pick.lng.toFixed(6)}`, `venue sits on a Google placeholder point; ${pick.src} lists "${pick.name}" here${pick.agree ? ` and ${pick.agree.join(', ')} agree(s) within 150 m` : ''}${outside ? '; this position is OUTSIDE Algiers' : ''}`,
            { candidates: strong.slice(0, 5) }, pick.agree ? 0.85 : 0.7);
          if (outside) V.placeholderOutside++; else V.placeholderResolved++;
          notes.push(`placeholder coordinates; proposed position from ${pick.src}${pick.agree ? ' + ' + pick.agree.join('+') : ''}`);
        } else { V.placeholderUnresolved++; notes.push(isGenericName(v.name) ? 'placeholder coordinates and a generic name: cannot be located; hide from maps' : 'placeholder coordinates; no independent source found: hide from maps until checked'); prop(subj, 'map_visibility', 'shown', 'hidden until located', 'coordinates are a Google placeholder point and no reliable position was found', { candidates: cands.slice(0, 5) }, 0.8); }
      }
      const dups = dupByVenue.get(v.venue_id) ?? [];
      if (dups.length) {
        V.refound++; conf = 0.7;
        const best = dups.sort((a, b) => (b.mscore ?? 0) - (a.mscore ?? 0))[0]; const pi = placeInfo.get(best.place_id);
        const allowed = CAT_KINDS[v.category];
        if (allowed && pi?.kind && !allowed.some((k) => compatible(k, pi.kind)) && pi.kind !== 'other') {
          conflicts.push(`catalogue says ${v.category}, Google says ${best.category}`);
          if (!/google_place_id|phone/.test(best.mmethod ?? '')) {
            // Matched by name only to a different kind of place (the metro station called "Place des
            // Martyrs"): the match is the likelier error, not the catalogue category.
            V.weakMatch = (V.weakMatch ?? 0) + 1;
            prop(subj, 'catalogue_match_quality', `matched by name to ${best.name} (${best.category})`, 'recheck', `matched only by name to a different kind of place (${best.category}); the catalogue category may be right`, { place_id: best.place_id, method: best.mmethod }, 0.6);
          } else V.categoryMismatch++;
          const rvk = decided(subj, 'category');
          if (rvk) { V.categoryReviewed = (V.categoryReviewed ?? 0) + 1; V['category_' + rvk.decision] = (V['category_' + rvk.decision] ?? 0) + 1;
            prop(subj, 'category', v.category, rvk.decision === 'change' ? rvk.value : rvk.decision === 'keep' ? v.category : `${rvk.decision} (${rvk.value})`, revNote(rvk), { automatic: pi.kind, google: best.category, reviewed: { by: rvk.reviewer, at: rvk.reviewed_at, decision: rvk.decision } }, rvk.confidence, true); }
          else if (/google_place_id|phone/.test(best.mmethod ?? '')) prop(subj, 'category', v.category, pi.kind, `catalogue category ${v.category} does not match what the establishment is (${best.category}${pi.evidence.overture ? `; Overture: ${pi.evidence.overture}` : ''})`, { google: best.category, place_type: pi.type, overture: pi.evidence.overture, website_title: pi.evidence.website_title }, pi.evidence.overture ? 0.75 : 0.65);
        }
        if (!onPh && best.lat != null && v.lat != null && LOCATED.has(best.coord_flag) && /google_place_id|phone/.test(best.mmethod ?? '')) {
          const d = metres(best, v);
          if (d > 250) {
            const indep = [ovt.get(best.place_id), osm.get(best.place_id)].filter((x) => x && metres(x, best) < 120);
            V.moved++; conflicts.push(`catalogue position ${Math.round(d)} m from the matched Google listing`);
            const rvc = decided(subj, 'coordinates');
            if (rvc) { V.movedReviewed = (V.movedReviewed ?? 0) + 1; prop(subj, 'coordinates', `${v.lat},${v.lng}`, `${v.lat},${v.lng} (keep; Google ${best.lat.toFixed(6)},${best.lng.toFixed(6)})`, revNote(rvc), { distance_m: Math.round(d), place_id: best.place_id, independent: indep.length, reviewed: { by: rvc.reviewer, at: rvc.reviewed_at } }, rvc.confidence, true); }
            else prop(subj, 'coordinates', `${v.lat},${v.lng}`, `${best.lat.toFixed(6)},${best.lng.toFixed(6)}`, `catalogue pin is ${Math.round(d)} m from the same business on Google (${best.mmethod})${indep.length ? `; ${indep.length} independent source(s) agree with Google` : '; Google only: confirm independently before changing'}`,
              { distance_m: Math.round(d), place_id: best.place_id, independent: indep.length }, indep.length ? 0.8 : 0.55);
          }
        }
        if (!conflicts.length && !onPh && (ovt.has(best.place_id) || osm.has(best.place_id) || enr.get(best.place_id)?.status === 'ok')) { status = 'verified'; conf = 0.85; V.verified++; }
      } else if (!onPh) { V.notRefound++; status = 'needs_review'; notes.push(inAlg ? 'not found by 7,872 Google searches: may be closed, renamed or listed differently' : 'outside the area searched'); }
      const cv = coverBy.get(v.venue_id);
      if (cv && !cv.error) {
        if (cv.stock) { V.coverStock++; prop(subj, 'cover_image', 'stock image', 'replace with a photo of the place', 'cover image comes from a stock photo agency', { url: v.cover_url }, 0.8); }
        else if (cv.kind === 'graphic') { V.coverNotPhoto++; notes.push('cover is a graphic or logo, not a photograph'); prop(subj, 'cover_image', 'graphic/logo', 'a photograph of the place', 'cover image is a graphic (few colours, flat areas), not a photograph', { content: cv.content?.slice(0, 2), pixels: cv.pixels }, 0.7); }
        if (cv.content) notes.push(`cover shows: ${cv.content.slice(0, 2).map((x) => `${x.k} ${x.s}`).join(', ')}`);
      }
      if (conflicts.length && status !== 'needs_review') status = 'needs_review';
      insVer.run(subj, status, null, (CAT_KINDS[v.category] ?? ['other'])[0], conf, JSON.stringify({ refound_by_google: dups.length, cover: !!v.has_cover }), JSON.stringify(conflicts), notes.join('; '));
    }
  });
  stats.catalogue = V; log(`audit: catalogue ${JSON.stringify(V)}`);

  // ---------- 5. Locations: placeholders, search centres, neighbouring provinces ----------
  // Phone and website indexes over Overture: an unlocated Google listing whose phone or own domain is
  // listed by exactly one Overture place (one spot) gets that spot, if the names are compatible.
  const ovByPhone = new Map(); const ovByDomain = new Map();
  const PLATFORM = /facebook|instagram|linktr|google|wa\.me|whatsapp|tiktok|youtube|twitter|x\.com|ouedkniss|jumia|booking|tripadvisor|yassir|heetch|blogspot|wixsite|business\.site/;
  const jarr = (v) => { try { const a = JSON.parse(v ?? '[]'); return Array.isArray(a) ? a : [a]; } catch { return v ? [v] : []; } };
  for (const o of ovAll) {
    for (const ph of jarr(o.phones)) { const k = phoneKey(ph); if (k) (ovByPhone.get(k) ?? ovByPhone.set(k, []).get(k)).push(o); }
    for (const w of jarr(o.websites)) { const k = domainKey(w); if (k && !PLATFORM.test(k)) (ovByDomain.get(k) ?? ovByDomain.set(k, []).get(k)).push(o); }
  }
  const oneSpot = (rows) => rows.length && rows.every((r) => metres(r, rows[0]) < 80) ? rows[0] : null;
  const L = { placeholder: 0, searchCentre: 0, resolvedFromIndependent: 0, byPhone: 0, byDomain: 0, unresolved: 0, neighbouring: 0, tipaza: 0, blida: 0, boumerdes: 0, neighbourUnknown: 0 };
  const communes = db.prepare("select name, geometry from communes where region_id = 'algiers'").all().map((c) => ({ ...c, geometry: JSON.parse(c.geometry) }));
  const comByName = new Map(communes.map((c) => [c.name, c]));
  // name index for Overture / OSM: first distinctive token -> rows
  const tokIdx = new Map(); const addTok = (row) => { for (const t of fold(row.name).split(/[^a-z0-9؀-ۿ]+/).filter((x) => x.length >= 4)) (tokIdx.get(t) ?? tokIdx.set(t, []).get(t)).push(row); };
  for (const o of ovAll) addTok({ ...o, src: 'overture' }); for (const o of osmAll) addTok({ ...o, id: o.osm_id, src: 'osm' });
  tx(db, () => {
    for (const p of P) {
      if (p.coord_flag === 'placeholder_point' || p.coord_flag === 'search_centre') {
        L[p.coord_flag === 'placeholder_point' ? 'placeholder' : 'searchCentre']++;
        const commune = p.commune ?? communeFromAddress(p.address, communes.map((c) => c.name));
        const area = commune && comByName.get(commune)?.geometry;
        const seen = new Set(); const cands = [];
        if (!isGenericName(p.name)) for (const t of fold(p.name).split(/[^a-z0-9؀-ۿ]+/).filter((x) => x.length >= 4)) for (const r of tokIdx.get(t) ?? []) {
          if (seen.has(r.src + r.id)) continue; seen.add(r.src + r.id);
          const s = nameSimilarity(p.name, r.name); if (s < 0.85 || tokenOverlap(p.name, r.name) < 0.66) continue;
          if (area ? !inGeometry(r, area) : !inGeometry(r, regions.get('algiers'))) continue;
          if (metres(r, p) < 300) { L.copiedPlaceholder = (L.copiedPlaceholder ?? 0) + 1; continue; } // same spot as Google's placeholder: not independent
          cands.push({ ...r, s });
        }
        cands.sort((a, b) => b.s - a.s);
        const best = cands[0]; const unique = best && (!cands[1] || cands[1].s < best.s - 0.08 || metres(cands[1], best) < 80);
        // Phone / own-domain match (works for generic names too: the number identifies the business).
        let byKey = null;
        if (!(best && unique)) {
          const pk = p.phone_key ?? phoneKey(p.phone); const dk = p.website ? domainKey(p.website) : null;
          for (const [how, rows] of [['phone', pk ? ovByPhone.get(pk) : null], ['domain', dk && !PLATFORM.test(dk) ? ovByDomain.get(dk) : null]]) {
            const o = rows && oneSpot(rows); if (!o) continue;
            if (area ? !inGeometry(o, area) : !inGeometry(o, regions.get('algiers'))) continue;
            if (metres(o, p) < 300) continue; // Overture copied the same placeholder spot: not independent
            const s = nameSimilarity(p.name, o.name);
            const AR = /[\u0600-\u06FF]/; const crossScript = AR.test(p.name) !== AR.test(o.name);
            if (s < 0.5 && tokenOverlap(p.name, o.name) === 0 && !(how === 'phone' && crossScript)) continue;
            byKey = { ...o, src: 'overture', s, how, crossScript: crossScript && s < 0.5 }; break;
          }
        }
        if (byKey) {
          L.resolvedFromIndependent++; L[byKey.how === 'phone' ? 'byPhone' : 'byDomain']++;
          prop(`place:${p.place_id}`, 'coordinates', `${p.lat},${p.lng} (${p.coord_flag})`, `${byKey.lat.toFixed(6)},${byKey.lng.toFixed(6)}`, `Google gives no real position; Overture lists the same ${byKey.how} for "${byKey.name}" (name ${byKey.s.toFixed(2)}) at one spot${commune ? ` inside ${commune}` : ' inside Algiers'}`,
            { source: 'overture', ref: byKey.id, match: byKey.how, cross_script: byKey.crossScript, category: byKey.category, confidence: byKey.confidence ?? null, commune }, byKey.crossScript ? 0.6 : byKey.s >= 0.8 ? 0.8 : 0.7);
          placeInfo.get(p.place_id)?.notes.push(`position proposed from overture (${byKey.how})`);
        } else if (best && unique) {
          L.resolvedFromIndependent++;
          prop(`place:${p.place_id}`, 'coordinates', `${p.lat},${p.lng} (${p.coord_flag})`, `${best.lat.toFixed(6)},${best.lng.toFixed(6)}`, `Google gives no real position; ${best.src} lists "${best.name}" (name ${best.s.toFixed(2)})${commune ? ` inside ${commune}, the commune in the address` : ' inside Algiers'}`,
            { source: best.src, ref: best.id, category: best.category, confidence: best.confidence ?? null, commune }, best.src === 'overture' && (best.confidence ?? 0) >= 0.7 ? 0.8 : 0.7);
          placeInfo.get(p.place_id)?.notes.push(`position proposed from ${best.src}`);
        } else { L.unresolved++; placeInfo.get(p.place_id)?.notes.push(commune ? `no real position; commune from address: ${commune}` : 'no real position and no commune'); }
      }
      if (p.coord_flag === 'outside_region') {
        L.neighbouring++;
        const reg = inGeometry(p, regions.get('tipaza')) ? 'tipaza' : inGeometry(p, regions.get('blida')) ? 'blida' : BOUMERDES.test(fold(p.address)) || (p.lng > 3.25 && p.lat > 36.6) ? 'boumerdes' : null;
        if (reg) { L[reg]++; prop(`place:${p.place_id}`, 'region_id', p.region_id, reg, reg === 'boumerdes' ? (BOUMERDES.test(fold(p.address)) ? 'address names a commune of Boumerdès' : 'east of the Algiers boundary (Boumerdès side)') : `point lies inside the ${reg} boundary`, { address: p.address, lat: p.lat, lng: p.lng }, reg === 'boumerdes' && !BOUMERDES.test(fold(p.address)) ? 0.7 : 0.9); }
        else L.neighbourUnknown++;
      }
    }
  });
  stats.locations = L; log(`audit: locations ${JSON.stringify(L)}`);

  // ---------- 6. Verification verdict per place ----------
  const offCount = new Map(); for (const r of db.prepare('select place_id, count(distinct source) srcs, count(*) n from offerings group by place_id').all()) offCount.set(r.place_id, r);
  const Vs = {};
  tx(db, () => {
    for (const p of P) {
      const pi = placeInfo.get(p.place_id); const e = enr.get(p.place_id);
      const sources = ['google'];
      if (ovt.has(p.place_id)) sources.push('overture'); if (osm.has(p.place_id)) sources.push('osm'); if (e?.status === 'ok') sources.push('website');
      const notes = [...pi.notes]; const conflicts = [...pi.conflicts];
      if (e?.status === 'dead_domain') notes.push('listed website domain no longer exists');
      let status, conf;
      if (dupOf.has(p.place_id)) { status = 'duplicate'; conf = 0.8; notes.push(`duplicate of place:${dupOf.get(p.place_id)}`); }
      else if (sameVenue.has(p.place_id)) { status = 'in_catalogue'; conf = 0.7; notes.push(`reviewed: same establishment as venue:${sameVenue.get(p.place_id)}`); }
      else if (p.verdict === 'duplicate') { status = 'in_catalogue'; conf = 0.85; notes.push(`already in the catalogue as venue:${p.venue_id}`); }
      else if (p.coord_flag === 'outside_region') { status = 'outside_region'; conf = 0.9; }
      else if (pi.status === 'misclassified') { status = 'misclassified'; conf = 0.75; }
      else if (e?.status === 'dead_domain' && (p.review_count ?? 0) === 0 && !p.hours) { status = 'possibly_inactive'; conf = 0.5; notes.push('dead website, no reviews and no opening hours'); }
      else if (!LOCATED.has(p.coord_flag) || conflicts.length || p.coord_flag === 'boundary_edge') { status = 'needs_review'; conf = 0.4; }
      else if (sources.length >= 2 && !weakName(p.name)) { status = 'verified'; conf = Math.min(0.95, 0.6 + 0.1 * sources.length + ((p.review_count ?? 0) >= 10 ? 0.1 : 0)); }
      else if ((p.review_count ?? 0) >= 10 || p.phone_key || p.hours) { status = 'partially_verified'; conf = 0.6; }
      else { status = 'needs_review'; conf = 0.35; notes.push('Google only, no reviews, no phone, no hours'); }
      Vs[status] = (Vs[status] ?? 0) + 1;
      insVer.run(`place:${p.place_id}`, status, pi.type, pi.kind, +conf.toFixed(2), JSON.stringify(sources), JSON.stringify(conflicts), notes.join('; ') || null);
    }
  });
  stats.verification = Vs; stats.seconds = Math.round((Date.now() - t0) / 1000);
  log(`audit: verification ${JSON.stringify(Vs)} in ${stats.seconds} s`);
  return stats;
}
