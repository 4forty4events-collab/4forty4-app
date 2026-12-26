// node tools/discovery/scripts/catalogue-audit.mjs
// Classifies every leftover of the discovery phase, one row per record, with a reason:
//   possible matches, likely duplicate pairs, placeholder points, neighbouring wilayas,
//   search-centre points, and the hidden (stub) venues. Reads local files; changes nothing.
//   -> data/quality/audit/<group>.csv, data/quality/audit/summary.json, data/quality/position.json
//      (what catalogue-quality.mjs needs: live venues nobody can locate, and proven doubles)
import fs from 'node:fs'; import { DatabaseSync } from 'node:sqlite';
import { classify, fold } from '../lib/inclusion.mjs'; import { codeDistance, codeIn, samePlace, wilayaByTown } from '../lib/leftovers.mjs';
const D = 'tools/discovery/data/'; const OUT = `${D}quality/audit/`; fs.mkdirSync(OUT, { recursive: true });
const db = new DatabaseSync(`${D}discovery.sqlite`, { readOnly: true }); const all = (s, ...a) => db.prepare(s).all(...a);
const live = JSON.parse(fs.readFileSync(`${D}quality/live.json`, 'utf8')); const byId = new Map(live.map((v) => [v.id, v])); const byPid = new Map(live.filter((v) => v.google_place_id).map((v) => [v.google_place_id, v]));
const metres = (a, b) => { const k = Math.PI / 180; const x = (b.lng - a.lng) * k * Math.cos(((a.lat + b.lat) / 2) * k); return Math.hypot(x, (b.lat - a.lat) * k) * 6371000; };
const KIND = [['stay', /hotel|hebergement|auberge|maison d.hotes|residence|appart|villa|location de (maison|vacan)|فندق/], ['agency', /agence de voyage|voyagiste|visites/], ['food', /restau|pizz|burger|cafe|cafet|salon de the|patiss|boulang|glac|creper|snack|traiteur|sandwich|grill|مطعم|مقهى/], ['nature', /parc|jardin|plage|foret|belvedere|square|place publique/], ['fitness', /gym|fitness|sport|stade|piscine|terrain|martiaux|yoga|spa|hammam|bien-etre/], ['culture', /musee|mosquee|monument|theatre|cinema|culturel|histori|galerie|touristi|bibliotheque|eglise/], ['shop', /magasin|boutique|marche|centre commercial|librairie|parfum|superette|epicerie|vetement|supermarche/], ['school', /ecole|universite|creche|formation|institut/], ['transport', /station|gare|arret|metro|tram|telepher|parking/], ['health', /pharmac|clinique|medec|hopital|dentiste/]];
const CAT = { restaurant: 'food', cafe: 'food', hotel: 'stay', travel: 'agency', outdoor: 'nature', sports: 'fitness', wellness: 'fitness', culture: 'culture', tourism: 'culture', entertainment: 'culture', shopping: 'shop', nightlife: 'food' };
const kindOf = (c) => KIND.find(([, re]) => re.test(fold(c)))?.[0] ?? 'other'; const place = (p) => ({ name: p.name, kind: kindOf(p.category), phone: p.phone_key || null, lat: p.lat, lng: p.lng }); const venue = (v) => ({ name: v.name, kind: CAT[v.category] ?? 'other', phone: String(v.contact_phone ?? '').replace(/\D/g, '').slice(-9) || null, lat: v.latitude, lng: v.longitude });
const csv = (n, rows) => { if (!rows.length) return; const k = Object.keys(rows[0]); fs.writeFileSync(`${OUT}${n}.csv`, `\ufeff${[k.join(','), ...rows.map((r) => k.map((c) => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n')}`); };
const summary = {}; const put = (group, rows) => { csv(group, rows); const n = {}; for (const r of rows) n[r.class] = (n[r.class] ?? 0) + 1; summary[group] = { total: rows.length, live: rows.filter((r) => r.live).length, ...n }; };
const reviewed = new Map(all("select subject, field, proposed_value, reason from proposals where status = 'reviewed'").map((r) => [`${r.field}|${r.subject}`, r]));
const P = new Map(all('select place_id, name, category, address, phone_key, lat, lng, coord_flag, review_count, website from places').map((p) => [p.place_id, p]));
const suits = (p) => { const c = { agency: 'travel', food: 'restaurant', stay: 'hotel', nature: 'outdoor', fitness: 'sports', culture: 'culture', shop: 'shopping' }[kindOf(p.category)]; if (!c) return { decision: 'hide', reason: 'not a place people go out to' }; return classify({ name: p.name, category: c, website: p.website }, { category: p.category, review_count: p.review_count }); };

