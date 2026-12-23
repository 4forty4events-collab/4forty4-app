// Image understanding, all local and free:
//  - CLIP (Xenova/clip-vit-base-patch32, quantised, via transformers.js in data/ml) labels each
//    downloaded image twice: what sort of image it is (photo, illustration, logo, menu, poster...)
//    and what it shows (pool, room, dish, beach...). Zero-shot: scores are relative, so a label is
//    kept only above a threshold, and photo content only for images that are photographs.
//  - Windows OCR (lib/ocr.ps1, French/English) reads text-bearing images; extract.mjs turns the
//    text into menu items, prices, packages, dates and contacts.
// Nothing here asserts a facility is operating: a photo is evidence that it existed when shot.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { DATA, ROOT, tx } from './db.mjs';
import { rowsFromOcr, factsFrom, mergeArabic, offerKind, MIN_PACKAGE_DZD } from './extract.mjs';
import { memoryGate, freeMb, stats as memStats } from './resources.mjs';
import { loadSharp } from './visual.mjs';
import { typeFromCategory, plausible, OFFERINGS } from './taxonomy.mjs';
const niceLabel = (key, prompt) => OFFERINGS[key]?.[1] ?? prompt.replace(/^an? /, '').replace(/^./, (c) => c.toUpperCase());

