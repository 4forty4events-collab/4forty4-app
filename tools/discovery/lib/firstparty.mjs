// First-party verification route and the evidence levels every held candidate is sorted into.
//
//   A  independently corroborated: an open-data record (Overture / OpenStreetMap) agrees on name,
//      kind and position (the existing open, open-pair and in-catalogue routes).
//   B  first-party: the business's own website, an official branch directory or an official
//      complex directory establishes the establishment AND a branch-specific location:
//        L1 coordinates published by the business (JSON-LD geo, an embedded map, a branch directory)
//           within 150 m of the listing -> the business's coordinates are published;
//        L2 the address printed by the business geocodes (OSM Nominatim) within 250 m -> geocode;
//        L3 the printed address shares its street or landmark with the listing's address and names
//           the commune the listing's pin is in -> the listing pin is the position lead;
//        L4 a single-location business (no other listing uses its website) whose own site carries
//           the listing's phone number AND its name AND names the pin's commune -> listing pin.
//      A chain's general website never proves a branch: chains need L1, L2 or L3.
//   C  identity confirmed by the business, location not established.
//   D  unverified lead (Google Maps or another discovery source only).
// A and B may be published; C and D stay in the review queue with the reason recorded.
// Writes data/exports/firstparty_B.jsonl (publish --tier firstparty) and firstparty_levels.csv.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './db.mjs';
import { metres, inGeometry } from './geo.mjs';
import { tokens, phoneKey } from './normalize.mjs';
import { isDestination, namesAgree, setPlaceWords, distinct } from './dataset.mjs';
import { catalogueCategory } from './publish.mjs';
import { addressesIn } from './website-tier.mjs';

const UA = 'PurdayCatalogueBot/1.0 (destination catalogue; https://purday.app)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LOCATED = new Set(['ok', 'shared_point']);

