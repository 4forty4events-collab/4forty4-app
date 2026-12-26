// node tools/discovery/scripts/image-audit.mjs
// What photographs exist, where they came from, and which covers need a look. Reads local files
// only; changes nothing. -> data/quality/audit/{covers,cover-gaps}.csv, images.json, cover-queue.json
import fs from 'node:fs'; import { DatabaseSync } from 'node:sqlite'; import { coverDoubt } from '../lib/covers.mjs';
const D = 'tools/discovery/data/'; const read = (f) => JSON.parse(fs.readFileSync(D + f, 'utf8')); const db = new DatabaseSync(`${D}discovery.sqlite`, { readOnly: true });
const live = read('quality/live.json'); const dec = new Map(read('quality/decisions.json').map((d) => [d.id, d])); const seen = new Map(read('reports/catalogue-covers.json').map((c) => [c.venue_id, c]));
const by = new Map(); for (const v of live) if (v.cover_image_url) (by.get(v.cover_image_url) ?? by.set(v.cover_image_url, []).get(v.cover_image_url)).push(v);
const origin = (u) => { const h = new URL(u).host; return h.endsWith('r2.dev') ? (u.includes('/google/') ? 'stored: Google Maps' : 'stored: uploaded or first-party') : h.includes('wikimedia') ? 'Wikimedia Commons' : 'hot-linked from another site'; };
const kept = (v) => dec.get(v.id)?.decision !== 'hide'; const rows = live.filter((v) => v.cover_image_url).map((v) => {
  const c = seen.get(v.id); const fresh = !!c?.content && c.cover_url === v.cover_image_url; const twins = by.get(v.cover_image_url).filter((x) => x.id !== v.id);
  let d = twins.length ? { reason: `the same picture as "${twins[0].name}"`, confidence: 0.9 } : fresh ? coverDoubt(dec.get(v.id)?.to ?? v.category, c) : null; const o = origin(v.cover_image_url);
  if (!d && o.startsWith('hot-linked')) d = { reason: 'served from the business\'s own site: it can vanish or change without notice', confidence: 0.6 };
  return { venue_id: v.id, name: v.name, category: dec.get(v.id)?.to ?? v.category, origin: o, url: v.cover_image_url, stays_public: kept(v) ? 'yes' : 'no', labels: fresh ? c.content.map((x) => `${x.k} ${x.s}`).join('; ') : '', class: d ? 'look' : fresh ? 'fits' : 'not_analysed', reason: d?.reason ?? '', confidence: d?.confidence ?? '' };
});
const csv = (n, r) => { const k = Object.keys(r[0]); fs.writeFileSync(`${D}quality/audit/${n}.csv`, `\ufeff${[k.join(','), ...r.map((x) => k.map((c) => `"${String(x[c] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n')}`); };
csv('covers', rows);
// Gaps, most visited first, with every lead we already hold (never published without permission).
const finds = new Map(db.prepare("select venue_id, count(*) n from image_finds group by 1").all().map((r) => [r.venue_id, r.n])); const own = new Map(db.prepare("select place_id, count(*) n from images where status = 'downloaded' and kind = 'photo' and max(width, height) >= 900 group by 1").all().map((r) => [r.place_id, r.n])); const pop = new Map(db.prepare('select place_id, review_count n from places').all().map((r) => [r.place_id, r.n]));
const gaps = live.filter((v) => !v.cover_image_url && kept(v) && (dec.get(v.id)?.to ?? v.category) !== 'travel').map((v) => ({ venue_id: v.id, name: v.name, category: v.category, reviews: pop.get(v.google_place_id) ?? 0, own_site_photos: Math.max(finds.get(v.id) ?? 0, own.get(v.google_place_id) ?? 0), website: v.website ?? '' })).sort((a, b) => b.reviews - a.reviews); csv('cover-gaps', gaps);
const tally = (l, f) => l.reduce((n, x) => ({ ...n, [f(x)]: (n[f(x)] ?? 0) + 1 }), {}); const g = (s) => db.prepare(s).get().n;
const out = { public_listings: live.length, with_cover: rows.length, origin: tally(rows, (r) => r.origin), class: tally(rows, (r) => r.class), reasons: tally(rows.filter((r) => r.class === 'look'), (r) => r.reason.replace(/".*"/, '…')), gaps: { places_without_cover: gaps.length, over_100_reviews: gaps.filter((x) => x.reviews >= 100).length, with_photos_on_their_own_site: gaps.filter((x) => x.own_site_photos).length }, held_for_analysis: { found: g('select count(*) n from images'), downloaded: g("select count(*) n from images where status = 'downloaded'"), distinct: g("select count(distinct sha1) n from images where status = 'downloaded'"), text_read: g("select count(*) n from images where length(ocr_text) > 20") } };
fs.writeFileSync(`${D}quality/audit/images.json`, JSON.stringify(out, null, 1)); fs.writeFileSync(`${D}quality/audit/cover-queue.json`, JSON.stringify(rows.filter((r) => ['look', 'not_analysed'].includes(r.class)).map((r) => ({ id: r.venue_id, venue: r.name, category: r.category, thumb_url: r.url, title: r.reason || 'not analysed' }))));
console.log(JSON.stringify(out, null, 1));