// Photo versus graphic: CLIP zero-shot proved unreliable for this on a hand-checked sample (a plain
// hotel bedroom scored "logo"), so it comes from pixels: graphics have few colours and large flat
// areas. Calibrated on hand-checked images: graphic if flat > 0.30 or < 400 colours; photo if
// flat < 0.25 and > 500 colours; otherwise uncertain. Text-heavy is decided by OCR, not CLIP.
export async function pixelStats(file) {
  const { data, info } = await loadSharp()(file).resize(160, 160, { fit: 'inside' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const n = info.width * info.height; const counts = new Map(); let flat = 0;
  for (let i = 0; i < data.length; i += 3) {
    const k = (data[i] >> 3) << 10 | (data[i + 1] >> 3) << 5 | (data[i + 2] >> 3); counts.set(k, (counts.get(k) ?? 0) + 1);
    if (i >= 3 && data[i] === data[i - 3] && data[i + 1] === data[i - 2] && data[i + 2] === data[i - 1]) flat++;
  }
  const top = [...counts.values()].sort((x, y) => y - x);
  return { colours: counts.size, top5: +(top.slice(0, 5).reduce((x, y) => x + y, 0) / n).toFixed(3), flat: +(flat / n).toFixed(3) };
}
// Revised 2026-12-23 after viewing the 27 catalogue covers it called graphics: black-and-white and
// hazy photographs have few colours but almost no exactly-flat areas (sensor noise), while logos and
// illustrations have large flat fills dominated by a handful of colours (top5 = share of the 5 most
// common colours).
export const pixelKind = (p) => {
  const top5 = p.top5 ?? 0;
  if (p.flat > 0.6 || (p.flat > 0.30 && top5 > 0.4) || (p.colours < 400 && p.flat >= 0.25 && top5 > 0.3)) return 'graphic';
  if (p.flat < 0.25 && (p.colours > 500 || top5 < 0.35)) return 'photo'; // a smooth gradient pattern has few colours AND a concentrated palette
  return 'uncertain';
};
export const STOCK = /getty ?images|gettyimages|shutterstock|istock|unsplash|pexels|adobe ?stock|depositphotos|freepik|123rf|dreamstime|pixabay/i;
// What a photograph shows -> the offering it is evidence for (type, key).
export const CONTENT = {
  swimming_pool: ['a swimming pool', 'facility', 'swimming_pool'],
  hotel_room: ['a hotel bedroom with a bed', 'facility', 'guest_rooms'],
  hotel_lobby: ['a hotel lobby or reception desk', 'facility', 'reception'],
  restaurant_dining: ['a restaurant dining room with tables', 'facility', 'restaurant_on_site'],
  food_dish: ['a plate of cooked food', 'food', 'meals'],
  pizza: ['a pizza', 'food', 'pizza'],
  grilled_meat: ['grilled meat or kebab', 'food', 'grill'],
  seafood: ['seafood or fish dish', 'food', 'seafood'],
  pastries: ['pastries, cakes or desserts', 'food', 'pastries_desserts'],
  coffee_drinks: ['coffee, tea or drinks in cups and glasses', 'food', 'coffee_drinks'],
  ice_cream: ['ice cream', 'food', 'ice_cream'],
  fast_food: ['a burger, sandwich or fries', 'food', 'fast_food'],
  terrace: ['an outdoor terrace with tables and chairs', 'facility', 'terrace'],
  beach: ['a sandy beach by the sea', 'activity', 'beach'],
  sea_view: ['a view over the sea', 'experience', 'sea_view'],
  garden_park: ['a garden or park with trees and lawns', 'facility', 'garden'],
  nature: ['mountains, forest or countryside', 'activity', 'nature_outing'],
  building: ['the outside of a building', 'place', 'building_exterior'],
  spa: ['a spa, massage room or hammam', 'facility', 'spa'],
  gym: ['a gym with fitness machines', 'facility', 'gym'],
  football: ['a football pitch', 'activity', 'football'],
  tennis_padel: ['a tennis or padel court', 'activity', 'tennis_padel'],
  playground: ['a children\'s playground', 'facility', 'kids_play'],
  amusement: ['amusement park rides', 'activity', 'amusement_rides'],
  bowling_games: ['a bowling alley or arcade games', 'activity', 'bowling_arcade'],
  cinema_stage: ['a cinema or theatre auditorium with seats', 'activity', 'shows_screenings'],
  nightlife: ['a dimly lit lounge or nightclub', 'activity', 'nightlife'],
  banquet: ['a decorated wedding or banquet hall', 'service', 'event_hosting'],
  conference: ['a conference or meeting room', 'facility', 'meeting_rooms'],
  boardroom: ['a boardroom with one long table and office chairs', 'facility', 'meeting_rooms'],
  suite_lounge: ['a hotel suite sitting room with armchairs or a dining table', 'facility', 'guest_rooms'],
  collage: ['a collage grid of several different photos', 'place', 'collage'],
  // Added after the second hand-check (karting shot read as bowling; a casino advert planted on a
  // residence's hacked site read as a reception). 'place' entries never become offerings.
  karting: ['go-karts racing on a karting track', 'activity', 'karting'],
  casino: ['a casino or gambling scene with poker chips or slot machines', 'place', 'gambling_spam'],
  render: ['a computer-generated 3D render', 'place', 'render'],
  shop: ['shelves of products in a shop', 'activity', 'shopping'],
  museum: ['museum exhibits or an art gallery', 'activity', 'museum_visit'],
  monument: ['a historic monument or old architecture', 'experience', 'heritage'],
  mosque: ['a mosque', 'place', 'mosque'],
  city_aerial: ['an aerial view of a city', 'place', 'city_view'],
  airplane: ['an airplane or airport', 'service', 'flights'],
  coach_bus: ['a tourist coach or bus', 'service', 'transport'],
  car: ['a car', 'service', 'car_rental'],
  boat: ['a boat or marina', 'activity', 'boat_trip'],
  horse: ['horse riding', 'activity', 'horse_riding'],
  diving: ['scuba diving or snorkelling under water', 'activity', 'diving'],
  desert: ['desert sand dunes', 'experience', 'desert_trip'],
  mecca: ['the Kaaba in Mecca or pilgrims', 'package', 'omra_hajj'],
  people_group: ['a group of people posing', 'place', 'people'],
  printed_text: ['a printed menu, price list or poster with text', 'place', 'text'],
  logo: ['a logo or brand emblem', 'place', 'logo'],
};
const CONTENT_MIN = 0.30;
// Hand-check of 20 analysed images (2026-12-23): every wrong offering came from a teaser card under
// 600 px (a chain's brand library: Bali rice terraces, a European ibis, a stock boardroom), every
// right one from a gallery photo of 700 px or more. Small images keep their labels but are not
// evidence of what the place has.
export const EVIDENCE_PX = 600;
export const MARGIN = 0.1; // the top label must lead the next by this much to count
export function imageOfferings(content, { width = 0, height = 0, placeKind = null } = {}) {
  if (Math.max(width, height) < EVIDENCE_PX) return [];
  const top = content.filter((x) => x.s >= CONTENT_MIN);
  if (!top.length || ['collage', 'casino', 'render'].includes(top[0].k)) return [];
  if ((content[0]?.s ?? 0) - (content[1]?.s ?? 0) < MARGIN && top.length < 2) return [];
  return top.slice(0, 2).map((x) => ({ k: x.k, s: x.s, def: CONTENT[x.k] }))
    .filter(({ def: [, type, key] }) => type !== 'place' && (!placeKind || plausible(placeKind, type, key)));
}

let clf = null;
async function classifier() {
  if (clf) return clf;
  const require = createRequire(path.join(DATA, 'ml', 'package.json'));
  const t = await import(pathToFileURL(require.resolve('@huggingface/transformers')).href);
  t.env.cacheDir = path.join(DATA, 'ml', 'models');
  clf = await t.pipeline('zero-shot-image-classification', 'Xenova/clip-vit-base-patch32', { dtype: 'q8' });
  return clf;
}

export async function classifyImage(file) {
  const c = await classifier();
  const cont = await c(file, Object.values(CONTENT).map((x) => x[0]));
  const contOf = Object.fromEntries(Object.entries(CONTENT).map(([k, v]) => [v[0], k]));
  const cTop = cont.map((x) => ({ k: contOf[x.label], s: +x.score.toFixed(3) }));
  const px = await pixelStats(file);
  return { kind: pixelKind(px), pixels: px, content: cTop.slice(0, 3) };
}

// Final kind once OCR is known: text-bearing images become menu / poster / document.
export function finalKind(pxKind, ocrChars, facts) {
  if (ocrChars >= 60) {
    const menuItems = facts.filter((f) => f.kind === 'menu_item').length; const pk = facts.filter((f) => f.kind === 'package').length;
    if (pk >= 1 || (facts.some((f) => f.kind === 'destination') && facts.some((f) => f.kind === 'price' || f.kind === 'date'))) return 'poster';
    if (menuItems >= 2) return 'menu';
    if (ocrChars >= 600 && pxKind !== 'photo') return 'document';
    if (pxKind !== 'photo') return 'text_graphic';
  }
  return pxKind;
}

// OCR a batch of image files with Windows OCR. Returns Map(file -> {text, lines, error}).
export function ocrBatch(files) {
  const dir = path.join(DATA, 'tmp', 'ocr'); fs.mkdirSync(dir, { recursive: true });
  const list = path.join(dir, `list-${process.pid}.txt`); const out = path.join(dir, `out-${process.pid}.jsonl`);
  fs.writeFileSync(list, files.join('\n'), 'utf8'); if (fs.existsSync(out)) fs.rmSync(out);
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ocr.ps1');
  spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, list, out, 'fr-FR'], { windowsHide: true, timeout: 600000 });
  const res = new Map();
  if (fs.existsSync(out)) for (const l of fs.readFileSync(out, 'utf8').split('\n').filter(Boolean)) { try { const j = JSON.parse(l.replace(/^﻿/, '')); res.set(j.path, j); } catch { /* bad line */ } }
  return res;
}

