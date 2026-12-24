// Tenants confirmed by their parent's own website.
// A restaurant, bar, spa or club that Google lists within 80 m of a hotel or mall is only a lead
// until something independent confirms it. Here the confirmation is first-party: the parent's
// official website (from Overture or the listing) names the tenant. Its position is the parent's
// open-data position (Overture/OSM record of the hotel or mall it is inside, or the parent's live
// catalogue position). The tenant stays its own destination; the parent link is recorded.
// Writes data/exports/tenant_confirmed.jsonl and tenant_checked.jsonl (resumable).
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './db.mjs';
import { inGeometry } from './geo.mjs';
import { tokens, stripDiacritics } from './normalize.mjs';
import { distinct, setPlaceWords, namesAgree } from './dataset.mjs';
import { GeoIndex } from './quality.mjs';
import { catalogueCategory } from './publish.mjs';

const UA = 'PurdayCatalogueBot/1.0 (destination catalogue; https://purday.app)';
const SOCIAL = /facebook\.com|instagram\.com|tiktok\.com|linktr\.ee|wa\.me/i;
const PAGE = /(restaurant|restauration|dining|gastronom|bar|lounge|spa|wellness|bien-etre|loisir|leisure|boutiques|enseignes|stores|shops|magasins|food|cafe|club|piscine|pool|services|nos-|our-)/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) {
  try { const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(15000) }); if (!r.ok) return null; return (await r.text()).slice(0, 800000); } catch { return null; }
}
const textOf = (h) => stripDiacritics(String(h).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ')).toLowerCase();

// Words of the tenant's name that are its own (not trade words, communes, or the parent's name).
export function ownWords(tenant, parent) {
  const p = new Set([...tokens(parent)]);
  return [...distinct(tenant)].filter((w) => !p.has(w) && w.length >= 3);
}
export function namedOnSite(tenant, parent, siteTokens) {
  const own = ownWords(tenant, parent);
  return own.length > 0 && own.every((w) => siteTokens.has(w));
}

export async function tenantTier(db, { log = console.log, minutes = 1e6 } = {}) {
  const until = Date.now() + minutes * 60e3;
  setPlaceWords(db.prepare('select name from communes').all().flatMap((r) => [...tokens(r.name)]));
  const communes = db.prepare("select name, geometry from communes where region_id = 'algiers'").all().map((c) => ({ name: c.name, g: JSON.parse(c.geometry) }));
  const okFile = path.join(DATA, 'exports', 'tenant_confirmed.jsonl'); const chkFile = path.join(DATA, 'exports', 'tenant_checked.jsonl');
  const checked = new Set(); try { for (const l of fs.readFileSync(chkFile, 'utf8').split('\n').filter(Boolean)) checked.add(JSON.parse(l).complex_id); } catch { /* first run */ }
  const cx = db.prepare(`select c.id, c.name, c.place_id, c.type, p.website,
      (select o.websites from links l join overture_places o on o.id = l.ref where l.source = 'overture' and l.place_id = c.place_id) ow,
      (select o.id || '|' || o.lat || '|' || o.lng || '|' || o.retrieved_at from links l join overture_places o on o.id = l.ref where l.source = 'overture' and l.place_id = c.place_id) opos,
      (select o.osm_id || '|' || o.lat || '|' || o.lng || '|' || o.retrieved_at from links l join osm_places o on o.osm_id = l.ref where l.source = 'osm' and l.place_id = c.place_id) mpos,
      (select k.venue_id || '|' || k.lat || '|' || k.lng from catalog k where k.google_place_id = c.place_id) kpos
    from complexes c join places p on p.place_id = c.place_id`).all();
  const leadsOf = db.prepare(`select p.place_id, p.name, v.purday_kind kind, v.place_type type, pp.distance_m from place_parents pp
      join places p on p.place_id = pp.place_id join verification v on v.subject = 'place:' || p.place_id
      where pp.complex_id = ? and pp.distance_m <= 80 and v.status not in ('in_catalogue', 'duplicate', 'outside_region')
        and v.purday_kind in ('food', 'nightlife', 'sport_wellness', 'entertainment', 'culture', 'stay')`);
  // Parents not linked to open data: an OSM or Overture record of the same name within 100 m.
  const osmIx = new GeoIndex(db.prepare('select osm_id id, name, lat, lng, retrieved_at from osm_places').all());
  const ovtIx = new GeoIndex(db.prepare('select id, name, lat, lng, retrieved_at from overture_places').all());
  const ppos = db.prepare('select lat, lng from places where place_id = ?');
  const openNear = (c) => {
    const p = ppos.get(c.place_id); if (!p) return null;
    for (const [ix, src] of [[ovtIx, 'overture'], [osmIx, 'osm']]) {
      const hit = ix.near(p, 100).find(([v]) => namesAgree(c.name, v.name) === true);
      if (hit) return { src, s: `${hit[0].id}|${hit[0].lat}|${hit[0].lng}|${hit[0].retrieved_at ?? ''}` };
    }
    return null;
  };
  const st = { complexes: 0, withSite: 0, sitesRead: 0, leads: 0, confirmed: 0 };
  for (const c of cx) {
    if (Date.now() > until) { log('tenant-tier: time limit, resumes next run'); break; }
    if (checked.has(c.id)) continue;
    st.complexes++;
    const leads = leadsOf.all(c.id); const mark = (extra) => fs.appendFileSync(chkFile, JSON.stringify({ complex_id: c.id, name: c.name, leads: leads.length, ...extra }) + '\n');
    if (!leads.length) { mark({ why: 'no leads' }); continue; }
    const pos = c.opos ? { src: 'overture', s: c.opos } : c.mpos ? { src: 'osm', s: c.mpos } : c.kpos ? { src: 'catalogue', s: c.kpos } : openNear(c);
    if (!pos) { mark({ why: 'parent has no independent position' }); continue; }
    const sites = [...JSON.parse(c.ow || '[]'), c.website].filter((u) => u && !SOCIAL.test(u));
    if (!sites.length) { mark({ why: 'parent has no website' }); continue; }
    st.withSite++; st.leads += leads.length;
    const base = sites[0].split('?')[0];
    const home = await get(base);
    if (!home) { mark({ why: 'parent site did not answer', url: base }); continue; }
    let text = textOf(home); st.sitesRead++;
    const links = [...new Set([...home.matchAll(/href="([^"#]+)"/gi)].map((m) => { try { return new URL(m[1], base).href; } catch { return null; } })
      .filter((u) => u && new URL(u).host === new URL(base).host && PAGE.test(u)))].slice(0, 8);
    // the sitemap reaches dining, spa and shop pages the homepage does not link to
    const sm = await get(new URL('/sitemap.xml', base).href);
    if (sm) for (const m of sm.matchAll(/<loc>([^<]+)<\/loc>/gi)) { const u = m[1].trim(); if (links.length >= 16) break; if (PAGE.test(u) && !links.includes(u) && !/\.xml$/i.test(u)) { try { if (new URL(u).host === new URL(base).host) links.push(u); } catch { /* bad url */ } } }
    for (const u of links) { const h = await get(u); if (h) text += ' ' + textOf(h); await sleep(400); }
    const siteTokens = new Set([...tokens(text)]);
    const [ref, plat, plng, pat] = pos.s.split('|'); const lat = +plat, lng = +plng;
    let n = 0;
    for (const t of leads) {
      if (!namedOnSite(t.name, c.name, siteTokens)) continue;
      const cat = catalogueCategory(t.kind, t.type); if (!cat) continue;
      const com = communes.find((x) => inGeometry({ lat, lng }, x.g))?.name ?? null;
      fs.appendFileSync(okFile, JSON.stringify({
        place_id: t.place_id, gid: t.place_id, name: t.name.trim(), raw_category: cat, lat: +lat.toFixed(7), lng: +lng.toFixed(7), address: com,
        phone: null, website: null, instagram: null, parent: { complex_id: c.id, name: c.name, ref, src: pos.src },
        attributions: [
          { field: 'name', source: 'parent_website', ref: `${base} (site of ${c.name} names "${ownWords(t.name, c.name).join(' ')}")`, licence: "the parent establishment's own website", at: new Date().toISOString() },
          { field: 'position', source: pos.src === 'catalogue' ? 'purday_catalogue' : pos.src, ref: `${ref} (inside ${c.name}; the parent's position)`, licence: pos.src === 'overture' ? 'CDLA-Permissive-2.0' : pos.src === 'osm' ? 'ODbL-1.0' : null, at: pat ?? null },
          { field: 'parent', source: 'purday_discovery', ref: `${c.name}${pos.src === 'catalogue' ? ` (venue ${ref})` : ''}`, licence: null, at: null },
          { field: 'category', source: 'purday', ref: `mapped by Purday from the place type (${t.type})`, licence: null, at: null },
          ...(com ? [{ field: 'address', source: 'geoboundaries', ref: `commune: ${com}`, licence: 'CC BY 4.0', at: null }] : []),
        ],
      }) + '\n');
      n++; st.confirmed++;
    }
    mark({ url: base, pages: links.length + 1, confirmed: n });
    await sleep(800);
  }
  log(`tenant-tier: ${JSON.stringify(st)}`);
  return st;
}
