// Downloads candidate photos in parallel, keeps only those fit for a card (a real raster
// photo, at least 500 px wide, served within FAST_MS), and lays them out as numbered contact
// sheets for a human look. Nothing is published from here: the reviewer picks by number.
//   node scripts/card-sheets.mjs <queue.json ...> --out <dir>
// queue items: { id, venue, category, thumb_url, title }
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../data/ml/package.json', import.meta.url));
const sharp = require('sharp');
import { execFile } from 'node:child_process';
function curlGet(url) {
  return new Promise((resolve, reject) => execFile('curl', ['-sL', '--connect-timeout', '30', '--max-time', String(TIMEOUT_MS / 1000 + 15), '-A', 'Mozilla/5.0 (compatible; PurdayCatalogueBot/1.0; +https://purday.app)', '-e', 'https://purday.app/', '-w', '\n@@%{http_code} %{content_type}', url],
    { encoding: 'buffer', maxBuffer: 40e6 }, (e, out) => {
      if (!out || !out.length) return reject(Object.assign(new Error('fetch failed'), { name: e?.killed ? 'AbortError' : 'Error' }));
      const k = out.lastIndexOf('\n@@'); const tail = out.slice(k + 3).toString().split(' ');
      resolve({ buf: out.slice(0, k), status: Number(tail[0]), type: tail[1] || null });
    }));
}

const args = process.argv.slice(2);
const out = args[args.indexOf('--out') + 1];
const queues = args.filter((a, i) => a !== '--out' && args[i - 1] !== '--out');
const FAST_MS = Number(process.env.FAST_MS || 8000), TIMEOUT_MS = 15000, MIN_W = 500, PAR = Number(process.env.PAR || 12);
fs.mkdirSync(out, { recursive: true });

const items = queues.flatMap((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
const results = [];
const q = [...items];
async function one(it) {
  const t0 = Date.now();
  const r = { ...it, ok: false };
  try {
    // curl (no shell): Node's fetch gives up connecting after 10 s, which this network often needs.
    const { buf, status, type } = await curlGet(it.thumb_url);
    r.ms = Date.now() - t0; r.bytes = buf.length; r.status = status; r.type = type;
    if (status < 200 || status >= 300) { r.why = `http ${status}`; return results.push(r); }
    const meta = await sharp(buf).metadata();
    r.w = meta.width; r.h = meta.height; r.format = meta.format;
    if (!['jpeg', 'webp', 'png', 'avif'].includes(meta.format)) r.why = `format ${meta.format}`;
    else if (meta.width < MIN_W) r.why = `narrow ${meta.width}`;
    else if (r.ms > FAST_MS) r.why = `slow ${r.ms}ms`;
    else if (meta.height > meta.width * 2.2 || meta.width > meta.height * 3.2) r.why = 'strip';
    else {
      r.ok = true;
      r.thumb = path.join(out, `t-${results.length}-${Math.random().toString(36).slice(2, 7)}.jpg`);
      await sharp(buf).resize(340, 230, { fit: 'cover' }).jpeg({ quality: 70 }).toFile(r.thumb);
    }
  } catch (e) { r.ms = Date.now() - t0; r.why = e.name === 'AbortError' ? 'timeout' : String(e.message).slice(0, 60); }
  results.push(r);
}
await Promise.all(Array.from({ length: PAR }, async () => { while (q.length) await one(q.shift()); }));

const ok = results.filter((r) => r.ok);
const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const COLS = 4, ROWS = 4, CW = 350, CH = 275;
const index = [];
for (let p = 0; p * COLS * ROWS < ok.length; p++) {
  const page = ok.slice(p * COLS * ROWS, (p + 1) * COLS * ROWS);
  const comps = [];
  page.forEach((r, k) => {
    const n = index.length; index.push(r); r.n = n;
    const x = (k % COLS) * CW, y = Math.floor(k / COLS) * CH;
    comps.push({ input: r.thumb, left: x + 5, top: y + 5 });
    const svg = `<svg width="${CW}" height="40" xmlns="http://www.w3.org/2000/svg"><text x="5" y="15" font-family="Arial" font-size="13" font-weight="bold">#${n} ${esc(r.venue.slice(0, 34))}</text><text x="5" y="33" font-family="Arial" font-size="11" fill="#555">${esc((r.title.split(' | ').slice(1).join(' | ')).slice(0, 48))}</text></svg>`;
    comps.push({ input: Buffer.from(svg), left: x, top: y + 235 });
  });
  await sharp({ create: { width: CW * COLS, height: CH * ROWS, channels: 3, background: '#ffffff' } }).composite(comps).jpeg({ quality: 72 }).toFile(path.join(out, `sheet-${String(p + 1).padStart(2, '0')}.jpg`));
}
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(index.map(({ thumb, ...r }) => r), null, 1));
fs.writeFileSync(path.join(out, 'all.json'), JSON.stringify(results.map(({ thumb, ...r }) => r), null, 1));
const why = {};
for (const r of results) if (!r.ok) { const k = String(r.why).split(' ')[0]; why[k] = (why[k] || 0) + 1; }
console.log(JSON.stringify({ candidates: results.length, card_fit: ok.length, sheets: Math.ceil(ok.length / 16), rejected: why }));
