// Writes SQL that sets a reviewed menu (JSON items with source and date) on one venue, never over
// a menu already there or a hand-entered one, with its 'menu' provenance row.
import fs from 'node:fs';
const [venueId, file, licence, out] = process.argv.slice(2);
const items = JSON.parse(fs.readFileSync(file, 'utf8'));
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const src = items[0].source;
fs.writeFileSync(out, `begin;
with u as (update public.venues set menu = ${q(JSON.stringify(items))}::jsonb, menu_url = coalesce(menu_url, ${q(src)}), menu_status = 'scraped'
  where id = ${q(venueId)} and (menu is null or jsonb_array_length(menu) = 0) and coalesce(menu_status, '') <> 'manual' returning id)
insert into public.venue_attributions (venue_id, field, source, source_ref, licence, retrieved_at)
select id, 'menu', 'website', ${q(src)}, ${q(licence)}, now() from u
on conflict (venue_id, field) do update set source_ref = excluded.source_ref, licence = excluded.licence, retrieved_at = excluded.retrieved_at;
commit;
`);
console.log(items.length, 'items ->', out);
