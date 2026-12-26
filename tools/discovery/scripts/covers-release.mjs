// node tools/discovery/scripts/covers-release.mjs
// Covers a person has looked at and found misleading (data/quality/covers-reviewed.json), as SQL
// to review with its undo. The picture files stay in storage; the old address is kept in the log.
import fs from 'node:fs';
const D = 'tools/discovery/'; const L = JSON.parse(fs.readFileSync(`${D}data/quality/covers-reviewed.json`, 'utf8')); const DATE = '2026-12-26'; const q = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const vals = `(values\n ${L.map((c) => `(${q(c.venue_id)}::uuid, ${q(c.url)}, ${q(c.to)}::text, ${q(c.from_venue)}::uuid, ${q(c.reason)})`).join(',\n ')}) as c(id, was, now_is, from_venue, why)`;
fs.writeFileSync(`${D}release/covers.sql`, `-- NOT APPLIED. ${L.length} covers looked at one by one: ${L.filter((c) => c.action === 'clear').length} taken off because they mislead, ${L.filter((c) => c.action === 'use').length} replaced. No file is deleted.
-- A cover changed since it was read is left alone. Undo: covers.rollback.sql.
begin;
create temp table c on commit drop as select * from ${vals};
delete from c using public.venues v where v.id = c.id and v.cover_image_url is distinct from c.was;
insert into public.venue_attributions (venue_id, field, source, source_ref, licence, credit, retrieved_at) -- a licensed photograph keeps its credit
select c.id, a.field, a.source, a.source_ref, a.licence, a.credit, a.retrieved_at from c join public.venue_attributions a on a.venue_id = c.from_venue and a.field = 'photo:' || c.now_is where c.now_is is not null on conflict (venue_id, field) do nothing;
update public.venues v set cover_image_url = c.now_is from c where v.id = c.id;
insert into public.venue_attributions (venue_id, field, source, source_ref, retrieved_at) select id, 'cover_review', 'purday_review', 'cover changed ${DATE}: ' || why || ' | was: ' || was, now() from c on conflict (venue_id, field) do update set source_ref = excluded.source_ref, retrieved_at = excluded.retrieved_at;
commit;\n`);
fs.writeFileSync(`${D}release/covers.rollback.sql`, `-- Puts back the covers covers.sql changed, only where nobody has set another since.
begin;
create temp table c on commit drop as select * from ${vals};
delete from c using public.venues v where v.id = c.id and (v.cover_image_url is distinct from c.now_is or not exists (select 1 from public.venue_attributions a where a.venue_id = c.id and a.field = 'cover_review' and a.source_ref like 'cover changed ${DATE}%'));
update public.venues v set cover_image_url = c.was from c where v.id = c.id;
delete from public.venue_attributions a using c where a.venue_id = c.id and a.field = 'cover_review';
commit;\n`);
console.log(L.length, 'covers written');
