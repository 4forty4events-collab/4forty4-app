#!/usr/bin/env node
// Every record of the research package, held against what we already know: the live catalogue, and what our own collection
// has found (Google Maps for discovery; Overture and OpenStreetMap as independent sources). Local; writes nothing online.
//
// verdict  live       it is a place we have (its facts may enrich it, its outings can be used)
//          ready      not in the catalogue; high confidence, or medium and confirmed by an independent open source; placed
//          verify     medium, or not placed: somebody must confirm it first
//          duplicate  looks like a place we have, not surely           closed   may have shut
//          low        stays outside, whatever else is known            notplace an event or an area, not somewhere to pin
import fs from 'node:fs'; import path from 'node:path'; import { DatabaseSync } from 'node:sqlite';
import { loadPackage, liveVenues, WORK, ROOT } from './package.mjs'; import { nameSimilarity, tokens, addPlaceWords } from '../discovery/lib/normalize.mjs'; import { distinct, namesAgree, setPlaceWords } from '../discovery/lib/dataset.mjs'; import { metres } from '../discovery/lib/geo.mjs';

const FAM = { restaurant: 'eat', fine_dining: 'eat', cafe: 'eat', tea_room: 'eat', patisserie: 'eat', rooftop: 'eat', lounge: 'eat', bar: 'eat', nightclub: 'eat', live_music: 'eat', cabaret: 'eat', beach_club: 'eat', nightlife: 'eat', food: 'eat', hotel: 'stay', stay: 'stay', accommodation: 'stay', spa: 'well', wellness: 'well', shopping_mall: 'shop', shopping: 'shop', market: 'shop', souk: 'shop', travel: 'agency' }; const fam = (c) => FAM[c] ?? 'see';
export const PRECISE = { exact: 250, approximate: 1500 };
const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
// What stands in brackets is a second name only when it is not the building it is in: "Maharaja (Park Mall)" is not the mall.
const HOST = /mall|hotel|h[oô]tel|sheraton|marriott|mercure|holiday|ibis|novotel|sofitel|hilton|hyatt|tulip|four points|resort|palais des congr|onci|centre commercial|complexe/i;
const names = (r) => [r.name.includes('(') ? null : r.name, r.name_alt?.fr, r.name_alt?.ar, r.name_alt?.en, String(r.name).replace(/\s*\(.*?\)\s*/g, ' ').trim(), ((x) => (x && !HOST.test(x) && fam(r.primary_category) === 'see' ? x : null))((String(r.name).match(/\((.*?)\)/) ?? [])[1])].filter((x) => x && x.length > 2);
// Is `v` (name, kind, place) the record `r`? Position when the record is placed; otherwise the name must be nearly identical and unusual enough in its city.
export function sameAs(r, v, d) {
  const N = names(r); const s = Math.max(...N.map((n) => nameSimilarity(n, v.name))); const agree = N.some((n) => namesAgree(n, v.name) === true); const own = N.some((n) => distinct(n).size > 0); const kin = fam(r.primary_category) === fam(v.category); if (!own || (!agree && s < 0.93)) return 0; if (!kin) return 0;
  const p = r.location?.precision; if (d != null && PRECISE[p]) { if (d > PRECISE[p] * 2) return 0; return d <= PRECISE[p] ? (s >= 0.8 ? 0.95 : agree && kin ? 0.8 : 0) : s >= 0.93 && kin ? 0.75 : 0; }
  return s >= 0.95 && kin ? 0.9 : s >= 0.88 && agree && kin ? 0.75 : 0;
}
// Joined to a live row by us (not by the researcher) only when the name is all but the same; anything looser is a question for a person.
export const sure = (r, name) => names(r).some((n) => nameSimilarity(n, name) >= 0.95);
export function verdictOf(r, m) {
  const c = r.verification.confidence; if (r.verification.operating_status === 'possibly_closed') return 'closed'; if (r.record_type && /event|festival/.test(r.record_type)) return 'notplace'; if (m.live) return c === 'low' && !m.given ? 'low' : 'live'; if (c === 'low') return 'low'; if (m.maybe) return 'duplicate';
  return m.placed && (c === 'high' || m.open) ? 'ready' : 'verify';
}
export async function matchAll({ log = console.log } = {}) {
  const P = loadPackage(); const live = (await liveVenues()).filter((v) => v.name); const byId = new Map(live.map((v) => [v.id, v])); const db = new DatabaseSync(path.join(ROOT, 'tools', 'discovery', 'data', 'discovery.sqlite'), { readOnly: true });
  const com = db.prepare('select name from communes').all().map((r) => r.name); addPlaceWords(com); setPlaceWords(com.flatMap((n) => [...tokens(n)]));
  const cityKey = (c) => fold(c).replace(/ /g, '-'); const groups = {}; const put = (k, x) => (groups[k] ??= []).push(x); live.forEach((v) => put(`live|${cityKey(v.city)}`, { ref: v.id, name: v.name, category: v.category, lat: v.latitude, lng: v.longitude }));
  const REG = { djanet: 'illizi', timimoun: 'adrar' }; const reg = (c) => REG[c] ?? c; const out = [];
  for (const city of [...new Set(P.places.map((r) => r.city))]) {
    const L = groups[`live|${city}`] ?? []; const nearLive = city === 'algiers' ? L : [...L, ...live.filter((v) => cityKey(v.city) !== city && v.latitude != null).map((v) => ({ ref: v.id, name: v.name, category: v.category, lat: v.latitude, lng: v.longitude, other: true }))];
    const G = db.prepare("select place_id ref, name, category, lat, lng, status from places where region_id = ? and lat is not null").all(reg(city)); const O = [...db.prepare('select id ref, name, category, lat, lng from overture_places where region_id = ? and confidence >= 0.6').all(reg(city)).map((x) => ({ ...x, src: 'overture' })), ...db.prepare('select osm_id ref, name, category, lat, lng from osm_places where region_id = ?').all(reg(city)).map((x) => ({ ...x, src: 'osm' }))];
    const index = (A) => { const m = new Map(); for (const x of A) { if (!x.name) continue; for (const t of distinct(x.name)) { const k = t.slice(0, 4); (m.get(k) ?? m.set(k, new Set()).get(k)).add(x); } } return m; }; const iL = index(nearLive); const iG = index(G); const iO = index(O);
    const find = (r, idx, need) => { const seen = new Set(); let best = null; const at = r.location?.lat != null && PRECISE[r.location.precision] ? r.location : null; for (const n of names(r)) for (const t of distinct(n)) for (const x of idx.get(t.slice(0, 4)) ?? []) { if (seen.has(x)) continue; seen.add(x); const d = at && x.lat != null ? metres(at, x) : null; if (x.other && (d == null || d > 1500)) continue; const s = sameAs(r, x, d); if (s >= need && (!best || s > best.s || (s === best.s && (d ?? 9e9) < (best.d ?? 9e9)))) best = { ...x, s, d }; else if (s >= need && best && s === best.s && x.ref !== best.ref && at == null) best = { ...best, twin: true }; } return best; };
    for (const r of P.places.filter((x) => x.city === city)) {
      const given = r.existing_venue_id && byId.has(r.existing_venue_id) ? r.existing_venue_id : null; const l = given ? null : find(r, iL, 0.75); const g = find(r, iG, 0.9); const o = find(r, iO, 0.9); const m = { given, live: given ?? (l && l.s >= 0.9 && !l.twin && sure(r, l.name) ? l.ref : null), maybe: l && (l.s < 0.9 || l.twin || !sure(r, l.name)) ? l.ref : null, google: g && !g.twin ? g.ref : null, open: o && !o.twin ? { src: o.src, ref: o.ref, lat: o.lat, lng: o.lng } : null };
      // A position is taken from an open source or the research; Google's is not published.
      m.placed = m.open ? { lat: m.open.lat, lng: m.open.lng, from: `${m.open.src}:${m.open.ref}` } : r.location?.precision === 'exact' && r.location.lat != null ? { lat: r.location.lat, lng: r.location.lng, from: r.sources.find((s) => s.id === r.location.source_id)?.url ?? 'research' } : null; if (g?.status && /permanent/i.test(g.status)) m.shut = true;
      out.push({ id: r.id, city, name: r.name, kind: r.primary_category, confidence: r.verification.confidence, verdict: m.shut ? 'closed' : verdictOf(r, m), ...m });
    }
  }
  const T = {}; for (const x of out) (T[x.city] ??= {})[x.verdict] = ((T[x.city] ??= {})[x.verdict] ?? 0) + 1; fs.mkdirSync(WORK, { recursive: true }); fs.writeFileSync(path.join(WORK, 'matches.json'), JSON.stringify(out)); const n = (f) => out.filter(f).length;
  log(`matched ${out.length}: ${JSON.stringify(out.reduce((a, x) => ({ ...a, [x.verdict]: (a[x.verdict] ?? 0) + 1 }), {}))}; links given ${n((x) => x.given)}, found ${n((x) => x.live && !x.given)}; also seen by our Google collection ${n((x) => x.google)}, by open data ${n((x) => x.open)}`); console.table(T); return out;
}
if (process.argv[1]?.endsWith('match.mjs')) await matchAll();
