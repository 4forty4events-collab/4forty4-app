// Real scans of the curated organisers' public pages, through the real function, into the
// LOCAL database only. Writes what was found to data/events/scan-results.json.
import fs from 'node:fs';
import { id, psql, signIn } from './lib.mjs';
psql(`update profiles set is_admin = true where id = '${id('ava')}'`);
const c = await signIn('ava'); const token = (c.session?.access_token) ?? (await c.auth.getSession()).data.session.access_token;
const orgs = JSON.parse(psql(`select json_agg(json_build_object('id', id, 'name', name)) from organiser_directory where cardinality(scan_urls) > 0 or name ~ 'Opéra|Théâtre|AARC'`));
for (let i = 0; i < orgs.length; i += 6) {
  const t = Date.now(); const r = await fetch('http://127.0.0.1:9103/', { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ action: 'scan', organiserIds: orgs.slice(i, i + 6).map((o) => o.id) }) });
  console.log(r.status, `${Math.round((Date.now() - t) / 1000)}s`, JSON.stringify(await r.json()));
}
const items = JSON.parse(psql(`select coalesce(json_agg(x order by x.start_date), '[]') from (select h.*, o.name organiser from event_finds h join organiser_directory o on o.id = h.organiser_id) x`));
fs.writeFileSync(new URL('../../discovery/data/events/scan-results.json', import.meta.url), JSON.stringify(items, null, 1));
for (const x of items) console.log([x.start_date, x.end_date ?? '', x.start_time ?? '', x.verdict, x.evidence, x.category, x.price ?? '', x.destination ?? x.city ?? '', x.organiser.slice(0, 14), x.title.slice(0, 60), x.notes.join(',')].join(' | '));
