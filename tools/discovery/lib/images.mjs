// Image-gap register and licensed photo discovery for catalogue venues.
//
// Register (image_gaps): one row per catalogue venue without a cover, with what is known about
// photos elsewhere: a Google Maps listing photo (found, not republishable: Google/user content),
// photos on the business's own website (found, not republishable without the owner's permission),
// and licensed candidates from Wikimedia Commons / Wikidata (republishable under their licence).
//
// Matching a Commons photo to a venue needs BOTH: the file lies within 250 m (600 m for outdoor and
// culture) and its title, object name or description carries a distinctive word of the venue's
// name (commune and trade words do not count). A photo of a nearby building never qualifies.
import { tx } from './db.mjs';
import { metres } from './geo.mjs';
import { tokens, nameSimilarity, stripDiacritics } from './normalize.mjs';
import { distinct, setPlaceWords } from './dataset.mjs';

const UA = 'PurdayCatalogueBot/1.0 (destination catalogue enrichment; contact via purday.app)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) }); if (r.status === 429 || r.status >= 500) { await sleep(5000 * (i + 1)); continue; } return await r.json(); } catch { await sleep(3000 * (i + 1)); }
  }
  return null;
}
const strip = (h) => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
export const FREE = /^(cc0|public domain|pd|cc by(-sa)? [1-4]\.0|cc by(-sa)?[ -]?[1-4]\.0|cc-by(-sa)?-[1-4]\.0|cc by-sa 3\.0 igo|attribution|gfdl)/i;
export const NO_CREDIT = /^(cc0|public domain|pd)/i;

export function nameInText(venueName, text) {
  const t = new Set([...tokens(stripDiacritics(text ?? ''))]);
  const d = [...distinct(venueName)];
  if (!d.length) return false;
  const hit = d.filter((w) => t.has(w)).length;
  // the similarity fallback only when the text names something beyond a commune or a trade word
  return hit >= Math.min(2, d.length) || (distinct(text ?? '').size > 0 && nameSimilarity(venueName, text ?? '') >= 0.85);
}

