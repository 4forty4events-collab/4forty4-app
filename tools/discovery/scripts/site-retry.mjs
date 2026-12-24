// Retry the websites of venues that still have no photo: a longer timeout (this network often
// takes >10 s to connect), then a rendered page when the HTML is thin. Writes a card-sheets
// queue of the photos each site publishes (logos, icons and small images skipped).
// Usage: node scripts/site-retry.mjs <targets.json> <out-queue.json>
//   targets.json: [{ id, name, cat, web }]
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { render } from '../lib/venue-enrich.mjs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const [, , inFile, outFile] = process.argv;
const targets = JSON.parse(fs.readFileSync(inFile, 'utf8'));

// curl (no shell): Node's fetch gives up connecting after 10 s, which this network often needs.
function get(url) {
  return new Promise((resolve) => {
    execFile('curl', ['-sL', '--compressed', '--connect-timeout', '30', '--max-time', '60', '-A', UA, '-H', 'Accept-Language: fr,en;q=0.8,ar;q=0.6',
      '-w', '\n@@%{http_code} %{url_effective}', url], { maxBuffer: 16e6, encoding: 'utf8' }, (e, out) => {
      if (!out) return resolve({ err: e?.code ?? 'fail' });
      const k = out.lastIndexOf('\n@@'); const [code, eff] = out.slice(k + 3).split(' ');
      if (code === '000') return resolve({ err: 'no answer' });
      if (!code.startsWith('2')) return resolve({ err: `http ${code}` });
      resolve({ html: out.slice(0, k).slice(0, 3e6), url: eff });
    });
  });
}

const SKIP = /\.(svg|gif|ico)(\?|$)|logo|icon|favicon|sprite|placeholder|avatar|flag|payment|visa|mastercard|loader|spinner|blank\.|pixel|badge|arrow/i;
function images(html, base) {
  const out = new Map();
  const add = (u, origin) => { try { const h = new URL(u.replace(/&amp;/g, '&'), base).href; if (!/^https?:/.test(h) || SKIP.test(h) || out.has(h)) return; out.set(h, origin); } catch { /* bad */ } };
  const og = html.match(/property=["']og:image(?::url)?["'][^>]*content=["']([^"']+)/i)?.[1] ?? html.match(/content=["']([^"']+)["'][^>]*property=["']og:image/i)?.[1];
  if (og) add(og, 'og');
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const t = m[0];
    const srcset = t.match(/\s(?:data-srcset|srcset)=["']([^"']+)/i)?.[1];
    const best = srcset ? srcset.split(',').map((s) => s.trim().split(/\s+/)).sort((a, b) => parseInt(b[1] || 0, 10) - parseInt(a[1] || 0, 10))[0]?.[0] : null;
    const src = best ?? t.match(/\s(?:data-lazy-src|data-src|src)=["']([^"']+)/i)?.[1];
    if (!src || src.startsWith('data:')) continue;
    const w = Number(t.match(/\swidth=["']?(\d+)/i)?.[1] ?? 0);
    if (w && w < 400) continue;
    add(src, 'img');
  }
  for (const m of html.matchAll(/url\((['"]?)(https?:[^)'"]+\.(?:jpe?g|png|webp)[^)'"]*)\1\)/gi)) add(m[2], 'css');
  return [...out.entries()].slice(0, 30);
}

// Progress is saved after every site, so an interrupted run resumes where it stopped.
const state = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : { queue: [], log: {} };
const queue = state.queue; const log = state.log;
const save = () => fs.writeFileSync(outFile, JSON.stringify({ queue, log }));
let i = 0;
async function worker() {
  while (i < targets.length) {
    const t = targets[i++];
    if (log[t.id]) continue;
    let url = t.web.startsWith('http') ? t.web : `https://${t.web}`;
    let g = await get(url);
    if (g.err && url.startsWith('https://')) { const h = await get(url.replace('https://', 'http://')); if (!h.err) g = h; }
    let html = g.html ?? null;
    if (!html || html.length < 3000 || /<div id="(root|app|__next)"><\/div>/i.test(html)) { const r = await render(g.url ?? url); if (r) html = r; }
    if (!html) { log[t.id] = g.err ?? 'empty'; save(); continue; }
    const imgs = images(html, g.url ?? url);
    log[t.id] = `ok ${imgs.length}`;
    imgs.forEach(([u, o], k) => queue.push({ id: `${t.id.slice(0, 8)}-${k}`, venue_id: t.id, venue: t.name, category: t.cat, thumb_url: u, title: `${t.name} | ${o} | ${new URL(g.url ?? url).hostname}`, page: g.url ?? url }));
    save();
    process.stdout.write(`${t.cat} ${t.name.slice(0, 30)} -> ${log[t.id]}\n`);
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
save(); fs.writeFileSync(outFile.replace(/\.json$/, '.queue.json'), JSON.stringify(queue, null, 1));
const st = Object.values(log).reduce((m, s) => { const k = s.startsWith('ok') ? (s === 'ok 0' ? 'ok, no photos' : 'ok, photos') : s; m[k] = (m[k] || 0) + 1; return m; }, {});
console.log(JSON.stringify(st), 'images', queue.length);