// 1. possible matches: is the discovered place the venue we already have?
const matches = all("select m.*, k.name kname from matches m left join catalog k on k.venue_id = m.venue_id where m.verdict = 'possible'").map((m) => {
  const p = P.get(m.place_id); const v = byId.get(m.venue_id); const hand = reviewed.get(`catalogue_match|place:${m.place_id}`); let d;
  if (hand && !/needs_review/.test(hand.proposed_value)) d = { class: /^venue/.test(hand.proposed_value) ? 'same' : 'distinct', reason: `looked at by hand: ${hand.reason}`, confidence: 0.9 };
  else if (!v) d = { class: 'distinct', reason: 'the venue it resembled is no longer public', confidence: 0.9 };
  else d = samePlace(place(p), venue(v), v.latitude == null ? 1e6 : metres(p, { lat: v.latitude, lng: v.longitude }));
  const known = byPid.get(m.place_id); if (known && known.id !== m.venue_id) d = { class: d.class === 'same' ? 'same_as_two' : 'distinct', reason: d.class === 'same' ? `${d.reason}; both are public today` : 'already public as its own listing', confidence: d.confidence };
  return { place_id: m.place_id, name: p.name, source_class: p.category, venue_id: m.venue_id, venue: v?.name ?? m.kname, venue_category: v?.category, live: known?.id ?? '', ...d };
});
put('possible-matches', matches);

// 2. likely duplicates inside the discovery data. They matter to visitors when both are public.
const pairs = all('select * from internal_dupes').map((r) => {
  const a = P.get(r.a); const b = P.get(r.b); const hand = [`${r.a}|${r.b}`, `${r.b}|${r.a}`].map((k) => reviewed.get(`dedupe|pair:${k}`)).find(Boolean); const handDup = [r.a, r.b].map((k) => reviewed.get(`duplicate_of|place:${k}`)).find((x) => x && [r.a, r.b].includes(x.proposed_value)); let d;
  if (handDup) d = { class: 'same', reason: `looked at by hand: ${handDup.reason}`, confidence: 0.9 }; else if (hand?.proposed_value === 'distinct') d = { class: 'distinct', reason: `looked at by hand: ${hand.reason}`, confidence: 0.9 }; else if (hand) d = { class: 'person', reason: `looked at by hand: ${hand.reason}`, confidence: 0.5 };
  else d = samePlace(place(a), place(b), metres(a, b));
  const va = byPid.get(r.a); const vb = byPid.get(r.b); return { a: r.a, name_a: a.name, class_a: a.category, b: r.b, name_b: b.name, class_b: b.category, venue_a: va?.id ?? '', venue_b: vb?.id ?? '', live: va && vb ? 'both' : '', ...d };
});
put('duplicate-pairs', pairs);

// 3. placeholder points: Google knows the town, not the spot.
const fixed = new Map(all("select subject, proposed_value, confidence, reason from proposals where field = 'coordinates'").map((r) => [r.subject, r]));
const located = (p, v) => { const f = fixed.get(`place:${p.place_id}`) ?? (v && fixed.get(`venue:${v.id}`)); if (!f || f.confidence < 0.8) return null; const [lat, lng] = f.proposed_value.split(',').map(Number); const by = codeIn(p.address) ? codeDistance(p.address, lat, lng) : null;
  // a name can match the wrong branch: the new point must be in the town the address names
  return { ...f, plausible: by != null ? by < 3000 : metres(p, { lat, lng }) < 3000, m: Math.round(metres(p, { lat, lng })) }; };
