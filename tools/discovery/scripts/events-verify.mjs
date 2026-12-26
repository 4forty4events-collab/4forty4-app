// A second, separate look at every find meant for visitors: opens its page again and checks
// what a person would check. Local files only.
//   node tools/discovery/scripts/events-verify.mjs   -> data/events/verified.json
//   checks: the page still opens; its title is on it; its start date is written in the text a
//   visitor sees (not only in hidden data); nothing on it says cancelled, postponed or full.
import dns from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createReader } from '../../../lib/events/reader.js';
import { findDates, statusIn, titleKey, fold } from '../../../lib/events/listing.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data/events'); const now = Date.now(); const today = new Date(now + 3600e3).toISOString().slice(0, 10);
const finds = JSON.parse(fs.readFileSync(path.join(dir, 'finds.json'), 'utf8')).filter((x) => x.verdict === 'new' && !x.audience && x.level !== 'low' && !x.notes.includes('destination_unclear') && (x.end_date ?? x.start_date) >= today);
const getPage = createReader({ fetch, resolve: (h) => dns.resolve4(h) }); const queue = [...finds]; const pages = new Map();
const text = (h) => h.replace(/<(script|style|svg|noscript)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&#0?39;|&#x27;|&rsquo;/g, "'").replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
export function check(x, html) {
  const t = text(html); const f = fold(t); const words = titleKey(x.title).split(' ').filter((w) => w.length > 2); const there = words.filter((w) => f.includes(w)).length / Math.max(1, words.length);
  const dates = findDates(t, { now }); const at = Math.max(0, f.indexOf(fold(x.title).slice(0, 30)));
  const problems = [there < 0.7 && 'title_not_on_page', !dates.some((d) => d.start === x.start_date) && 'date_not_visible', statusIn(t.slice(at, at + 1200)) !== 'scheduled' && x.event_status === 'scheduled' && `page_says_${statusIn(t.slice(at, at + 1200))}`, /guichets? ferm|ventes? (terminee|close|cloturee)|inscriptions? (closes|fermees)/.test(f) && 'sales_closed'].filter(Boolean);
  return { problems, visible_dates: [...new Set(dates.map((d) => d.start + (d.end ? `/${d.end}` : '')))].slice(0, 6) };
}
async function worker() { for (let x = queue.shift(); x; x = queue.shift()) { try { pages.set(x.source_url, pages.get(x.source_url) ?? getPage(x.source_url)); Object.assign(x, check(x, (await pages.get(x.source_url)).html)); } catch (e) { x.problems = [`not_opened:${e.reason ?? e.message}`]; } x.checked_at = new Date().toISOString(); } }
await Promise.all(Array.from({ length: 10 }, worker));
fs.writeFileSync(path.join(dir, 'verified.json'), JSON.stringify(finds, null, 1));
const n = {}; for (const x of finds) for (const p of x.problems.length ? x.problems : ['clean']) n[p] = (n[p] ?? 0) + 1; console.log(finds.length, n); process.exit(0);
