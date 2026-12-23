// Catalogue intelligence report: every figure is counted from the local database at the time of
// writing. Estimates are labelled ESTIMATE; nothing here is a projection unless it says so.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './db.mjs';

const dirSize = (d) => { let n = 0, c = 0; if (!fs.existsSync(d)) return { bytes: 0, files: 0 }; for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { const s = dirSize(p); n += s.bytes; c += s.files; } else { n += fs.statSync(p).size; c++; } } return { bytes: n, files: c }; };
const mb = (b) => `${(b / 1e6).toFixed(1)} MB`;
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)}%` : '–');
const GENERIC = ['wifi', 'parking', 'card_payment', 'wheelchair_access', 'delivery', 'takeaway', 'reservations', 'kids_facilities', 'prayer_room', 'coffee', 'meals', 'rooms'];

export async function intelReport(db, log = console.log) {
  const q = (s, ...a) => db.prepare(s).all(...a); const one = (s, ...a) => db.prepare(s).get(...a);
  const md = []; const R = { generated: new Date().toISOString() };
  const places = one('select count(*) n from places').n; const venues = one('select count(*) n from catalog').n;
  const ver = q("select case when subject like 'venue:%' then 'venue' else 'place' end t, status, count(*) n from verification group by 1, 2 order by 1, 3 desc");
  const props = q("select case when subject like 'venue:%' then 'venue' when subject like 'pair:%' then 'pair' else 'place' end t, field, proposed_value pv, count(*) n, round(avg(confidence), 2) c from proposals group by 1, 2, case when field in ('duplicate_of','coordinates','region_id','place_type','category','cover_image','map_visibility') then field else proposed_value end order by 1, 2");
  const offTypes = q('select type, count(*) n, count(distinct place_id) places from offerings group by 1 order by 2 desc');
  const offSrc = q('select source, count(*) n, count(distinct place_id) places from offerings group by 1 order by 2 desc');
  const keyList = (arr) => arr.map((k) => `'${k}'`).join(',');
  const multi = q(`select o.place_id, p.name, v.place_type, count(distinct o.key) keys, count(distinct o.type) types, group_concat(distinct o.label) labels
    from offerings o join places p using(place_id) join verification v on v.subject = 'place:' || o.place_id
    where o.key not in (${keyList(GENERIC)}) and v.status not in ('duplicate','outside_region') group by 1 having keys >= 3 and types >= 2 order by keys desc`);
  const newAct = one(`select count(distinct place_id) n from offerings where type in ('activity','experience') and source in ('website_text','image_clip','osm','overture','menu_ocr','pdf_text','google_about')
    and place_id not in (select place_id from offerings where source = 'google_category' and type in ('activity','experience') and key = offerings.key)`).n;
  const corroborated = q(`select key, type, count(*) places from (select place_id, key, type, count(distinct source) s from offerings where type in ('activity','experience') group by 1, 2 having s >= 2) group by 1, 2 order by 3 desc`);
  const corrPlaces = one(`select count(distinct place_id) n from (select place_id, key from offerings where type in ('activity','experience') group by 1, 2 having count(distinct source) >= 2)`).n;
  const img = q('select status, count(*) n from images group by 1 order by 2 desc');
  const imgKinds = q("select kind, count(*) n, count(distinct place_id) places from images where analysed_at is not null group by 1 order by 2 desc");
  const shared = one("select count(*) n from (select sha1 from images where sha1 is not null and status = 'downloaded' group by sha1 having count(distinct place_id) >= 3)").n;
  const stock = one("select count(*) n from images where json_extract(labels, '$.stock') = 1").n;
  const photoPlaces = one("select count(distinct place_id) n from images where kind = 'photo' and coalesce(json_extract(labels, '$.stock'), 0) = 0").n;
  const content = q("select json_extract(labels, '$.content[0].k') k, count(*) n from images where kind = 'photo' and json_extract(labels, '$.content[0].s') >= 0.3 group by 1 order by 2 desc limit 25");
  const ocr = one("select count(*) tried, sum(length(ocr_text) > 0) withText from images where ocr_text is not null");
  const facts = q('select source_kind, kind, count(*) n, count(distinct place_id) places from extracted group by 1, 2 order by 1, 3 desc');
  const docs = q('select status, kind, count(*) n, sum(pages) pages, sum(ocr) ocr from documents group by 1, 2 order by 3 desc');
  const offers = q("select coalesce(source, 'website') source, kind, count(*) n, count(distinct place_id) agencies from agency_offers group by 1, 2 order by 1, 3 desc");
  const enr = q('select status, count(*) n from enrichment group by 1 order by 2 desc');
  const retried = one('select count(*) n, sum(status = \'ok\') ok from enrichment where attempts >= 2');
  const pages = one('select count(*) n, count(distinct place_id) places, sum(length(text)) chars from pages');
  const runs = q("select id, command, started_at, finished_at, round((julianday(finished_at) - julianday(started_at)) * 24 * 60, 1) minutes, stats from runs where command not like 'discover%' and started_at >= '2026-12-23 04:00' order by id");
  const store = { images: dirSize(path.join(DATA, 'images')), docs: dirSize(path.join(DATA, 'docs')), db: fs.statSync(path.join(DATA, 'discovery.sqlite')).size };
  const covers = (() => { try { return JSON.parse(fs.readFileSync(path.join(DATA, 'reports', 'catalogue-covers.json'), 'utf8')); } catch { return []; } })();
  const coverKinds = covers.reduce((m, c) => ((m[c.error ? 'failed' : c.kind] = (m[c.error ? 'failed' : c.kind] ?? 0) + 1), m), {});
  const coverContent = covers.filter((c) => c.kind === 'photo' && c.content?.[0]?.s >= 0.3).reduce((m, c) => ((m[c.content[0].k] = (m[c.content[0].k] ?? 0) + 1), m), {});
  const ogImg = one("select count(*) n from enrichment where status = 'ok' and og_image is not null and og_image != ''").n;
  const catProps = q("select field, proposed_value, reason, confidence, subject, current_value from proposals where subject like 'venue:%' order by field, confidence desc");
  const catNames = new Map(q('select venue_id, name, category from catalog').map((v) => [`venue:${v.venue_id}`, v]));
  const uncertain = q("select status, count(*) n from verification where status in ('needs_review','possibly_inactive','misclassified') group by 1");
  const reviewProps = one("select count(*) n from proposals where proposed_value = 'needs_review' or confidence < 0.6").n;

  md.push('# Purday catalogue intelligence: Algiers', '', `Generated ${R.generated}. Every number is counted from the local discovery database; nothing was written to production. Proposed corrections are an audit trail in the \`proposals\` table, not applied changes.`, '');
  md.push('## 1. Records audited', '', `| | |`, '|---|---|', `| Google listings classified and verified | ${places} |`, `| Catalogue venues audited | ${venues} |`, '');
  md.push('| Subject | Verdict | Records |', '|---|---|---|', ...ver.map((r) => `| ${r.t} | ${r.status} | ${r.n} |`), '');
  md.push('## 2. Proposed corrections (audit trail)', '', '| Subject | Field | Proposal | Records | Mean confidence |', '|---|---|---|---|---|', ...props.map((r) => `| ${r.t} | ${r.field} | ${['duplicate_of', 'coordinates', 'region_id', 'place_type', 'category', 'cover_image', 'map_visibility'].includes(r.field) ? '(various)' : r.pv} | ${r.n} | ${r.c} |`), '');
  md.push('## 3. Catalogue findings (production venues; nothing changed)', '', '| Venue | Field | Now | Proposed | Why | Confidence |', '|---|---|---|---|---|---|',
    ...catProps.filter((p) => ['coordinates', 'category', 'map_visibility', 'cover_image'].includes(p.field)).map((p) => { const v = catNames.get(p.subject); return `| ${v?.name ?? p.subject} (${v?.category ?? ''}) | ${p.field} | ${(p.current_value ?? '').slice(0, 40)} | ${(p.proposed_value ?? '').slice(0, 40)} | ${p.reason.replace(/\|/g, '/').slice(0, 160)} | ${p.confidence} |`; }), '');
  md.push('## 4. What people can do: offerings', '', 'One establishment, many offerings. Status: listed (a directory says so), stated (the business says so on its site or menu), observed (seen in a photo).', '',
    '| Offering type | Offerings | Places |', '|---|---|---|', ...offTypes.map((r) => `| ${r.type} | ${r.n} | ${r.places} |`), '', '| Evidence source | Offerings | Places |', '|---|---|---|', ...offSrc.map((r) => `| ${r.source} | ${r.n} | ${r.places} |`), '',
    `Places with an activity or experience found beyond what their Google category implies: **${newAct}**.`, `Places with at least one activity or experience confirmed by two or more independent sources: **${corrPlaces}**.`, '',
    '| Corroborated activity / experience | Type | Places |', '|---|---|---|', ...corroborated.slice(0, 25).map((r) => `| ${r.key} | ${r.type} | ${r.places} |`), '',
    `Establishments with several legitimate offerings (3+ specific offerings across 2+ types, generic services excluded): **${multi.length}**.`, '', '| Establishment | Type | Offerings |', '|---|---|---|', ...multi.slice(0, 30).map((m) => `| ${m.name} | ${m.place_type} | ${m.labels.split(',').slice(0, 10).join(', ')} |`), '');
  md.push('## 5. Photographs', '', '### Coverage before tonight', '', '| Source | Photos |', '|---|---|', `| Google listings (fast mode carries no image URLs) | 0 of ${places} |`, `| Catalogue covers (R2) | ${covers.length || one('select count(*) n from catalog where has_cover = 1').n} of ${venues} venues |`, `| Business websites with a share image (og:image) | ${ogImg} |`, '',
    '### Collected tonight', '', '| Image status | Images |', '|---|---|', ...img.map((r) => `| ${r.status} | ${r.n} |`), '',
    `Files on disk: ${store.images.files} images, ${mb(store.images.bytes)}; ${store.docs.files} PDFs, ${mb(store.docs.bytes)}. Places with at least one genuine photograph (not stock, not graphic): **${photoPlaces}**. Only gallery photos of 600 px or more count as evidence of a facility (teaser cards from chain brand libraries showed other places); collages, casino adverts and 3D renders never do. Stock-agency images: ${stock}. Images reused by 3+ places (chain or template assets, not evidence about one place): ${shared}.`, '',
    '| Image kind (pixels + OCR) | Images | Places |', '|---|---|---|', ...imgKinds.map((r) => `| ${r.kind} | ${r.n} | ${r.places} |`), '', '| What photographs show (CLIP, score ≥ 0.30) | Photos |', '|---|---|', ...content.map((r) => `| ${r.k} | ${r.n} |`), '');
  if (covers.length) md.push('### Catalogue covers analysed', '', '| Cover kind | Venues |', '|---|---|', ...Object.entries(coverKinds).map(([k, n]) => `| ${k} | ${n} |`), '', '| Cover shows | Venues |', '|---|---|', ...Object.entries(coverContent).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, n]) => `| ${k} | ${n} |`), '');
  md.push('## 6. OCR and extracted facts', '', `Images sent to OCR: ${ocr.tried ?? 0}; with readable text: ${ocr.withText ?? 0}. Windows OCR (French/English) and RapidOCR's Arabic PP-OCRv5 model run locally; Arabic lines take their digits from the Windows reading of the same line (the Arabic model garbles digits). Images with Arabic text read: ${one("select count(*) n from images where ocr_lang = 'fr-FR+ar'").n}.`, '',
    '| Source | Fact | Facts | Places |', '|---|---|---|---|', ...facts.map((r) => `| ${r.source_kind} | ${r.kind} | ${r.n} | ${r.places} |`), '',
    '### Documents (PDF)', '', '| Status | Kind | Documents | Pages | OCR pages |', '|---|---|---|---|---|', ...docs.map((r) => `| ${r.status} | ${r.kind ?? '–'} | ${r.n} | ${r.pages ?? 0} | ${r.ocr ?? 0} |`), '',
    '### Travel offers by source and freshness', '', '`expired`: every departure date printed is already past. Only `published` (a price and trip on a page dated this year, or a live web page without an old date) counts as currently advertised. Undated image or PDF adverts are kept but never counted as current.', '',
    '| Source | Kind | Offers | Agencies |', '|---|---|---|---|', ...offers.map((r) => `| ${r.source} | ${r.kind} | ${r.n} | ${r.agencies} |`), '');
  const ag = one("select count(distinct place_id) n from extracted where source_kind in ('page','pdf','image_ocr') and kind = 'package'").n;
  const agDet = q("select substr(kind, 5) k, count(*) n, count(distinct place_id) agencies from extracted where kind like 'pkg_%' group by 1 order by 2 desc");
  const agScope = q("select value, count(*) n, count(distinct place_id) agencies, min(price_value) lo, max(price_value) hi from extracted where kind = 'package' and price_value >= 1000 group by substr(value, 1, instr(value || ' — ', ' — ') - 1) order by agencies desc, n desc limit 30");
  md.push('## 7a. Travel agencies: packages and details', '', `Agencies with at least one priced package found in their pages, PDFs or adverts: **${ag}**.`, '',
    '| Package detail found beside a price | Mentions | Agencies |', '|---|---|---|', ...agDet.map((r) => `| ${r.k} | ${r.n} | ${r.agencies} |`), '',
    '| Package (as written) | Mentions | Agencies | From | To |', '|---|---|---|---|---|', ...agScope.map((r) => `| ${r.value.split(' — ')[0].slice(0, 50).replace(/\|/g, '/')} | ${r.n} | ${r.agencies} | ${r.lo} | ${r.hi} |`), '');
  md.push('## 7. Website enrichment', '', `Pages stored for re-analysis: ${pages.n} pages from ${pages.places} places (${mb(pages.chars ?? 0)} of text). Recoverable failures retried: ${retried.n ?? 0}, now readable: ${retried.ok ?? 0}.`, '', '| Status | Sites |', '|---|---|', ...enr.map((r) => `| ${r.status} | ${r.n} |`), '');
  md.push('## 8. Uncertain records', '', '| Verdict | Records |', '|---|---|', ...uncertain.map((r) => `| ${r.status} | ${r.n} |`), '', `Proposals that need a person (needs_review or confidence below 0.6): ${reviewProps}.`, '');
  md.push('## 9. Processing (measured)', '', '| Run | Started (UTC) | Minutes | Result |', '|---|---|---|---|', ...runs.map((r) => `| ${r.command.split(' ')[0]} #${r.id} | ${r.started_at} | ${r.minutes ?? 'running/killed'} | ${(r.stats ?? '').slice(0, 200).replace(/\|/g, '/')} |`), '',
    `Database ${mb(store.db)}.`, '');
  const out = path.join(DATA, 'reports'); fs.mkdirSync(out, { recursive: true });
  const stamp = R.generated.slice(0, 16).replace(/[:T]/g, '-'); const file = path.join(out, `intel-${stamp}.md`);
  fs.writeFileSync(file, md.join('\n')); fs.copyFileSync(file, path.join(out, 'intel-latest.md'));
  log(`intel: ${file}`);
  return { file };
}
