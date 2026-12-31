// node scripts/web/verify-live.mjs [origin]: after a Pages deploy, check that the live site serves
// this build's bundles as JavaScript. Why: _headers marks /_expo/static/* immutable for a year, and
// Pages answers a missing or not-yet-propagated asset with index.html (200). If the purday.app zone
// caches that HTML under a new bundle name, the site renders blank for everyone (2026-12-24). If this
// fails, purge that file in the zone, or rebuild so the bundle name changes, and deploy again.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
const origin = process.argv[2] ?? 'https://purday.app';
const get = async (u, o) => { for (let i = 0; ; i++) { try { return await fetch(u, { ...o, signal: AbortSignal.timeout(30000) }); } catch (e) { if (i >= 3) throw e; await new Promise((s) => setTimeout(s, 3000 * (i + 1))); } } };
const dir = path.resolve('dist/_expo/static/js/web');
const html = await (await get(`${origin}/`)).text();
const wanted = new Set([...html.matchAll(/\/_expo\/static\/js\/web\/[^"']+\.js/g)].map((m) => m[0]));
const local = fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => `/_expo/static/js/web/${f}`) : [];
const notThisBuild = [...wanted].filter((u) => local.length && !local.includes(u));
let bad = 0;
const six = async (list, fn) => { const q = [...list]; await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) await fn(q.shift()); })); }; // six at a time
await six(new Set([...wanted, ...local]), async (u) => {
  const r = await get(origin + u, { method: 'HEAD' });
  const t = r.headers.get('content-type') ?? '';
  if (!r.ok || !/javascript/.test(t)) { bad++; console.log(`BAD ${u}: ${r.status} ${t} (cache ${r.headers.get('cf-cache-status')})`); }
});
// Compressed scripts (pack-scripts.mjs) must arrive whole, for a browser that takes Brotli and for one that does not.
const rules = fs.existsSync('dist/_headers') ? fs.readFileSync('dist/_headers', 'utf8') : '';
const packed = [...rules.matchAll(/^(\/_expo\/\S+\.js)\r?\n  Content-Encoding: br/gm)].map((m) => m[1]);
await six(packed.flatMap((u) => [[u, 'br'], [u, 'identity']]), async ([u, accept]) => {
  const r = await get(origin + u, { headers: { 'accept-encoding': accept } }).catch(() => null);
  const same = r && Buffer.from(await r.arrayBuffer().catch(() => new ArrayBuffer(0))).equals(zlib.brotliDecompressSync(fs.readFileSync(path.join('dist', u))));
  if (!same) { bad++; console.log(`BAD ${u}: does not arrive whole (asked for ${accept})`); }
});
if (packed.length) console.log(`compressed scripts checked: ${packed.length}`);
// The edge must not keep bundle paths (public/_headers: Cloudflare-CDN-Cache-Control: no-store).
// Ask twice for a bundle name that does not exist: the second answer must not come from the edge cache.
const probe = `${origin}/_expo/static/js/web/verify-missing-${Date.now()}.js`;
await get(probe, { method: 'HEAD' });
const second = (await get(probe, { method: 'HEAD' })).headers.get('cf-cache-status');
if (second === 'HIT') { bad++; console.log(`BAD edge cache: a missing bundle path was served from the edge cache (${second}); check public/_headers reached this deploy`); }
else console.log(`edge cache for a missing bundle path: ${second ?? 'none'} (not stored)`);
if (notThisBuild.length) console.log(`note: ${origin} references ${notThisBuild.length} bundle(s) not in ./dist (another deploy is live?)`);
console.log(`verify-live ${origin}: ${wanted.size} referenced, ${local.length} in dist, ${bad} bad`);
process.exit(bad ? 1 : 0);
