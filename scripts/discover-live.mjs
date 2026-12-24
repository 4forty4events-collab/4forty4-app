// node scripts/discover-live.test.mjs: read-only checks of the live discover() RPC through the public
// anon key (as the app calls it). Search ranking regressions, nearby, categories and full paging.
import fs from 'node:fs';
const env = Object.fromEntries(fs.readFileSync(new URL('../.env', import.meta.url), 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).replace(/^"|"$/g, '')]));
const U = env.EXPO_PUBLIC_SUPABASE_URL, K = env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const H = { apikey: K, Authorization: `Bearer ${K}`, 'content-type': 'application/json' };
const rpc = async (b) => { const r = await fetch(`${U}/rest/v1/rpc/discover`, { method: 'POST', headers: H, body: JSON.stringify({ p_market: 'DZ', p_kinds: ['venue'], ...b }) }); if (!r.ok) throw new Error(`${r.status} ${await r.text()}`); return r.json(); };
const name = (r) => (r.item ?? r).name;
let p = 0, f = 0; const ok = (n, c, d = '') => { c ? p++ : (f++, console.log('FAIL', n, d)); };
const top = async (q) => (await rpc({ p_text: q, p_sort: 'relevance', p_limit: 20 })).map(name);
// exact, case, misspelling, Arabic folding, name + neighbourhood
for (const [q, want] of [['Thailand Garden', 'Thailand Garden'], ['thailand garden', 'Thailand Garden'], ['Tailand Garden', 'Thailand Garden'], ['Rico Rico', 'Rico Rico'], ['rico rico kouba', 'Rico Rico'], ['Cosmopolitain', 'Cosmopolitain'], ['cosmopolitan', 'Cosmopolitain'], ['Palmette', 'Palmette'], ['حديقه الفردوس', 'حديقة الفردوس'], ['Le tunnel burger', 'Le tunnel burger'], ['Sofitel', 'Sofitel Algiers Hamma Garden']]) {
  const t = await top(q); ok(`search "${q}" ranks "${want}" first`, t[0] === want, t.slice(0, 3).join(' / '));
}
// chain branches stay separate; tenants are found by their own name and by their parent's
const kfc = await rpc({ p_text: 'KFC', p_sort: 'relevance', p_limit: 20 });
const kfcB = kfc.filter((r) => name(r) === 'KFC');
ok('every KFC branch is its own venue', kfcB.length >= 4 && new Set(kfcB.map((r) => (r.item ?? r).address)).size === kfcB.length, kfcB.map((r) => (r.item ?? r).address).join(' / '));
for (const [q, addr] of [['KFC City Center', 'City Center'], ['KFC Ben Aknoun', 'Ben Aknoun'], ['KFC Garden City', 'Garden City']]) { const r = await rpc({ p_text: q, p_sort: 'relevance', p_limit: 5 }); ok(`search "${q}" finds that branch first`, name(r[0]) === 'KFC' && ((r[0].item ?? r[0]).address ?? '').includes(addr), r.slice(0, 2).map(name).join(' / ')); }
for (const [q, want] of [['Garden City', 'Garden City'], ['Broccoli', 'Broccoli'], ['Tartine', 'Tartine'], ['JW Steakhouse', 'JW Steakhouse']]) { const t = await top(q); ok(`search "${q}" ranks "${want}" first`, t[0] === want, t.slice(0, 3).join(' / ')); }
const gc = await rpc({ p_text: 'Garden City', p_sort: 'relevance', p_limit: 50 });
ok('searching the mall lists its tenants', gc.filter((r) => /Garden City/.test((r.item ?? r).address ?? '')).length >= 15, String(gc.length));
const rc = await rpc({ p_text: 'Chéraga', p_categories: ['restaurant'], p_sort: 'relevance', p_limit: 30 });
ok('category + commune (restaurants, Chéraga, as the app sends it)', rc.length >= 10 && rc.every((r) => (r.item ?? r).category === 'restaurant'), String(rc.length));
const ac = await rpc({ p_text: 'ben aknoun', p_categories: ['entertainment', 'sports', 'outdoor', 'culture', 'wellness'], p_sort: 'relevance', p_limit: 30 });
ok('activities + commune (Ben Aknoun)', ac.length >= 5, String(ac.length));
// a single place word matches addresses (20261224130000), in any spelling or script
for (const q of ['Chéraga', 'Cheraga', 'Hydra', 'Bab Ezzouar', 'Ben Aknoun', 'Benaknoun', 'Dély Brahim', 'Dely Ibrahim', 'حيدرة', 'الشراقة']) { const r = await rpc({ p_text: q, p_sort: 'relevance', p_limit: 50 }); ok(`place "${q}" matches addresses`, r.length >= 20, String(r.length)); }
const cat = await top('sushi'); ok('broad search still returns many', cat.length >= 5, String(cat.length));
// full paging
const seen = new Set(); let cur = null, rep = 0;
for (;;) { const rows = await rpc({ p_sort: 'recent', p_cursor: cur, p_limit: 50 }); for (const r of rows) { if (seen.has(r.out_id)) rep++; seen.add(r.out_id); } if (rows.length < 50) break; const l = rows.at(-1); cur = { v: l.sort_v, id: l.out_id }; }
ok('full browse pages through every visible venue once', rep === 0 && seen.size > 3000, `${seen.size} seen, ${rep} repeats`);
// relevance paging has no repeats either
const rs = new Set(); cur = null; let rrep = 0;
for (let i = 0; i < 10; i++) { const rows = await rpc({ p_text: 'restaurant', p_sort: 'relevance', p_cursor: cur, p_limit: 50 }); for (const r of rows) { if (rs.has(r.out_id)) rrep++; rs.add(r.out_id); } if (rows.length < 50) break; const l = rows.at(-1); cur = { v: l.sort_v, id: l.out_id }; }
ok('relevance paging has no repeats', rrep === 0 && rs.size > 100, `${rs.size} / ${rrep}`);
const near = await rpc({ p_sort: 'distance', p_lat: 36.7538, p_lng: 3.0588, p_radius_m: 1500, p_limit: 50 });
ok('nearby returns venues within the radius', near.length > 10 && near.every((r) => r.distance_m == null || r.distance_m <= 1500));
for (const c of ['tourism', 'sports', 'outdoor', 'nightlife', 'cafe', 'restaurant', 'hotel']) { const r = await rpc({ p_categories: [c], p_sort: 'recent', p_limit: 50 }); ok(`category ${c} browses`, r.length > 0 && r.every((x) => (x.item ?? x).category === c)); }
console.log(`discover live: ${p} passed, ${f} failed (${seen.size} venues browsable)`); process.exit(f ? 1 : 0);
