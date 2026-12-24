// Website-confirmed destinations: Google Maps found them, the business's own website confirms them.
//   identity: the site's title carries the place's distinctive name (namesAgree) AND the site lists
//             the same phone number as the listing;
//   position: an address printed on the site, geocoded with OpenStreetMap Nominatim (ODbL), kept
//             only when it lands within 250 m of where the listing puts the place (a sanity check;
//             the published coordinate is the independent one);
//   facts:    name, phone and website from the business's site; commune from geoBoundaries.
// Writes data/exports/website_confirmed.jsonl (and website_unresolved.jsonl with the reason), which
// `publish --tier website` reads. Nothing from Google is published.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './db.mjs';
import { metres, inGeometry } from './geo.mjs';
import { tokens, phoneKey } from './normalize.mjs';
import { isDestination, namesAgree, setPlaceWords } from './dataset.mjs';
import { catalogueCategory } from './publish.mjs';

const UA = 'PurdayCatalogueBot/1.0 (destination catalogue; https://purday.app)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const STREET = /(\b\d{1,4}\s*,?\s*)?\b(rue|cit[ée]|boulevard|bd|avenue|av\.?|lotissement|lot\.?|route|chemin|ch\.|place|quartier|r[ée]sidence|immeuble|villa|coop[ée]rative|zone)\b[^<>\n|]{4,90}/gi;

export function addressesIn(html, communeNames) {
  const text = String(html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, '\n').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ');
  const out = new Set();
  const ld = [...String(html).matchAll(/"streetAddress"\s*:\s*"([^"]{4,120})"/g)].map((m) => m[1]);
  for (const a of ld) out.add(a.trim());
  for (const m of text.matchAll(STREET)) {
    const s = m[0].replace(/\s+/g, ' ').trim().replace(/[,.;:-]+$/, '');
    if (/@|https?:|\d{2}\s?\d{2}\s?\d{2}\s?\d{2}/.test(s)) continue;
    out.add(s);
  }
  const lower = text.toLowerCase();
  const commune = communeNames.find((c) => lower.includes(c.toLowerCase())) ?? null;
  return { addresses: [...out].slice(0, 4), commune };
}

