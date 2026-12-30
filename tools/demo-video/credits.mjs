// Who took each photo seen while filming the cleared version, and its licence, asked of Wikimedia Commons:
//   node tools/demo-video/credits.mjs     reads cleared/photos-used.txt, writes cleared/credits.md
import fs from 'node:fs'; import path from 'node:path';
const D = path.resolve(import.meta.dirname, '../../dist-local/videos/cleared');
const names = [...new Set(fs.readFileSync(path.join(D, 'photos-used.txt'), 'utf8').split('\n').filter(Boolean).map((l) => { const p = l.split('?')[0].split('/'); const t = p.indexOf('thumb', 3); return decodeURIComponent(t > 0 ? p[t + 3] : p.at(-1)).replaceAll('_', ' ').normalize('NFC'); }))];
const text = (h) => (h ?? '').replace(/<[^>]+>/g, '').replaceAll('&amp;', '&').replace(/\s+/g, ' ').trim(); const rows = [];
for (let i = 0; i < names.length; i += 20) {
  const q = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', prop: 'imageinfo', iiprop: 'extmetadata|url', titles: names.slice(i, i + 20).map((n) => `File:${n}`).join('|') });
  const r = await (await fetch(`https://commons.wikimedia.org/w/api.php?${q}`, { headers: { 'user-agent': 'photo-credits/1.0' }, signal: AbortSignal.timeout(30000) })).json();
  for (const p of r.query.pages) { const m = p.imageinfo?.[0]?.extmetadata; rows.push({ n: p.title.slice(5), by: text(m?.Artist?.value), lic: text(m?.LicenseShortName?.value), url: p.imageinfo?.[0]?.descriptionurl }); }
}
// The town pictures on event cards ship with the app; their authors are in lib/events/scenes.js.
const own = [...fs.readFileSync(path.resolve(import.meta.dirname, '../../lib/events/scenes.js'), 'utf8').matchAll(/\{"id": "[^"]+".*?\}/g)].map((m) => JSON.parse(m[0]));
const bad = rows.filter((r) => !r.lic || !r.by); fs.writeFileSync(path.join(D, 'credits.md'), `# Photo credits\n\nPhotos from Wikimedia Commons loaded while filming; put this list with the video wherever it is published.\n\n${rows.sort((a, b) => a.n.localeCompare(b.n)).map((r) => `- "${r.n}", ${r.by || 'AUTHOR NOT FOUND'}, ${r.lic || 'LICENCE NOT FOUND'}. ${r.url ?? ''}`).join('\n')}\n\n## Town pictures on event cards (any of these may appear)\n\n${own.map((o) => `- "${o.title}", ${o.author}, ${o.licence}. ${o.page}`).join('\n')}\n`);
console.log(`${rows.length} photos and ${own.length} town pictures, ${bad.length} without an author or licence`, bad.map((b) => b.n));