const ph = all("select place_id from places where coord_flag = 'placeholder_point'").map(({ place_id }) => {
  const p = P.get(place_id); const v = byPid.get(place_id); const f = located(p, v); const fit = suits(p); const street = !codeIn(p.address) && /\d|\brue\b|avenue|\bav\b|\bbd\b|boulevard|route|\bcite\b/.test(fold(p.address).replace(/\b\d{5}\b/g, ''));
  const d = f?.plausible ? { class: 'located', reason: `an independent source places it at ${f.proposed_value}, in the same town`, confidence: f.confidence } : fit.decision === 'hide' ? { class: 'not_for_purday', reason: fit.reason, confidence: 0.85 }
    : street ? { class: 'address_only', reason: 'a street address, but no position: findable by a person, not on a map', confidence: 0.8 } : { class: 'unlocatable', reason: 'only a town is known: nobody could be sent there', confidence: 0.9 };
  return { place_id, name: p.name, source_class: p.category, address: p.address, reviews: p.review_count, live: v?.id ?? '', ...d };
});
put('placeholder-points', ph);

// 4. neighbouring wilayas: real places, filed under the wrong region.
const region = new Map(all("select subject, proposed_value from proposals where field = 'region_id'").map((r) => [r.subject.slice(6), r.proposed_value]));
const out = all("select place_id from places where coord_flag = 'outside_region'").map(({ place_id }) => {
  const p = P.get(place_id); const v = byPid.get(place_id); const byPoint = region.get(place_id); const byTown = wilayaByTown(p.address); const w = byPoint ?? byTown; const fit = suits(p);
  return { place_id, name: p.name, source_class: p.category, address: p.address, live: v?.id ?? '', wilaya: w ?? '', relevant: fit.decision === 'hide' ? 'no' : 'yes', class: w ?? 'unknown', reason: byPoint && byTown ? (byPoint === byTown ? 'boundary and address agree' : `boundary says ${byPoint}, address says ${byTown}`) : byPoint ? 'inside that boundary' : byTown ? 'its address names that town' : 'neither boundary nor address settles it', confidence: byPoint && byTown ? (byPoint === byTown ? 0.95 : 0.6) : byPoint ? 0.9 : byTown ? 0.75 : 0.2 };
});
put('neighbouring-wilayas', out);

// 5. points equal to one of our own search centres: Google's echo, or the real spot?
const sc = all("select place_id from places where coord_flag = 'search_centre'").map(({ place_id }) => {
  const p = P.get(place_id); const v = byPid.get(place_id); const f = located(p, v); const off = codeDistance(p.address, p.lat, p.lng); const twin = v && v.latitude != null ? metres(p, { lat: v.latitude, lng: v.longitude }) : null;
  const d = off != null && off <= 150 ? { class: 'real', reason: `the plus code in its own address is ${Math.round(off)} m from this point`, confidence: 0.85 } : off != null ? { class: 'wrong', reason: `the plus code in its address is ${Math.round(off)} m away`, confidence: 0.85 }
    : f?.plausible && f.m > 150 ? { class: 'person', reason: `another source puts it ${f.m} m away, at ${f.proposed_value}`, confidence: 0.5 }
    : twin != null && twin <= 15 ? { class: 'real', reason: 'we had searched at the pin it already had in our catalogue: the match is our own doing, not an echo', confidence: 0.7 } : { class: 'unproven', reason: 'an address without a plus code: nothing confirms or contradicts the point', confidence: 0.4 };
  return { place_id, name: p.name, source_class: p.category, address: p.address, lat: p.lat, lng: p.lng, venue_moved_m: twin == null ? '' : Math.round(twin), live: v?.id ?? '', ...d };
});
put('search-centre', sc);

