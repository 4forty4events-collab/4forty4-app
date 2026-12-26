// Puts the verified finds on this machine into the LOCAL database, to look at the real programme.
//   node tools/local-supabase/load-finds.mjs
import fs from 'node:fs';
import { psql } from './e2e/lib.mjs';
const q = (v) => (v == null ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const finds = JSON.parse(fs.readFileSync(new URL('../discovery/data/events/verified.json', import.meta.url), 'utf8')).filter((x) => !x.problems.length);
psql(`delete from events; delete from event_finds; delete from organiser_directory where name = 'Local review'; insert into organiser_directory (name, kind, website, status) values ('Local review', 'other', 'https://local-review.example', 'unverified')`);
psql(finds.map((x) => `insert into event_finds (organiser_id, source_url, title, category, start_date, end_date, start_time, end_time, city, destination, place, address, price, currency, host_name, event_status, evidence, verdict, level, confidence) select id, ${[x.source_url, x.title, x.category, x.start_date, x.end_date, x.start_time, x.end_time, x.city, x.destination, x.place, x.address, x.price, x.currency, x.host_name ?? x.organiser, x.event_status, x.evidence, 'new', x.level, x.confidence].map(q).join(', ')} from organiser_directory where name = 'Local review'`).join(';\n'));
psql(`select set_config('request.jwt.claims', json_build_object('sub', (select id from profiles where is_admin limit 1), 'role', 'authenticated')::text, false); select count(*) from publish_finds(array(select id from event_finds order by start_date limit 100)); select count(*) from publish_finds(array(select id from event_finds order by start_date offset 100))`);
console.log(psql('select count(*) from events'), 'of', finds.length);