// Arabic: RapidOCR (PP-OCRv5 Arabic recogniser, ONNX, CPU) in its own venv, data/ml/pyocr. Optional:
// without it Arabic text is simply not read, and the report says so.
const AR_PY = path.join(DATA, 'ml', 'pyocr', 'Scripts', 'python.exe');
export const arabicOcrAvailable = () => fs.existsSync(AR_PY);
export function arOcrBatch(files) {
  const res = new Map(); if (!files.length || !arabicOcrAvailable()) return res;
  const dir = path.join(DATA, 'tmp', 'ocr'); fs.mkdirSync(dir, { recursive: true });
  const list = path.join(dir, `ar-list-${process.pid}.txt`); const out = path.join(dir, `ar-out-${process.pid}.jsonl`);
  fs.writeFileSync(list, files.join('\n'), 'utf8'); if (fs.existsSync(out)) fs.rmSync(out);
  const script = path.join(ROOT, 'ocr_ar.py');
  spawnSync(AR_PY, [script, list, out], { windowsHide: true, timeout: 900000, cwd: path.dirname(script) });
  if (fs.existsSync(out)) for (const l of fs.readFileSync(out, 'utf8').split('\n').filter(Boolean)) { try { const j = JSON.parse(l); res.set(j.path, j); } catch { /* bad line */ } }
  return res;
}