export async function imageGaps(db, { log = console.log, limit = 100000, minutes = 1e6 } = {}) {
  const until = Date.now() + minutes * 60e3;
  setPlaceWords(db.prepare('select name from communes').all().flatMap((r) => [...tokens(r.name)]));
  db.exec(`create table if not exists image_gaps (venue_id text primary key, name text, category text, lat real, lng real,
      google_photo integer, own_site_photos integer, commons_checked_at text, status text, note text);
    create table if not exists image_candidates (id integer primary key, venue_id text not null, source text not null, url text not null, page_url text,
      title text, width integer, height integer, licence text, artist text, credit_required integer, distance_m real, match text, confidence real,
      kind text, thumb_url text, status text default 'found', reviewed text, created_at text default (datetime('now')), unique(venue_id, url))`);
  const venues = db.prepare('select venue_id, google_place_id, name, category, lat, lng from catalog where has_cover = 0 and lat is not null').all().slice(0, limit);
  const gthumb = db.prepare('select thumbnail from places where place_id = ?');
  const site = db.prepare("select count(*) n from images where place_id = ? and status = 'downloaded' and kind = 'photo' and width >= 600");
  const insGap = db.prepare(`insert into image_gaps(venue_id, name, category, lat, lng, google_photo, own_site_photos, status) values (?,?,?,?,?,?,?,?)
    on conflict(venue_id) do update set google_photo = excluded.google_photo, own_site_photos = excluded.own_site_photos`);
  tx(db, () => { for (const v of venues) insGap.run(v.venue_id, v.name, v.category, v.lat, v.lng, v.google_place_id && gthumb.get(v.google_place_id)?.thumbnail ? 1 : 0, v.google_place_id ? site.get(v.google_place_id).n : 0, 'open'); });

  // Wikidata: every item with an image and coordinates within 30 km of Algiers centre (one query).
  const sparql = `SELECT ?item ?itemLabel ?arLabel ?img ?coord WHERE { SERVICE wikibase:around { ?item wdt:P625 ?coord. bd:serviceParam wikibase:center "Point(3.0588 36.7538)"^^geo:wktLiteral. bd:serviceParam wikibase:radius "30". } ?item wdt:P18 ?img. OPTIONAL { ?item rdfs:label ?arLabel FILTER(lang(?arLabel) = "ar") } SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en". } }`;
  const wdDone = db.prepare("select count(*) n from image_candidates where source = 'wikidata'").get().n > 0 && db.prepare('select count(*) n from image_gaps where commons_checked_at is not null').get().n > 0;
  const wd = wdDone ? null : await api(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(sparql)}`);
  const items = (wd?.results?.bindings ?? []).map((b) => { const m = b.coord.value.match(/Point\(([-\d.]+) ([-\d.]+)\)/); return { qid: b.item.value.split('/').pop(), label: b.itemLabel?.value, ar: b.arLabel?.value, file: decodeURIComponent(b.img.value.split('Special:FilePath/').pop()), lat: +m[2], lng: +m[1] }; });
  log(`images: ${venues.length} venues without a cover; ${items.length} Wikidata items with an image near Algiers`);
  const st = { venues: venues.length, wikidataMatches: 0, commonsQueried: 0, commonsMatches: 0 };
  const insCand = db.prepare(`insert or ignore into image_candidates(venue_id, source, url, page_url, title, distance_m, match, confidence, status) values (?,?,?,?,?,?,?,?,'found')`);
  const OPEN = new Set(['outdoor', 'culture', 'tourism']);
  for (const v of venues) {
    const R = OPEN.has(v.category) ? 600 : 250;
    for (const it of items) {
      const d = metres(v, it); if (d > R) continue;
      if (nameInText(v.name, it.label) || (it.ar && nameSimilarity(v.name, it.ar) >= 0.85)) { insCand.run(v.venue_id, 'wikidata', `File:${it.file}`, `https://www.wikidata.org/wiki/${it.qid}`, it.label, Math.round(d), `wikidata item "${it.label}" ${Math.round(d)} m`, 0.85); st.wikidataMatches++; }
    }
  }
  // Commons geosearch per venue (files with coordinates near the venue), 1 request a second.
  const done = db.prepare('update image_gaps set commons_checked_at = datetime(\'now\') where venue_id = ?');
  const todo = db.prepare('select venue_id from image_gaps where commons_checked_at is null').all().map((r) => r.venue_id);
  const byId = new Map(venues.map((v) => [v.venue_id, v]));
  const one = async (id) => {
    const v = byId.get(id); if (!v) { done.run(id); return; }
    const R = OPEN.has(v.category) ? 600 : 250;
    const j = await api(`https://commons.wikimedia.org/w/api.php?action=query&list=geosearch&gsnamespace=6&gscoord=${v.lat}|${v.lng}&gsradius=${R}&gslimit=50&format=json`);
    if (!j) return; // not marked: retried next run
    st.commonsQueried++;
    for (const g of j?.query?.geosearch ?? []) {
      const title = g.title.replace(/^File:/, '').replace(/\.[a-z]+$/i, '').replace(/[_-]+/g, ' ');
      if (nameInText(v.name, title)) { insCand.run(v.venue_id, 'commons', g.title, `https://commons.wikimedia.org/wiki/${encodeURIComponent(g.title)}`, title, Math.round(g.dist), `file title names the venue, ${Math.round(g.dist)} m`, 0.75); st.commonsMatches++; }
    }
    done.run(id);
  };
  for (let i = 0; i < todo.length; i += 1) {
    if (Date.now() > until) { log('images: time limit, commons search resumes next run'); break; }
    await one(todo[i]);
    if (i % 100 === 0) log(`images: commons ${i}/${todo.length}, matches ${st.commonsMatches}`);
    await sleep(300);
  }
  // Licence, author and size for every candidate (50 titles a request).
  const cands = db.prepare("select distinct url from image_candidates where width is null").all().map((r) => r.url);
  const up = db.prepare('update image_candidates set licence = ?, artist = ?, credit_required = ?, width = ?, height = ?, kind = ?, thumb_url = ? where url = ?');
  for (let i = 0; i < cands.length; i += 50) {
    const titles = cands.slice(i, i + 50).join('|');
    const j = await api(`https://commons.wikimedia.org/w/api.php?action=query&prop=imageinfo&iiprop=url|size|extmetadata|mime&iiurlwidth=1280&titles=${encodeURIComponent(titles)}&format=json`);
    const norm = new Map((j?.query?.normalized ?? []).map((n) => [n.to, n.from]));
    for (const p of Object.values(j?.query?.pages ?? {})) {
      const ii = p.imageinfo?.[0]; if (!ii) continue; const m = ii.extmetadata ?? {};
      const lic = strip(m.LicenseShortName?.value); const artist = strip(m.Artist?.value).slice(0, 200);
      const kind = /svg|gif/.test(ii.mime ?? '') ? 'graphic' : 'photo';
      up.run(lic || null, artist || null, NO_CREDIT.test(lic) ? 0 : 1, ii.width, ii.height, kind, ii.thumburl ?? ii.url, norm.get(p.title) ?? p.title);
    }
    await sleep(1000);
  }
  const s = db.prepare(`select count(distinct venue_id) venues, count(*) files, sum(licence is not null) licensed, count(distinct case when kind = 'photo' and width >= 800 then venue_id end) photo_venues from image_candidates`).get();
  log(`images: ${JSON.stringify({ ...st, candidateVenues: s.venues, files: s.files, licensed: s.licensed, photoVenues: s.photo_venues })}`);
  return { ...st, ...s };
}