// 6. the hidden records (is_stub): scaffolding for events, or listings withdrawn on purpose.
const KEY = (n) => fold(n).replace(/[^\p{L}\p{N}]+/gu, '');
// decisions made one by one on named businesses stay out of git, like config/catalogue-reviewed.json
const looked = (() => { try { return JSON.parse(fs.readFileSync(`${D}quality/stubs-reviewed.json`, 'utf8')); } catch { return {}; } })();
const stubs = JSON.parse(fs.readFileSync(`${D}quality/stubs.json`, 'utf8')).map((s) => {
  const twin = live.filter((v) => KEY(v.name) === KEY(s.name) || (s.latitude != null && v.latitude != null && samePlace(venue(s), venue(v), metres({ lat: s.latitude, lng: s.longitude }, { lat: v.latitude, lng: v.longitude })).class === 'same'))[0]; const p = P.get(s.google_place_id); const fit = classify({ ...s, organizer_id: null, last_curated_at: null }, p ? { category: p.category, review_count: p.review_count } : null);
  const rental = /studio|appart|apartment|\bf3\b|\bt4\b|close to the metro/.test(fold(s.name)); const trade = looked[s.id];
  const d = s.source === 'manual' ? { class: 'event_scaffold', reason: `only the name an event was typed with (${s.events ?? 0} event${s.events === 1 ? '' : 's'}): no position; keep hidden while the event record points to it`, confidence: 0.95 }
    : twin ? { class: 'double', reason: `the public listing is "${twin.name}"`, confidence: 0.9 } : rental ? { class: 'not_for_purday', reason: 'a private holiday let', confidence: 0.95 } : trade ? { class: 'not_for_purday', reason: trade, confidence: 0.9 }
    : fit.decision === 'hide' ? { class: 'not_for_purday', reason: fit.reason, confidence: 0.85 } : { class: 'person', reason: 'withdrawn earlier; nothing public replaces it: worth one look before it stays hidden', confidence: 0.5 };
  return { venue_id: s.id, name: s.name, category: s.category, source: s.source, live: '', twin: twin?.id ?? '', ...d };
});
put('hidden-stubs', stubs);

// What the catalogue rule must know: public venues nobody can locate, and proven doubles.
const placeAt = new Map(ph.map((r) => [r.place_id, r])); const position = {};
for (const v of live) { const r = placeAt.get(v.google_place_id); if (r && r.class !== 'located') { const p = P.get(v.google_place_id); const own = v.latitude != null && metres(p, { lat: v.latitude, lng: v.longitude }) > 60; if (!own) position[v.id] = { rule: 'no-location', reason: r.class === 'address_only' ? 'its point on the map is only the town\'s: needs a real position' : 'nobody knows where it is: its point on the map is only the town\'s', address: r.class === 'address_only' }; } }
const doubles = [...pairs.filter((r) => r.live && r.class === 'same').map((r) => [r.venue_a, r.venue_b, r.reason]), ...matches.filter((r) => r.class === 'same_as_two').map((r) => [r.live, r.venue_id, r.reason])];
const pins = Object.fromEntries(sc.filter((r) => r.live && ['wrong', 'person'].includes(r.class)).map((r) => [r.live, `its pin is in doubt: ${r.reason}`]));
const towns = Object.fromEntries(out.filter((r) => r.live).map((r) => [r.live, { wilaya: r.wilaya, town: (/([^,]+?)(?:\s\d{5})?$/.exec(r.address)?.[1] ?? '').trim() }]));
fs.writeFileSync(`${D}quality/position.json`, JSON.stringify({ position, doubles, towns, pins }, null, 1)); summary.public_effect = { without_a_position: Object.keys(position).length, doubles: doubles.length };
fs.writeFileSync(`${OUT}summary.json`, JSON.stringify(summary, null, 1)); console.log(JSON.stringify(summary, null, 1));
