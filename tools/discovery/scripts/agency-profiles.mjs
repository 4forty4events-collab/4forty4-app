// Finds each known agency's own Instagram, Facebook, phone and e-mail on its OWN website: the only
// place that can vouch for them. One page per site (the home page, then "contact" if needed),
// robots.txt obeyed, nothing opened on Instagram or Facebook. Resumable; writes local files only.
//   node tools/discovery/scripts/agency-profiles.mjs [--parallel=16]
import fs from 'node:fs'; import dns from 'node:dns/promises';
import { createReader } from '../../../lib/events/reader.js'; import { facebookOf, handleOf } from '../../../lib/events/posts.js'; import { fold } from '../../../lib/events/listing.js';
const DIR = 'tools/discovery/data/agencies/'; const OUT = `${DIR}profiles.json`; const N = Number(/--parallel=(\d+)/.exec(process.argv.join(' '))?.[1] ?? 16);
const list = JSON.parse(fs.readFileSync(`${DIR}directory.json`, 'utf8')).filter((o) => o.website); const done = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
const read = createReader({ fetch, resolve: (h) => dns.resolve4(h), deadline: Date.now() + 9 * 60e3 });
const key = (t) => fold(t).replace(/[^a-z0-9]/g, ''); const words = (t) => fold(t).replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w.length > 3 && !/^(voyages?|travel|tours?|agence|tourisme|tourism|agency|algerie|algeria|services?|group|international)$/.test(w));
// how well an account's name fits the agency's name or its own domain
export function fits(handle, name, site) { const h = key(handle); const host = key(new URL(site).hostname.replace(/^www\./, '').split('.')[0]); if (host.length > 3 && (h.includes(host) || host.includes(h))) return 1; const w = words(name); return w.some((x) => h.includes(x)) ? 0.9 : key(name).slice(0, 6) === h.slice(0, 6) ? 0.8 : 0; }
export function profilesIn(html, name, site) {
  const links = [...html.matchAll(/(?:href|content)\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1].replace(/&amp;/g, '&')); const uniq = (a) => [...new Set(a.filter(Boolean))]; const pick = (all, id) => { const s = all.map((h) => [h, fits(id(h), name, site)]).sort((a, b) => b[1] - a[1]); if (!s.length) return null; if (s[0][1]) return { value: s[0][0], sure: 0.95 }; return s.length === 1 ? { value: s[0][0], sure: 0.7 } : null; };
  return { instagram: pick(uniq(links.filter((l) => /instagram\.com/i.test(l)).map(handleOf)), (h) => h), facebook: pick(uniq(links.filter((l) => /(facebook|fb)\.com/i.test(l)).map(facebookOf)), (u) => u.split('.com/')[1]),
    phone: uniq(links.filter((l) => /^tel:/i.test(l)).map((l) => decodeURIComponent(l.slice(4)).replace(/[^\d+]/g, '')).filter((p) => p.length >= 9 && p.length <= 14))[0] ?? null, email: uniq(links.filter((l) => /^mailto:/i.test(l)).map((l) => decodeURIComponent(l.slice(7).split('?')[0]).trim().toLowerCase()).filter((e) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e)))[0] ?? null, contact: links.find((l) => /contact/i.test(l) && !/^(mailto|tel|#)/i.test(l)) ?? null };
}
let n = 0; const queue = list.filter((o) => !done[o.id]); const save = () => fs.writeFileSync(OUT, JSON.stringify(done, null, 1));
await Promise.all(Array.from({ length: N }, async () => { while (queue.length) { const o = queue.shift(); const at = new Date().toISOString(); try {
  const p = await read(o.website); let r = profilesIn(p.html, o.name, p.url); if (!r.instagram && !r.facebook && r.contact) { const u = new URL(r.contact, p.url); if (u.host === new URL(p.url).host) { const q = await read(u.href).catch(() => null); if (q) { const c = profilesIn(q.html, o.name, q.url); r = { ...c, phone: r.phone ?? c.phone, email: r.email ?? c.email }; } } }
  delete r.contact; done[o.id] = { name: o.name, site: p.url, at, ...r };
} catch (e) { done[o.id] = { name: o.name, site: o.website, at, failure: e.reason ?? 'unreachable' }; } n += 1; if (n % 40 === 0) { save(); console.log(`${n}/${n + queue.length}`); } } }));
save(); const v = Object.values(done); console.log({ sites: v.length, instagram: v.filter((x) => x.instagram).length, facebook: v.filter((x) => x.facebook).length, email: v.filter((x) => x.email).length, phone: v.filter((x) => x.phone).length, not_read: v.filter((x) => x.failure).length });