async function get(url, ms = 15000) {
  try { const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(ms) }); if (!r.ok) return null; return (await r.text()).slice(0, 800000); } catch { return null; }
}
async function geocode(q) {
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=dz&limit=5&q=${encodeURIComponent(q)}`, { headers: { 'User-Agent': UA } }).catch(() => null);
  await sleep(1100); // Nominatim policy: one request a second
  if (!r?.ok) return [];
  return (await r.json().catch(() => [])).map((x) => ({ lat: +x.lat, lng: +x.lon, osm: `${x.osm_type}/${x.osm_id}` }));
}

// Coordinates the business itself publishes: JSON-LD geo and embedded Google / OSM maps.
export function siteCoords(html) {
  const out = [];
  const s = String(html);
  for (const m of s.matchAll(/"latitude"\s*:\s*"?(-?\d{1,2}\.\d{3,})"?\s*,\s*"longitude"\s*:\s*"?(-?\d{1,3}\.\d{3,})/g)) out.push({ lat: +m[1], lng: +m[2], how: 'JSON-LD geo' });
  for (const m of s.matchAll(/!2d(-?\d{1,3}\.\d{4,})!3d(-?\d{1,2}\.\d{4,})/g)) out.push({ lat: +m[2], lng: +m[1], how: 'embedded Google map' });
  for (const m of s.matchAll(/[?&](?:q|ll|center)=(-?\d{1,2}\.\d{4,})(?:,|%2C)\s*(-?\d{1,3}\.\d{4,})/g)) out.push({ lat: +m[1], lng: +m[2], how: 'embedded map link' });
  for (const m of s.matchAll(/@(-?\d{1,2}\.\d{4,}),(-?\d{1,3}\.\d{4,}),\d/g)) out.push({ lat: +m[1], lng: +m[2], how: 'map link' });
  for (const m of s.matchAll(/mlat=(-?\d{1,2}\.\d{4,})&(?:amp;)?mlon=(-?\d{1,3}\.\d{4,})/g)) out.push({ lat: +m[1], lng: +m[2], how: 'OpenStreetMap link' });
  return out.filter((c) => c.lat > 35.5 && c.lat < 37.5 && c.lng > 2 && c.lng < 4);
}

export function sitePhones(html) {
  const t = String(html).replace(/<[^>]+>/g, ' ');
  const out = new Set();
  for (const m of t.matchAll(/(?:\+|00)?\s?213[\s.-]?\(?0?\)?[\s.-]?[1-9](?:[\s.-]?\d){7,8}|\b0[1-9](?:[\s.-]?\d){7,8}\b/g)) { const k = phoneKey(m[0]); if (k) out.add(k); }
  for (const m of String(html).matchAll(/tel:([+\d\s.-]{8,20})/g)) { const k = phoneKey(m[1]); if (k) out.add(k); }
  return [...out];
}

export function siteNames(html) {
  const s = String(html);
  const n = [];
  const t = s.match(/<title[^>]*>([^<]{2,160})/i)?.[1]; if (t) n.push(t);
  const og = s.match(/property=["']og:site_name["'][^>]*content=["']([^"']{2,120})/i)?.[1] ?? s.match(/content=["']([^"']{2,120})["'][^>]*property=["']og:site_name/i)?.[1]; if (og) n.push(og);
  const ogt = s.match(/property=["']og:title["'][^>]*content=["']([^"']{2,160})/i)?.[1]; if (ogt) n.push(ogt);
  for (const m of s.matchAll(/"@type"\s*:\s*"(?:Restaurant|LocalBusiness|Hotel|CafeOrCoffeeShop|FoodEstablishment|TravelAgency|Organization|LodgingBusiness|SportsActivityLocation|EntertainmentBusiness)"[^}]{0,400}?"name"\s*:\s*"([^"]{2,120})"/g)) n.push(m[1]);
  return n.map((x) => x.replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").trim());
}

const STREETWORD = /\b(rue|cit[ée]|boulevard|bd|avenue|lotissement|route|chemin|place|quartier|r[ée]sidence|coop[ée]rative|zone|centre commercial|mall|tour|immeuble|villa)\b/i;
// Does a printed address share its street or landmark with the listing's address?
export function streetsAgree(siteAddr, listingAddr) {
  if (!siteAddr || !listingAddr) return false;
  const words = (x) => new Set([...tokens(x)].filter((w) => w.length >= 4 && !/^(rue|cite|boulevard|avenue|route|chemin|place|quartier|residence|lotissement|alger|algiers|algerie|algeria|wilaya|commune|centre|commercial)$/.test(w)));
  const a = words(siteAddr), b = words(listingAddr);
  let shared = 0; for (const w of a) if (b.has(w)) shared++;
  return STREETWORD.test(siteAddr) && shared >= 1;
}

// Official branch directories kept in data/firstparty/directories.json:
// [{ brand, source, url, stores: [{ name, address, lat, lng }] }]
function loadDirectories() {
  try { return JSON.parse(fs.readFileSync(path.join(DATA, 'firstparty', 'directories.json'), 'utf8')); } catch { return []; }
}

export function level(evidence) {
  if (evidence.location && evidence.identity) return 'B';
  if (evidence.identity) return 'C';
  return 'D';
}

export async function firstParty(db, { log = console.log, minutes = 9, concurrency = 6, geocodeBudget = 300 } = {}) {
  const until = Date.now() + minutes * 60e3;
  setPlaceWords(db.prepare('select name from communes').all().flatMap((r) => [...tokens(r.name)]));
  const communes = db.prepare("select name, geometry from communes where region_id = 'algiers'").all().map((c) => ({ name: c.name, g: JSON.parse(c.geometry) }));
  const communeOf = (p) => communes.find((c) => inGeometry(p, c.g))?.name ?? null;
  const E = new Map(db.prepare('select place_id, status, kind, url, title, phones, fetched_at from enrichment').all().map((r) => [r.place_id, r]));
  const P = new Map(db.prepare('select place_id, name, address, phone_key, lat, lng, coord_flag, website from places').all().map((r) => [r.place_id, r]));
  const domainOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return null; } };
  const domainUse = new Map(); for (const e of E.values()) if (e.status === 'ok') { const d = domainOf(e.url); if (d) domainUse.set(d, (domainUse.get(d) ?? 0) + 1); }
  const dirs = loadDirectories();

  const outB = path.join(DATA, 'exports', 'firstparty_B.jsonl');
  const stateFile = path.join(DATA, 'exports', 'firstparty_state.jsonl');
  const done = new Map(); try { for (const l of fs.readFileSync(stateFile, 'utf8').split('\n').filter(Boolean)) { const r = JSON.parse(l); done.set(r.place_id, r); } } catch { /* first run */ }

  const pool = [];
  for (const t of ['verified', 'partially_verified', 'needs_review', 'unlocated', 'publication_ready']) {
    let lines = []; try { lines = fs.readFileSync(path.join(DATA, 'exports', `${t}.jsonl`), 'utf8').split('\n'); } catch { continue; }
    for (const l of lines) {
      if (!l) continue; const r = JSON.parse(l); const p = P.get(r.place_id); if (!p) continue;
      const kind = r.fields.category.purday_kind, type = r.fields.category.place_type;
      if (!isDestination(kind, type, p.name) || distinct(p.name).size === 0) continue;
      if (r.fields.address?.region && r.fields.address.region !== 'algiers') continue;
      pool.push({ r, p, kind, type, tier: t });
    }
  }
  const st = { pool: pool.length, levels: { A: 0, B: 0, C: 0, D: 0 }, reasons: {}, newly: 0, geocodes: 0 };
  const record = (x) => { fs.appendFileSync(stateFile, JSON.stringify(x) + '\n'); done.set(x.place_id, x); };

  const evaluate = async ({ r, p, kind, type, tier }) => {
    const located = LOCATED.has(p.coord_flag);
    const pinCommune = located ? communeOf(p) : null;
    const ev = { place_id: r.place_id, name: p.name, tier, kind, type, identity: null, location: null, reason: null, position: null };
    // Official branch directory: a store of the brand within 200 m (or, for an unlocated listing, the only store whose name/address carries the listing's locality words).
    for (const d of dirs) {
      if (!new RegExp(`\\b${d.brand}\\b`, 'i').test(p.name)) continue;
      const stores = d.stores.filter((s) => s.lat && s.lng).map((s) => ({ ...s, d: metres(s, p) })).sort((a, b) => a.d - b.d);
      const s = stores[0];
      ev.identity = `${d.brand} official branch directory (${d.url})`;
      if (s && s.d <= 200) {
        ev.location = `official directory store "${s.name}" (${s.address}) at ${Math.round(s.d)} m from the listing`;
        ev.position = { lat: s.lat, lng: s.lng, source: 'official_directory', ref: `${d.url} store "${s.name}": ${s.address}`, licence: "the business's own branch directory" };
        ev.directory = d; ev.store = s;
      } else ev.reason = `${d.brand}'s official directory has no store near this listing (nearest ${s ? Math.round(s.d) + ' m, "' + s.name + '"' : 'none with coordinates'})`;
      return ev;
    }
    const e = E.get(r.place_id);
    if (!e) { ev.reason = 'Google Maps listing only: no website or social link to confirm it'; return ev; }
    if (e.status === 'link_only') { ev.reason = `only a ${e.kind} link: its page needs a login to read, so identity and location cannot be confirmed`; return ev; }
    if (e.status !== 'ok') { ev.reason = `website unusable (${e.status})`; return ev; }
    const base = e.url.split('?')[0]; const dom = domainOf(base); const chain = (domainUse.get(dom) ?? 0) > 1;
    let html = await get(base);
    if (!html) { ev.reason = 'website did not answer'; return ev; }
    const contact = [...html.matchAll(/href="([^"#]*(contact|nous-trouver|localisation|trouver|adresse|about|a-propos|location|where)[^"#]*)"/gi)].map((m) => m[1]).slice(0, 2);
    for (const c of contact) { const h2 = await get(new URL(c, base).href); if (h2) html += '\n' + h2; }
    const names = siteNames(html); const phones = sitePhones(html);
    const nameOk = names.some((n) => namesAgree(p.name, n) === true);
    const phoneOk = !!p.phone_key && phones.includes(p.phone_key);
    if (!nameOk && !phoneOk) { ev.reason = 'the website does not carry the listing\'s name or phone number'; return ev; }
    ev.identity = `own website ${base} (${[nameOk && 'name', phoneOk && 'phone'].filter(Boolean).join(' + ')})`;
    const { addresses, commune } = addressesIn(html, communes.map((c) => c.name));
    // L1: coordinates the business publishes
    const coords = siteCoords(html);
    const near = located ? coords.map((c) => ({ ...c, d: metres(c, p) })).filter((c) => c.d <= 150).sort((a, b) => a.d - b.d)[0]
      : (!chain && nameOk && phoneOk && coords.length === 1 && communeOf(coords[0]) ? { ...coords[0], d: null } : null);
    if (near) {
      ev.location = `${near.how} on the business's site${near.d != null ? ` (${Math.round(near.d)} m from the listing)` : ''}`;
      ev.position = { lat: near.lat, lng: near.lng, source: 'website', ref: `${base} (${near.how})`, licence: "facts from the business's own website" };
      return ev;
    }
    if (located) {
      // L3: the printed address shares its street with the listing and names the pin's commune
      const a3 = addresses.find((a) => streetsAgree(a, p.address) && pinCommune && (commune === pinCommune || a.toLowerCase().includes(pinCommune.toLowerCase())));
      if (a3) {
        ev.location = `address on the business's site ("${a3}") matches the listing's street and commune ${pinCommune}`;
        ev.position = { lat: p.lat, lng: p.lng, source: 'google_maps_lead', ref: `listing pin; confirmed by the address on ${base}: "${a3}"`, licence: 'position lead only; location confirmed by the business' };
        return ev;
      }
      // L4: single-location business: phone + name on its own site, site names the pin's commune
      if (!chain && nameOk && phoneOk && pinCommune && commune === pinCommune) {
        ev.location = `single-location business: its site carries the listing's name and phone and names ${pinCommune}, the commune of the pin`;
        ev.position = { lat: p.lat, lng: p.lng, source: 'google_maps_lead', ref: `listing pin; ${base} carries the same name and phone and names ${pinCommune}`, licence: 'position lead only; location confirmed by the business' };
        return ev;
      }
    }
    // L2: geocode the printed address (budgeted: Nominatim allows one request a second)
    for (const a of addresses.slice(0, 2)) {
      if (st.geocodes >= geocodeBudget) break;
      st.geocodes++;
      const res = await geocode(`${a}${commune && !a.toLowerCase().includes(commune.toLowerCase()) ? `, ${commune}` : ''}, Alger`);
      const hit = located ? res.map((x) => ({ ...x, d: metres(x, p) })).filter((x) => x.d <= 250).sort((x, y) => x.d - y.d)[0] : null;
      if (hit) {
        ev.location = `address on the business's site ("${a}") geocodes ${Math.round(hit.d)} m from the listing`;
        ev.position = { lat: hit.lat, lng: hit.lng, source: 'osm_nominatim', ref: `${hit.osm} (geocode of "${a}" from ${base})`, licence: 'ODbL-1.0' };
        return ev;
      }
    }
    ev.reason = chain ? 'a shared (chain) website: it does not establish this branch\'s location' : !located ? 'listing has no reliable pin and the site publishes no coordinates' : addresses.length ? 'the address on the site does not match the listing\'s street or commune' : 'no address on the site';
    return ev;
  };

  const todo = pool.filter((x) => !done.has(x.r.place_id));
  let i = 0;
  const worker = async () => {
    while (i < todo.length && Date.now() < until) {
      const x = todo[i++];
      const ev = await evaluate(x);
      ev.level = level(ev); ev.checked_at = new Date().toISOString(); ev.parent = ev.store?.parent ?? null; ev.directory_url = ev.directory?.url ?? null;
      record({ ...ev, directory: undefined, store: undefined });
      st.newly++;
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));
  // Level-B records become publication candidates (rebuilt from the saved state every run).
  const byId = new Map(pool.map((x) => [x.r.place_id, x]));
  const lines = [];
  for (const ev of done.values()) {
    if (ev.level !== 'B') continue;
    const x = byId.get(ev.place_id); if (!x) continue;
    const agency = x.kind === 'agency' && x.type === 'travel_agency';
    const cat = agency ? 'tourism' : catalogueCategory(x.kind, x.type);
    if (!cat) continue;
    const com = communeOf(ev.position);
    const parent = ev.parent ?? null;
    lines.push(JSON.stringify({
      place_id: ev.place_id, gid: ev.place_id, name: x.p.name.trim(), raw_category: cat, lat: +ev.position.lat.toFixed(7), lng: +ev.position.lng.toFixed(7),
      address: [parent, com].filter(Boolean).join(', ') || null, phone: x.p.phone_key, website: ev.directory_url ?? (E.get(ev.place_id)?.url?.split('?')[0] ?? null), instagram: null, agency,
      level: 'B', identity: ev.identity, location: ev.location,
      attributions: [
        { field: 'name', source: ev.directory_url ? 'official_directory' : 'website', ref: ev.identity, licence: "the business's own published information", at: ev.checked_at },
        { field: 'position', source: ev.position.source, ref: ev.position.ref, licence: ev.position.licence, at: ev.checked_at },
        { field: 'category', source: 'purday', ref: `mapped by Purday from the place type (${x.type})`, licence: null, at: null },
        { field: 'verification', source: 'purday_discovery', ref: `level B (first-party): ${ev.identity}; ${ev.location}`, licence: null, at: ev.checked_at },
        ...(com ? [{ field: 'address', source: 'geoboundaries', ref: `commune: ${com}`, licence: 'CC BY 4.0', at: null }] : []),
        ...(parent ? [{ field: 'parent', source: ev.directory_url ? 'official_directory' : 'website', ref: parent, licence: null, at: ev.checked_at }] : []),
      ],
    }));
  }
  fs.writeFileSync(outB, lines.join('\n') + (lines.length ? '\n' : ''));
  st.candidatesB = lines.length;
  for (const v of done.values()) { st.levels[v.level]++; if (v.reason && v.level !== 'B') st.reasons[v.reason.replace(/\(.*\)|".*"/g, '').trim()] = (st.reasons[v.reason.replace(/\(.*\)|".*"/g, '').trim()] ?? 0) + 1; }
  st.remaining = todo.length - st.newly;
  log(`first-party: ${JSON.stringify(st)}`);
  return st;
}
