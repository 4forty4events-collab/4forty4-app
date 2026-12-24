// Publish photos reviewed by eye to venue galleries, with one attribution row per photo.
// Appends to image_urls (existing photos keep their order and the cover is kept); sets the
// cover only where there is none. Never removes or replaces a photo. Writes SQL only.
//   node scripts/gallery-publish.mjs <accept.json> <out.sql>
// accept.json: [{ venue_id, source: 'wikimedia_commons'|'website', photos: [{ url, page, licence, credit }] }]
import fs from 'node:fs';
const [, , inFile, outFile] = process.argv;
const rows = JSON.parse(fs.readFileSync(inFile, 'utf8'));
const q = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const today = new Date().toISOString().slice(0, 10);
const out = ['begin;'];
for (const r of rows) {
  if (!/^[0-9a-f-]{36}$/.test(r.venue_id) || !r.photos?.length) continue;
  const urls = r.photos.map((p) => p.url);
  out.push(`update public.venues set cover_image_url = coalesce(cover_image_url, ${q(urls[0])}), image_urls = (select array_agg(u order by ord) from (select u, min(ord) ord from unnest(coalesce(image_urls, array[]::text[]) || array[${urls.map(q).join(',')}]::text[]) with ordinality t(u, ord) group by u) z) where id = ${q(r.venue_id)};`);
  for (const p of r.photos) {
    out.push(`insert into public.venue_attributions (venue_id, field, source, source_ref, licence, credit, retrieved_at) values (${q(r.venue_id)}, ${q(`photo:${p.url}`)}, ${q(r.source)}, ${q(p.page)}, ${q(p.licence)}, ${q(p.credit)}, now()) on conflict (venue_id, field) do nothing;`);
  }
  // A venue that had no cover takes the first photo as cover: give it a 'cover' row too.
  const p0 = r.photos[0];
  out.push(`insert into public.venue_attributions (venue_id, field, source, source_ref, licence, credit, retrieved_at) select ${q(r.venue_id)}, 'cover', ${q(r.source)}, ${q(p0.page)}, ${q(p0.licence)}, ${q(p0.credit)}, now() where exists (select 1 from public.venues where id = ${q(r.venue_id)} and cover_image_url = ${q(p0.url)}) on conflict (venue_id, field) do nothing;`);
}
out.push('commit;');
fs.writeFileSync(outFile, out.join('\n') + '\n');
console.log(`${rows.length} venues, ${rows.reduce((a, r) => a + r.photos.length, 0)} photos -> ${outFile} (reviewed ${today})`);