const TEXT_HINT = /menu|carte|tarif|prix|price|affiche|flyer|poster|promo|offre|brochure|programme|catalogue|planning|horaire/i;

export async function analyse(db, { limit = 500, ocrAll = false, stopFile = null, log = console.log } = {}) {
  const rows = db.prepare("select i.id, i.place_id, i.url, i.alt, i.file, i.width, i.height, p.category from images i join places p using(place_id) where i.status = 'downloaded' and i.analysed_at is null order by i.id limit ?").all(limit);
  log(`vision: ${rows.length} images to analyse`);
  const t0 = Date.now(); await classifier(); log(`vision: CLIP loaded in ${Date.now() - t0} ms, ${freeMb()} MB free`);
  const up = db.prepare("update images set kind = ?, kind_score = ?, labels = ?, analysed_at = datetime('now') where id = ?");
  const upOcr = db.prepare('update images set ocr_text = ?, ocr_lang = ? where id = ?');
  const insOff = db.prepare(`insert into offerings(place_id, type, key, label, status, source, evidence, confidence) values (?,?,?,?,?,?,?,?)
    on conflict(place_id, key, source) do update set confidence = max(confidence, excluded.confidence), evidence = excluded.evidence`);
  const insX = db.prepare('insert or ignore into extracted(place_id, source_kind, source_ref, kind, value, price_value, currency, context, confidence) values (?,?,?,?,?,?,?,?,?)');
  const insOffer = db.prepare("insert or ignore into agency_offers(place_id, url, title, destination, price_text, price_value, currency, dates_text, snippet, kind, retrieved_at, source) values (?,?,?,?,?,?,?,?,?,?,datetime('now'),'image_ocr')");
  const stats = { analysed: 0, photos: 0, byKind: {}, ocr: 0, withText: 0, facts: 0, offerings: 0, errors: 0 };
  const stopped = () => !!stopFile && fs.existsSync(stopFile);
  const BATCH = 40;
  for (let i = 0; i < rows.length; i += BATCH) {
    if (stopped()) { log('vision: STOP file found, stopping'); break; }
    await memoryGate(log, 'vision ', stopped);
    const batch = rows.slice(i, i + BATCH); const results = [];
    for (const r of batch) {
      const file = path.join(DATA, r.file);
      try { const c = await classifyImage(file); results.push({ r, file, c }); } catch (e) { stats.errors++; up.run('error', null, JSON.stringify({ error: e.message.slice(0, 120) }), r.id); }
    }
    // OCR: images that are text by nature, or whose name/alt says so.
    const toOcr = results.filter(({ r, c }) => ocrAll || c.kind !== 'photo' || c.content.some((x) => x.k === 'printed_text' && x.s >= 0.2) || TEXT_HINT.test(`${r.url} ${r.alt ?? ''}`));
    const ocr = toOcr.length ? ocrBatch(toOcr.map((x) => x.file)) : new Map();
    const ar = toOcr.length ? arOcrBatch(toOcr.map((x) => x.file)) : new Map();
    tx(db, () => {
      for (const { r, file, c } of results) {
        const ow = ocr.get(file); const oa = ar.get(file);
        const arRows = oa ? mergeArabic(oa.lines, ow?.lines) : [];
        if (arRows.length) stats.arabic = (stats.arabic ?? 0) + 1;
        const o = ow || oa ? { text: [ow?.text ?? '', ...arRows].filter(Boolean).join('\n'), lines: ow?.lines ?? [] } : null;
        const rowsT = [...(ow?.text ? rowsFromOcr(ow.lines ?? []) : []), ...arRows]; const ex = rowsT.length ? factsFrom(rowsT) : { facts: [], freshness: 'undated', latestYear: null };
        const chars = (o?.text ?? '').replace(/\s/g, '').length;
        const kind = finalKind(c.kind, chars, ex.facts);
        const stock = STOCK.test(r.url);
        // Content labels mean something only on photographs; on logos and graphics CLIP guesses wildly.
        const content = ['photo', 'uncertain'].includes(kind) ? c.content : c.content.filter((x) => ['printed_text', 'logo', 'collage'].includes(x.k));
        up.run(kind, c.content[0].s, JSON.stringify({ pixels: c.pixels, pixelKind: c.kind, content, ocrChars: chars, stock, evidence: Math.max(r.width ?? 0, r.height ?? 0) >= EVIDENCE_PX }), r.id);
        stats.analysed++; stats.byKind[kind] = (stats.byKind[kind] ?? 0) + 1;
        if (kind === 'photo' && !stock) {
          stats.photos++;
          const t = typeFromCategory(r.category); const placeKind = t?.kind ?? null;
          for (const { s: score, def: [label, type, key] } of imageOfferings(c.content, { width: r.width, height: r.height, placeKind })) {
            const x = { s: score };
            insOff.run(r.place_id, type, key, niceLabel(key, label), 'observed', 'image_clip', JSON.stringify({ image: r.url, score: x.s }), +(x.s * 0.8).toFixed(2)); stats.offerings++;
          }
        }
        if (o) {
          stats.ocr++;
          if (o.text && chars >= 12) {
            stats.withText++; upOcr.run(o.text.slice(0, 4000), arRows.length ? 'fr-FR+ar' : 'fr-FR', r.id);
            const { facts, freshness, latestYear } = ex;
            for (const f of facts) { insX.run(r.place_id, 'image_ocr', r.url, f.kind, f.value, f.price_value ?? null, f.currency ?? null, f.context ?? null, f.confidence); stats.facts++; }
            for (const f of facts.filter((f) => f.kind === 'package' && (f.currency === 'EUR' || f.price_value >= MIN_PACKAGE_DZD))) {
              // Departure dates all past -> expired; no date at all -> never counted as current.
              const kind = offerKind(o.text, freshness);
              insOffer.run(r.place_id, r.url, f.value.slice(0, 160), (f.value.split(' — ')[0] || null), f.value.split(' — ')[1] ?? null, f.price_value, f.currency, latestYear ? String(latestYear) : null, f.context, kind);
            }
          } else upOcr.run('', 'fr-FR', r.id);
        }
      }
    });
    log(`vision: ${Math.min(i + BATCH, rows.length)}/${rows.length} analysed, ${stats.withText} with text, ${freeMb()} MB free`);
  }
  stats.seconds = Math.round((Date.now() - t0) / 1000); stats.min_free_mb = memStats.minFreeMb; stats.memory_pauses = memStats.pauses;
  log(`vision: ${JSON.stringify(stats)}`);
  return stats;
}

