// The real public catalogue as a fixture in the LOCAL database, for suites that need real photos:
//   node real-copy.mjs load     copy every public place (read with the public key), tagged vraie-copie
//   node real-copy.mjs unload   take those rows out again
// Reads production exactly as a visitor's browser does and writes only to this machine's container.
// The copy is kept a day in the git-ignored data folder (tools/discovery/data/eval).
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { psql } from './e2e/lib.mjs';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'); const cmd = process.argv[2]; const count = () => Number(psql("select count(*) from venues where 'vraie-copie' = any(tags)"));
if (cmd === 'unload') { const n = count(); psql("delete from venues where 'vraie-copie' = any(tags)"); console.log(`${n} copied places removed, ${count()} left`); process.exit(0); }
if (cmd !== 'load') { console.log('load | unload'); process.exit(1); }
const FILE = path.join(repo, 'tools/discovery/data/eval/real-copy.json'); const TABLES = { venues: 'is_stub=eq.false&market=eq.DZ&order=id', venue_attributions: 'order=venue_id,field' };
let data; if (fs.existsSync(FILE) && Date.now() - fs.statSync(FILE).mtimeMs < 864e5) data = JSON.parse(fs.readFileSync(FILE, 'utf8')); else {
  const env = Object.fromEntries(fs.readFileSync(path.join(repo, '.env'), 'utf8').split(/\r?\n/).filter((l) => /^EXPO_PUBLIC_SUPABASE_(URL|ANON_KEY)=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; })); data = {};
  for (const [t, q] of Object.entries(TABLES)) { const rows = []; for (let from = 0; ; from += 1000) { const x = await fetch(`${env.EXPO_PUBLIC_SUPABASE_URL}/rest/v1/${t}?select=*&${q}`, { headers: { apikey: env.EXPO_PUBLIC_SUPABASE_ANON_KEY, Range: `${from}-${from + 999}` } }); if (!x.ok) throw new Error(`${t}: ${await x.text()}`); const r = await x.json(); rows.push(...r); if (r.length < 1000) break; } data[t] = rows; }
  fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(data));
}
// Only columns this database has and may be written; owners and organisers stay behind (they are people here).
const esc = (v) => `'${String(v).replace(/'/g, "''")}'`; const cols = (t) => psql(`select column_name from information_schema.columns where table_schema='public' and table_name='${t}' and is_generated='NEVER'`).split('\n').map((x) => x.trim());
const put = (t, rows, skip, conflict) => { const have = new Set(cols(t)); const use = Object.keys(rows[0]).filter((c) => have.has(c) && !skip.includes(c)); for (let i = 0; i < rows.length; i += 400) psql(`insert into public.${t} (${use.join(',')}) select ${use.join(',')} from jsonb_populate_recordset(null::public.${t}, ${esc(JSON.stringify(rows.slice(i, i + 400)))}::jsonb) on conflict ${conflict}`); };
const mine = new Set(psql("select id from venues where not ('vraie-copie' = any(tags))").split('\n').map((x) => x.trim())); const venues = data.venues.filter((v) => !mine.has(v.id)).map((v) => ({ ...v, tags: [...(v.tags ?? []), 'vraie-copie'] })); const ids = new Set(venues.map((v) => v.id));
psql("delete from venues where 'vraie-copie' = any(tags)"); put('venues', venues, ['created_by', 'organizer_id', 'location'], '(id) do nothing');
const credits = data.venue_attributions.filter((a) => ids.has(a.venue_id)); if (credits.length) put('venue_attributions', credits, ['id'], 'do nothing'); psql('analyze venues');
console.log(`${count()} places and ${credits.length} credits copied into the local database`); process.exit(count() === venues.length ? 0 : 1);
