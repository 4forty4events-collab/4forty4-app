import fs from 'node:fs'; const F = 'tools/experience/evening.json';
// `--proposed`: also what research/build.mjs has ready for review, to see what it would change.
const P = 'research/reviewed/proposed.json'; const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : []);
// The evening places and facts we propose, laid over the catalogue as the database would hold them.
export function withEvening(venues) { const E = [...read(F), ...(process.argv.includes('--proposed') ? read(P) : [])]; const by = new Map(venues.map((v) => [v.id, v])); for (const e of E) { if (e.hide) { by.delete(e.id); continue; } const o = by.get(e.id); by.set(e.id, { market: 'DZ', ...(o ?? {}), ...e.set, id: e.id, moments: e.whole && e.set.moments ? e.set.moments : e.set.moments ? { ...(o?.moments ?? {}), ...e.set.moments, why: [...(o?.moments?.why ?? []), ...(e.set.moments.why ?? [])] } : o?.moments ?? null }); } return [...by.values()]; }
