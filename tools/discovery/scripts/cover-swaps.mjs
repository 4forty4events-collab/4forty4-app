// node tools/discovery/scripts/cover-swaps.mjs 1
// The progressive replacement of covers from Google Maps: swap, never blank. Reads a batch compared
// by eye (data/quality/cover-swaps-<n>.json) and writes release/rc3-covers.sql with its undo. A cover
// changes only if it is still the one that was compared. The old address is kept in
// venue_attributions, galleries and files are not touched, and places not in the batch keep their cover.
import fs from 'node:fs';
const D = 'tools/discovery/'; const { date, swap } = JSON.parse(fs.readFileSync(`${D}data/quality/cover-swaps-${process.argv[2] ?? 1}.json`, 'utf8')); const q = (v) => `'${String(v).replace(/'/g, "''")}'`;
for (const s of swap) for (const k of ['id', 'old', 'url', 'source', 'ref', 'lic', 'credit']) if (!s[k]) throw new Error(`${s.name}: ${k} is missing`);
const vals = `(values\n ${swap.map((s) => `(${q(s.id)}::uuid, ${[s.old, s.url, s.source, s.ref, s.lic, s.credit].map(q).join(', ')})`).join(',\n ')}) as c(id, was, now_is, source, ref, licence, credit)`;
fs.writeFileSync(`${D}release/rc3-covers.sql`, `-- ${swap.length} covers from Google Maps replaced by a licensed photo of the same place. No cover is removed. Undo: rc3-covers.rollback.sql
begin;
create temp table c on commit drop as select * from ${vals};
delete from c using public.venues v where v.id = c.id and v.cover_image_url is distinct from c.was;
insert into public.venue_attributions (venue_id, field, source, source_ref, licence, credit, retrieved_at)
select c.id, f.field, f.source, f.ref, f.licence, f.credit, now() from c, lateral (values ('cover', c.source, c.ref, c.licence, c.credit), ('cover_replaced:${date}', 'purday_review', 'previous cover from the retired Google Places import, kept in storage for reversal: ' || c.was, null, null)) f(field, source, ref, licence, credit)
on conflict (venue_id, field) do update set source = excluded.source, source_ref = excluded.source_ref, licence = excluded.licence, credit = excluded.credit, retrieved_at = excluded.retrieved_at;
update public.venues v set cover_image_url = c.now_is from c where v.id = c.id;
commit;
`);
fs.writeFileSync(`${D}release/rc3-covers.rollback.sql`, `-- The covers go back to the ones before rc3-covers.sql; one changed since is left alone.
begin;
create temp table c on commit drop as select * from ${vals};
delete from c using public.venues v where v.id = c.id and v.cover_image_url is distinct from c.now_is;
delete from public.venue_attributions a using c where a.venue_id = c.id and a.field in ('cover', 'cover_replaced:${date}');
update public.venues v set cover_image_url = c.was from c where v.id = c.id;
commit;
`);
console.log(`${swap.length} swaps written`);