// Commons full-text search by name (files without coordinates are invisible to geosearch). A file is
// a candidate when its title names the venue (own words) and carries an Algiers marker or the
// commune; licence and size come from the imageinfo step of imageGaps (rows with width null).
// ids: search exactly these venues (e.g. ones whose only cover came from the retired Google import), whatever their cover state
export async function commonsSearch(db, { log = console.log, minutes = 1e6, categories = ['culture', 'outdoor', 'hotel', 'sports', 'entertainment', 'shopping', 'nightlife', 'wellness', 'restaurant', 'cafe'], ids = null } = {}) {
  const until = Date.now() + minutes * 60e3;
  setPlaceWords(db.prepare('select name from communes').all().flatMap((r) => [...tokens(r.name)]));
  db.exec("create table if not exists commons_search_checked (venue_id text primary key, at text default (datetime('now')), hits integer)");
  const venues = ids
    ? db.prepare(`select venue_id, name, category, address from catalog where venue_id in (select value from json_each(?))
        and venue_id not in (select venue_id from commons_search_checked)`).all(JSON.stringify(ids))
    : db.prepare(`select venue_id, name, category, address from catalog where has_cover = 0 and category in (${categories.map(() => '?').join(',')})
    and venue_id not in (select venue_id from commons_search_checked) order by case category when 'culture' then 0 when 'outdoor' then 1 when 'hotel' then 2 when 'sports' then 3 else 4 end`).all(...categories);
  const ins = db.prepare(`insert or ignore into image_candidates(venue_id, source, url, page_url, title, match, confidence, status) values (?,?,?,?,?,?,?,'found')`);
  const done = db.prepare('insert or replace into commons_search_checked(venue_id, hits) values (?,?)');
  const MARK = /\b(alger|algiers|algeri[ae]|algerie|argel|algier)\b|الجزائر/i;
  const st = { venues: venues.length, queried: 0, candidates: 0 };
  for (const v of venues) {
    if (Date.now() > until) { log('commons-search: time limit, resumes next run'); break; }
    const own = [...distinct(v.name)];
    if (!own.length) { done.run(v.venue_id, -1); continue; }
    const j = await api(`https://commons.wikimedia.org/w/api.php?action=query&list=search&srnamespace=6&srlimit=20&format=json&srsearch=${encodeURIComponent(`${own.join(' ')} Alger`)}`);
    if (!j) continue;
    st.queried++;
    const commune = stripDiacritics(String(v.address ?? '')).toLowerCase();
    let n = 0;
    for (const s of j.query?.search ?? []) {
      const title = s.title.replace(/^File:/, '').replace(/\.[a-z]+$/i, '').replace(/[_-]+/g, ' ');
      const t = stripDiacritics(title).toLowerCase();
      const words = new Set([...tokens(title)]);
      const hits = own.filter((w) => words.has(w)).length;
      if (hits < Math.min(2, own.length)) continue;
      if (!MARK.test(t) && !(commune && t.includes(commune))) continue;
      n += ins.run(v.venue_id, 'commons-search', s.title, `https://commons.wikimedia.org/wiki/${encodeURIComponent(s.title.replace(/ /g, '_'))}`, title, `file title names the venue (${hits}/${own.length}) and Algiers`, 0.7).changes;
    }
    done.run(v.venue_id, n); st.candidates += n;
    await sleep(300);
  }
  log(`commons-search: ${JSON.stringify(st)}`);
  return st;
}
