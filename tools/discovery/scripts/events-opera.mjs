// Upcoming performances from the Opera d'Alger Boualem Bessaih public programme page.
// Reads only the public French programme page and each event's own page (the site's REST
// API refuses automated clients; it is not used). Writes SQL that inserts events not yet
// stored (source_url + start_time is unique), never updates or deletes anything.
//   node scripts/events-opera.mjs data/events/opera.sql
//   (then from the repo root) npx supabase db query --linked -f tools/discovery/data/events/opera.sql
// Times on the page are Algiers local time (UTC+1, no DST). End times are not published,
// so end_time stays null; category comes from the page's own label.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PAGE = 'https://operaalger.dz/fr/';
const get = (url) => new Promise((resolve) => execFile('curl', ['-sL', '--connect-timeout', '30', '--max-time', '60', '-A', 'Mozilla/5.0 (Purday event check)', url], { maxBuffer: 20e6 }, (e, out) => resolve(e ? '' : out)));
const unent = (s) => String(s ?? '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;|&rsquo;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').trim();
const meta = (html, prop) => unent((html.match(new RegExp(`<meta[^>]+property="${prop}"[^>]+content="([^"]*)"`, 'i')) || [])[1]);
const sql = (v) => (v == null || v === '' ? 'null' : `'${String(v).replace(/'/g, "''")}'`);
const CAT = (label) => (/musique|music|concert|andalou|chaabi|symphon/i.test(label) ? 'music_event' : 'culture');

const out = process.argv[2] || 'data/events/opera.sql';
const html = await get(PAGE);
if (!html) { console.error('programme page did not answer'); process.exit(1); }
const re = /<div class="gt-title"><a href="([^"]+)" title="([^"]*)">[\s\S]*?gt-category[\s\S]*?<a [^>]*>([^<]*)<\/a>[\s\S]*?<span>(\d\d)\/(\d\d)\/(\d{4})<\/span>(?:[\s\S]{0,600}?gt-start-time[\s\S]*?<span>(\d\d):(\d\d)<\/span>)?/g;
const now = Date.now();
const seen = new Set(); const rows = [];
for (const m of html.matchAll(re)) {
  const [, url, title, label, dd, mm, yyyy, hh, mi] = m;
  if (!hh) continue; // no published time: not listed (we do not guess one)
  const start = new Date(Date.UTC(+yyyy, +mm - 1, +dd, +hh - 1, +mi)); // UTC+1 -> UTC
  if (start.getTime() < now || seen.has(url)) continue;
  seen.add(url);
  const page = await get(url);
  rows.push({ url, title: unent(title), label: unent(label), start: start.toISOString(), description: meta(page, 'og:description'), image: meta(page, 'og:image') });
}
const lines = [
  `-- generated ${new Date().toISOString()} from ${PAGE}; ${rows.length} upcoming`,
  'begin;',
  ...rows.map((r) => `insert into public.events (venue_id, title, description, category, cover_image_url, start_time, city, market, currency, tags, source_url, source_name)
values ((select id from public.venues where name = 'Opéra d''Alger Boualem Bessaïh' and is_stub = false limit 1), ${sql(r.title)}, ${sql(r.description || null)}, ${sql(CAT(r.label))}, ${sql(r.image)}, ${sql(r.start)}, 'Algiers', 'DZ', 'DZD', array[${sql(r.label)}], ${sql(r.url)}, 'operaalger.dz')
on conflict (source_url, start_time) where source_url is not null do nothing;`),
  'commit;',
];
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, lines.join('\n') + '\n');
console.log(rows.length ? rows.map((r) => `${r.start}  ${r.title}  (${r.label})`).join('\n') : 'no upcoming performances published');