async function get(url, ms = 15000) {
  try { const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(ms) }); if (!r.ok) return null; const t = await r.text(); return t.slice(0, 600000); } catch { return null; }
}
async function geocode(q) {
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=dz&limit=5&q=${encodeURIComponent(q)}`, { headers: { 'User-Agent': UA } }).catch(() => null);
  await sleep(1100); // Nominatim usage policy: at most one request a second
  if (!r?.ok) return [];
  return (await r.json().catch(() => [])).map((x) => ({ lat: +x.lat, lng: +x.lon, name: x.display_name, osm: `${x.osm_type}/${x.osm_id}`, cls: `${x.category ?? x.class}/${x.type}` }));
}

export async function websiteTier(db, { log = console.log, minutes = 1e6 } = {}) {
  const until = Date.now() + minutes * 60e3;
  setPlaceWords(db.prepare('select name from communes').all().flatMap((r) => [...tokens(r.name)]));
  const communes = db.prepare("select name, geometry from communes where region_id = 'algiers'").all().map((c) => ({ name: c.name, g: JSON.parse(c.geometry) }));
  const E = new Map(db.prepare("select place_id, title, phones, url, fetched_at from enrichment where status = 'ok'").all().map((r) => [r.place_id, r]));
  const P = new Map(db.prepare('select place_id, name, phone_key, lat, lng, coord_flag from places').all().map((r) => [r.place_id, r]));
  const okFile = path.join(DATA, 'exports', 'website_confirmed.jsonl'); const badFile = path.join(DATA, 'exports', 'website_unresolved.jsonl');
  const done = new Set(); for (const f of [okFile, badFile]) { try { for (const l of fs.readFileSync(f, 'utf8').split('\n').filter(Boolean)) done.add(JSON.parse(l).place_id); } catch { /* first run */ } }
  const st = { pool: 0, confirmedIdentity: 0, alreadyDone: 0, published: 0, unresolved: {} };
  const todo = [];
  for (const t of ['verified', 'partially_verified', 'needs_review']) {
    for (const l of fs.readFileSync(path.join(DATA, 'exports', `${t}.jsonl`), 'utf8').split('\n')) {
      if (!l) continue; const r = JSON.parse(l); const p = P.get(r.place_id);
      const kind = r.fields.category.purday_kind, type = r.fields.category.place_type;
      if (!isDestination(kind, type, p.name) || !['ok', 'shared_point'].includes(p.coord_flag)) continue;
      st.pool++; const e = E.get(r.place_id); if (!e) continue;
      const phones = JSON.parse(e.phones || '[]').map(phoneKey);
      if (namesAgree(p.name, e.title || '') !== true || !p.phone_key || !phones.includes(p.phone_key)) continue;
      st.confirmedIdentity++;
      if (done.has(r.place_id)) { st.alreadyDone++; continue; }
      todo.push({ r, p, e, kind, type });
    }
  }
  for (const { r, p, e, kind, type } of todo) {
    if (Date.now() > until) { log('website-tier: time limit, resumes next run'); break; }
    const bad = (why) => { fs.appendFileSync(badFile, JSON.stringify({ place_id: r.place_id, name: p.name, url: e.url, why }) + '\n'); st.unresolved[why] = (st.unresolved[why] ?? 0) + 1; };
    const base = e.url.split('?')[0];
    let html = await get(base);
    if (!html) { bad('site did not answer'); continue; }
    let { addresses, commune } = addressesIn(html, communes.map((c) => c.name));
    if (!addresses.length) {
      const contact = html.match(/href="([^"]*(contact|nous-trouver|localisation|about|a-propos)[^"]*)"/i)?.[1];
      if (contact) { const h2 = await get(new URL(contact, base).href); if (h2) ({ addresses, commune } = addressesIn(h2, communes.map((c) => c.name))); }
    }
    if (!addresses.length) { bad('no address on the site'); continue; }
    let hit = null;
    for (const a of addresses) {
      const res = await geocode(`${a}${commune && !a.toLowerCase().includes(commune.toLowerCase()) ? `, ${commune}` : ''}, Alger`);
      const near = res.map((x) => ({ ...x, d: metres(x, p) })).filter((x) => x.d <= 250).sort((x, y) => x.d - y.d)[0];
      if (near) { hit = { ...near, query: a }; break; }
    }
    if (!hit) { bad('site address does not geocode near the place'); continue; }
    const cat = kind === 'agency' && type === 'travel_agency' ? 'tourism' : catalogueCategory(kind, type);
    if (!cat) { bad('not a venue kind'); continue; }
    const com = communes.find((c) => inGeometry(hit, c.g))?.name ?? null;
    const site = base.replace(/\/+$/, '/');
    fs.appendFileSync(okFile, JSON.stringify({
      place_id: r.place_id, gid: r.place_id, name: p.name.trim(), raw_category: cat, lat: +hit.lat.toFixed(7), lng: +hit.lng.toFixed(7), address: com,
      phone: p.phone_key, website: site, instagram: null, agency: cat === 'tourism',
      attributions: [
        { field: 'name', source: 'website', ref: site, licence: "the business's own website", at: e.fetched_at },
        { field: 'phone', source: 'website', ref: site, licence: "the business's own website", at: e.fetched_at },
        { field: 'website', source: 'website', ref: site, licence: "the business's own website", at: e.fetched_at },
        { field: 'position', source: 'osm_nominatim', ref: `${hit.osm} (geocode of "${hit.query}" from the site, ${Math.round(hit.d)} m from the listing)`, licence: 'ODbL-1.0', at: new Date().toISOString() },
        { field: 'category', source: 'purday', ref: `mapped by Purday from the place type (${type}); the site confirms the business`, licence: null, at: null },
        ...(com ? [{ field: 'address', source: 'geoboundaries', ref: `commune: ${com}`, licence: 'CC BY 4.0', at: null }] : []),
      ],
    }) + '\n');
    st.published++;
  }
  log(`website-tier: ${JSON.stringify(st)}`);
  return st;
}
