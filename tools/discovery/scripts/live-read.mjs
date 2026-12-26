// Reads the public catalogue the way any visitor's app does (public key, read only) into
// data/quality/live.json, for catalogue-quality.mjs and catalogue-audit.mjs.
import fs from 'node:fs';
const env = Object.fromEntries(['.env', '.env.local'].flatMap((f) => { try { return fs.readFileSync(f, 'utf8').split(/\r?\n/); } catch { return []; } }).filter((l) => /^EXPO_PUBLIC_\w+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '').trim()]));
const url = env.EXPO_PUBLIC_SUPABASE_URL; const key = env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? env.EXPO_PUBLIC_SUPABASE_KEY; if (!url || !key) throw new Error('public address or key missing');
const cols = 'id,name,category,address,city,latitude,longitude,cover_image_url,image_urls,website,contact_instagram,contact_phone,organizer_id,last_curated_at,needs_review,menu_status,rating,review_count,is_featured,source,google_place_id,tags,created_at';
const get = async (stub) => { const out = []; for (let from = 0; ; from += 1000) { const r = await fetch(`${url}/rest/v1/venues?select=${cols}&market=eq.DZ&is_stub=eq.${stub}&order=id`, { headers: { apikey: key, authorization: `Bearer ${key}`, range: `${from}-${from + 999}` } }); if (!r.ok) throw new Error(`${r.status} ${await r.text()}`); const d = await r.json(); out.push(...d); if (d.length < 1000) break; } return out; };
const out = await get(false); const stubs = await get(true); const ev = await (await fetch(`${url}/rest/v1/events?select=venue_id&market=eq.DZ&limit=1000`, { headers: { apikey: key } })).json();
fs.writeFileSync('tools/discovery/data/quality/stubs.json', JSON.stringify(stubs.map((s) => ({ ...s, events: ev.filter((e) => e.venue_id === s.id).length }))));
fs.writeFileSync('tools/discovery/data/quality/live.json', JSON.stringify(out)); console.log(out.length, 'listings,', out.filter((v) => v.cover_image_url).length, 'with a cover;', stubs.length, 'hidden records');
