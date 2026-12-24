// Openverse (openly licensed images from Flickr, Wikimedia and others) for catalogue venues without
// a cover. Only CC0, public domain, CC BY and CC BY-SA. A result is a candidate only when its title
// or tags carry the venue's own name words AND an Algiers marker (Alger, Algiers, Algérie,
// الجزائر or the venue's commune), so a same-named place elsewhere does not qualify. Every
// candidate is looked at by a person before it is published (status 'found' until then).
import { tx } from './db.mjs';
import { tokens, stripDiacritics } from './normalize.mjs';
import { distinct, setPlaceWords } from './dataset.mjs';

const UA = 'PurdayCatalogueBot/1.0 (destination catalogue; https://purday.app)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LIC = { cc0: 'CC0 1.0', pdm: 'Public domain', by: 'CC BY', 'by-sa': 'CC BY-SA' };
const MARK = /\b(alger|algiers|algeri[ae]|algerie|dz)\b|الجزائر/i;

export async function openverse(db, { log = console.log, minutes = 1e6, categories = ['culture', 'outdoor', 'hotel', 'sports', 'entertainment', 'shopping', 'nightlife', 'wellness'] } = {}) {
  const until = Date.now() + minutes * 60e3;
  const communeWords = db.prepare('select name from communes').all().flatMap((r) => [...tokens(r.name)]);
  setPlaceWords(communeWords);
  db.exec("create table if not exists openverse_checked (venue_id text primary key, at text default (datetime('now')), results integer)");
  const venues = db.prepare(`select venue_id, name, category, address from catalog where has_cover = 0 and category in (${categories.map(() => '?').join(',')})
    and venue_id not in (select venue_id from openverse_checked)`).all(...categories);
  const ins = db.prepare(`insert or ignore into image_candidates(venue_id, source, url, page_url, title, width, height, licence, artist, credit_required, match, confidence, kind, thumb_url, status)
    values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'found')`);
  const done = db.prepare('insert or replace into openverse_checked(venue_id, results) values (?,?)');
  const st = { venues: venues.length, queried: 0, candidates: 0, stoppedBy: null };
  for (const v of venues) {
    if (Date.now() > until) { st.stoppedBy = 'time'; break; }
    const own = [...distinct(v.name)];
    if (!own.length) { done.run(v.venue_id, -1); continue; } // generic name: a search would only find other places
    const q = `${v.name} Alger`;
    const r = await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&license=cc0,pdm,by,by-sa&page_size=20`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) }).catch(() => null);
    if (!r) { await sleep(5000); continue; }
    if (r.status === 429) { st.limited = (st.limited ?? 0) + 1; if (st.limited > 3) { st.stoppedBy = 'rate limit'; log('openverse: rate limited; resumes next run'); break; } await sleep(65000); continue; }
    if (!r.ok) { done.run(v.venue_id, -2); await sleep(1500); continue; }
    const j = await r.json(); st.queried++;
    const commune = stripDiacritics(String(v.address ?? '')).toLowerCase();
    let n = 0;
    tx(db, () => {
      for (const x of j.results ?? []) {
        const text = stripDiacritics(`${x.title ?? ''} ${(x.tags ?? []).map((t) => t.name).join(' ')}`).toLowerCase();
        const words = new Set([...tokens(text)]);
        const hits = own.filter((w) => words.has(w)).length;
        if (hits < Math.min(2, own.length)) continue;
        if (!MARK.test(text) && !(commune && text.includes(commune))) continue;
        if (!x.url || (x.width && x.width < 640)) continue;
        const lic = `${LIC[x.license] ?? x.license}${x.license_version && !['cc0', 'pdm'].includes(x.license) ? ` ${x.license_version}` : ''}`;
        n += ins.run(v.venue_id, `openverse:${x.source}`, x.url, x.foreign_landing_url, String(x.title ?? '').replace(/<[^>]+>/g, '').slice(0, 200), x.width ?? null, x.height ?? null, lic, x.creator ?? null,
          ['cc0', 'pdm'].includes(x.license) ? 0 : 1, `title/tags name the venue (${hits}/${own.length} words) and Algiers`, 0.7, 'photo', x.thumbnail ?? x.url).changes;
      }
    });
    done.run(v.venue_id, (j.results ?? []).length); st.candidates += n;
    await sleep(7000);
  }
  log(`openverse: ${JSON.stringify(st)}`);
  return st;
}