// Catalogue covers (our own R2 photos, read-only): what each cover shows, and whether it is a
// photograph at all. Findings go to verification notes and proposals, never to production.
export async function catalogueCovers(db, { log = console.log, timeoutMs = 20000, gapMs = 0 } = {}) {
  const rows = db.prepare("select venue_id, name, category, cover_url from catalog where cover_url is not null and cover_url != ''").all();
  log(`covers: ${rows.length} catalogue covers`);
  const dir = path.join(DATA, 'images', 'covers'); fs.mkdirSync(dir, { recursive: true });
  const s = loadSharp(); const out = []; const stats = { covers: rows.length, analysed: 0, reused: 0, failed: 0, byKind: {} };
  // Checkpoint: covers classified by an earlier (possibly interrupted) run are reused, not redone.
  const saved = path.join(DATA, 'reports', 'catalogue-covers.json');
  const prior = new Map(); try { for (const c of JSON.parse(fs.readFileSync(saved, 'utf8'))) if (!c.error && c.kind) prior.set(c.venue_id, c); } catch { /* first run */ }
  const save = () => fs.writeFileSync(saved, JSON.stringify(out, null, 1));
  for (const v of rows) {
    const p = prior.get(v.venue_id);
    if (p && p.cover_url === v.cover_url) { out.push(p); stats.reused++; stats.byKind[p.kind] = (stats.byKind[p.kind] ?? 0) + 1; continue; }
    await memoryGate(log, 'covers ');
    const file = path.join(dir, `${v.venue_id}.jpg`);
    try {
      if (!fs.existsSync(file)) {
        if (gapMs) await new Promise((ok) => setTimeout(ok, gapMs));
        const r = await fetch(v.cover_url, { signal: AbortSignal.timeout(timeoutMs) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        await s(Buffer.from(await r.arrayBuffer())).rotate().resize({ width: 800, height: 800, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 82 }).toFile(file);
      }
      const c = await classifyImage(file);
      out.push({ ...v, ...c, stock: STOCK.test(v.cover_url) }); stats.analysed++; stats.byKind[c.kind] = (stats.byKind[c.kind] ?? 0) + 1;
    } catch (e) { stats.failed++; out.push({ ...v, error: e.message }); }
    if ((stats.analysed + stats.failed) % 100 === 0) { save(); log(`covers: ${stats.analysed + stats.failed + stats.reused}/${rows.length}, ${freeMb()} MB free`); }
  }
  save();
  log(`covers: ${JSON.stringify(stats)}`);
  return stats;
}

// Re-run only the content labels on analysed photographs (after the label list changes) and rebuild
// their image offerings. Kinds, OCR and extracted facts are kept; resumable via labels.relabelled.
export async function relabel(db, { stopFile = null, log = console.log } = {}) {
  const rows = db.prepare(`select i.id, i.place_id, i.url, i.file, i.width, i.height, i.labels, p.category from images i join places p using(place_id)
    where i.kind in ('photo', 'uncertain') and i.analysed_at is not null and coalesce(json_extract(i.labels, '$.relabelled'), 0) = 0`).all();
  log(`relabel: ${rows.length} photographs`);
  // A fresh pass rebuilds all image offerings; a resumed pass keeps what the first part already built.
  if (!db.prepare("select 1 from images where json_extract(labels, '$.relabelled') = 1 limit 1").get()) db.exec("delete from offerings where source = 'image_clip'");
  const c = await classifier(); const prompts = Object.values(CONTENT).map((x) => x[0]);
  const contOf = Object.fromEntries(Object.entries(CONTENT).map(([k, v]) => [v[0], k]));
  const up = db.prepare('update images set labels = ? where id = ?');
  const insOff = db.prepare(`insert into offerings(place_id, type, key, label, status, source, evidence, confidence) values (?,?,?,?,?,?,?,?)
    on conflict(place_id, key, source) do update set confidence = max(confidence, excluded.confidence)`);
  const stats = { photos: rows.length, relabelled: 0, offerings: 0, spam: 0, failed: 0 };
  for (let i = 0; i < rows.length; i += 40) {
    if (stopFile && fs.existsSync(stopFile)) { log('relabel: STOP'); break; }
    await memoryGate(log, 'relabel ');
    const batch = rows.slice(i, i + 40); const done = [];
    for (const r of batch) {
      try {
        const out = await c(path.join(DATA, r.file), prompts);
        done.push({ r, content: out.map((x) => ({ k: contOf[x.label], s: +x.score.toFixed(3) })).slice(0, 3) });
      } catch { stats.failed++; }
    }
    tx(db, () => {
      for (const { r, content } of done) {
        const l = JSON.parse(r.labels || '{}'); l.content = content; l.relabelled = 1; up.run(JSON.stringify(l), r.id);
        stats.relabelled++;
        if (['casino', 'render'].includes(content[0]?.k)) stats.spam++;
        if (l.stock) continue;
        const t = typeFromCategory(r.category);
        for (const { s, def: [label, type, key] } of imageOfferings(content, { width: r.width, height: r.height, placeKind: t?.kind ?? null })) {
          insOff.run(r.place_id, type, key, niceLabel(key, label), 'observed', 'image_clip', JSON.stringify({ image: r.url, score: s }), +(s * 0.8).toFixed(2)); stats.offerings++;
        }
      }
    });
    if ((i / 40) % 25 === 0) log(`relabel: ${Math.min(i + 40, rows.length)}/${rows.length}, ${freeMb()} MB free`);
  }
  log(`relabel: ${JSON.stringify(stats)}`);
  return stats;
}

// Re-judge stored image/PDF adverts with the current rules (expiry from printed dates, minimum
// package price) without re-reading the images. Nothing is deleted except sub-5,000 DA "packages",
// which are OCR misreads (a 25 DA trip to Djerba).
export function refreshOffers(db, { log = console.log } = {}) {
  const st = { checked: 0, dropped: 0, byKind: {} };
  const textOf = (o) => !o.source ? `${o.dates_text ?? ''} ${o.snippet ?? ''}` : o.source === 'pdf' ? db.prepare('select text from documents where place_id = ? and url = ?').get(o.place_id, o.url)?.text
    : db.prepare('select ocr_text text from images where place_id = ? and url = ?').get(o.place_id, o.url)?.text;
  tx(db, () => {
    for (const o of db.prepare("select id, place_id, url, source, kind, price_value, currency, dates_text, snippet from agency_offers").all()) {
      st.checked++;
      if (!o.source) { // website offers: only dated departures can change the verdict (to expired)
        if (offerKind(textOf(o), 'current_year') === 'expired' && o.kind !== 'expired') { db.prepare("update agency_offers set kind = 'expired' where id = ?").run(o.id); st.byKind.expired = (st.byKind.expired ?? 0) + 1; }
        continue;
      }
      if (o.currency !== 'EUR' && (o.price_value ?? 0) < MIN_PACKAGE_DZD) { db.prepare('delete from agency_offers where id = ?').run(o.id); st.dropped++; continue; }
      const text = textOf(o) ?? ''; const years = [...text.matchAll(/\b(20[12]\d)\b/g)].map((m) => +m[1]); const y = new Date().getFullYear();
      const fr = !years.length ? 'undated' : Math.max(...years) >= y ? 'current_year' : Math.max(...years) === y - 1 ? 'last_year' : 'stale';
      let k = offerKind(text, fr); if (o.source === 'pdf' && k === 'undated_advert') k = 'undated_document';
      db.prepare('update agency_offers set kind = ? where id = ?').run(k, o.id); st.byKind[k] = (st.byKind[k] ?? 0) + 1;
    }
  });
  log(`offers: ${JSON.stringify(st)}`);
  return st;
}

// Re-derive photo / graphic / uncertain from stored pixel statistics after the rule changes, for
// images whose kind came from pixels alone (OCR-decided kinds stay). Images that become photographs
// are queued for content labelling (relabel); images that stop being photographs lose image offerings.
export function rekind(db, { log = console.log } = {}) {
  const st = { checked: 0, changed: 0, toPhoto: 0, fromPhoto: 0 };
  const up = db.prepare('update images set kind = ?, labels = ? where id = ?');
  const delOff = db.prepare("delete from offerings where source = 'image_clip' and place_id = ? and json_extract(evidence, '$.image') = ?");
  tx(db, () => {
    for (const r of db.prepare("select id, place_id, url, kind, labels from images where kind in ('photo', 'graphic', 'uncertain') and labels is not null").all()) {
      const l = JSON.parse(r.labels); if (!l.pixels) continue; st.checked++;
      const k = pixelKind(l.pixels); if (k === r.kind) continue;
      st.changed++; l.pixelKind = k;
      if (k === 'photo' || k === 'uncertain') { l.relabelled = 0; if (r.kind === 'graphic') st.toPhoto++; }
      if (r.kind === 'photo' && k !== 'photo') { delOff.run(r.place_id, r.url); st.fromPhoto++; }
      up.run(k, JSON.stringify(l), r.id);
    }
  });
  // Catalogue covers (report file): same rule.
  const f = path.join(DATA, 'reports', 'catalogue-covers.json');
  try { const a = JSON.parse(fs.readFileSync(f, 'utf8')); let c = 0; for (const x of a) if (x.pixels) { const k = pixelKind(x.pixels); if (k !== x.kind) { x.kind_v1 = x.kind_v1 ?? x.kind; x.kind = k; c++; } } fs.writeFileSync(f, JSON.stringify(a, null, 1)); st.coversChanged = c; } catch { /* no covers yet */ }
  log(`rekind: ${JSON.stringify(st)}`);
  return st;
}
