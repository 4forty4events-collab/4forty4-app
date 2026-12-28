// The public catalogue as any visitor may read it (public key, read only), kept for a day in the
// git-ignored data folder so hundreds of scenarios don't mean hundreds of requests.
import fs from 'node:fs'; import path from 'node:path';
const FILE = 'tools/discovery/data/eval/catalogue.json';
export async function catalogue({ fresh = false } = {}) {
  if (!fresh && fs.existsSync(FILE) && Date.now() - fs.statSync(FILE).mtimeMs < 864e5) return JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const env = Object.fromEntries(fs.readFileSync('.env', 'utf8').split(/\r?\n/).filter((l) => /^EXPO_PUBLIC_SUPABASE_(URL|ANON_KEY)=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, '')]; }));
  const get = async (q, from) => { const x = await fetch(`${env.EXPO_PUBLIC_SUPABASE_URL}/rest/v1/${q}`, { headers: { apikey: env.EXPO_PUBLIC_SUPABASE_ANON_KEY, Range: `${from}-${from + 999}` } }); if (!x.ok) throw new Error(await x.text()); return x.json(); };
  const all = async (q) => { const first = await Promise.all([0, 1000, 2000, 3000].map((n) => get(q, n))); const rows = first.flat(); if (first[3].length === 1000) throw new Error('more than 4,000 rows: read further'); return rows; };
  const cols = 'id,name,category,city,address,market,latitude,longitude,cover_image_url,rating,review_count,price_per_person,price_type,price_estimated,hours,menu_status,menu,moments,tags,description,duration_days,is_stub,created_at,source';
  const [venues, events] = await Promise.all([all(`venues?select=${cols}&is_stub=eq.false&market=eq.DZ&order=id`), get(`events?select=*,venues(name,latitude,longitude)&market=eq.DZ&or=(end_time.gt.${new Date().toISOString()},start_time.gt.${new Date().toISOString()})&order=start_time`, 0)]);
  const data = { at: new Date().toISOString(), venues, events }; fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(data)); return data;
}
