// Reads the research package (branch research/experience-intelligence-algeria) from git, never from a copy that can drift.
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..'); export const WORK = path.join(ROOT, 'dist-local', 'intelligence'); export const REF = 'origin/research/experience-intelligence-algeria'; const BASE = 'research/experience-intelligence';
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 }); export const commit = () => git('rev-parse', '--short', REF).trim();
const read = (f) => JSON.parse(git('show', `${REF}:${BASE}/${f}`)); const dir = (d) => git('ls-tree', '--name-only', `${REF}:${BASE}/${d}`).trim().split('\n').filter((f) => f.endsWith('.json')).map((f) => `${d}/${f}`);
export function loadPackage() {
  const cached = path.join(WORK, `package-${commit()}.json`); if (fs.existsSync(cached)) return JSON.parse(fs.readFileSync(cached, 'utf8'));
  const p = { commit: commit(), places: dir('places/algeria').flatMap((f) => read(f).records), combos: dir('combinations/cities').flatMap((f) => read(f).records), texts: dir('content/place-descriptions').flatMap((f) => read(f).records), comboTexts: read('content/combination-descriptions.json').records, cityTexts: read('content/city-introductions.json'), copy: read('content/recommendation-copy.json'), templates: read('templates/occasions.json').templates, collections: read('rankings/top-picks.json').collections, nights: read('nightlife/recurring-events.json').records, grids: dir('engineering/harvest').map(read) };
  fs.mkdirSync(WORK, { recursive: true }); fs.writeFileSync(cached, JSON.stringify(p)); return p;
}
// The live catalogue, read with the public key. Reading only.
export async function liveVenues({ maxAgeH = 12 } = {}) {
  const f = path.join(WORK, 'live.json'); if (fs.existsSync(f) && Date.now() - fs.statSync(f).mtimeMs < maxAgeH * 36e5) return JSON.parse(fs.readFileSync(f, 'utf8'));
  const env = Object.fromEntries(fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split(/\r?\n/).filter((l) => /^EXPO_PUBLIC_SUPABASE/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim().replace(/^"|"$/g, '')])); const out = [];
  for (let i = 0; ; i += 1000) { const r = await fetch(`${env.EXPO_PUBLIC_SUPABASE_URL}/rest/v1/venues?select=id,name,category,description,city,address,latitude,longitude,hours,moments,website,contact_phone,price_level,tags,is_stub,needs_review,market&market=eq.DZ&order=id&offset=${i}&limit=1000`, { headers: { apikey: env.EXPO_PUBLIC_SUPABASE_ANON_KEY, authorization: `Bearer ${env.EXPO_PUBLIC_SUPABASE_ANON_KEY}` } }); if (!r.ok) throw new Error(`catalogue: ${r.status} ${await r.text()}`); const l = await r.json(); out.push(...l); if (l.length < 1000) break; }
  fs.mkdirSync(WORK, { recursive: true }); fs.writeFileSync(f, JSON.stringify(out)); return out;
}
