// Visual crawl: for places with a working website, keep the text of the home page and of a few
// relevant inner pages (gallery, menu, rooms, activities, offers), list every image candidate with
// where it came from, download a capped set for analysis, and list PDF documents.
// Images are third-party content: downloaded only to analyse them (RIGHTS.images), never published.
// Resumable: a place whose home page is already in `pages` is skipped.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { DATA } from './db.mjs';
import { get, allowed, parsePage, decode } from './enrich.mjs';
import { groupOf } from './categories.mjs';
import { memoryGate, freeMb, stats as memStats } from './resources.mjs';

const require = createRequire(path.join(DATA, 'ml', 'package.json'));
let sharp = null;
export function loadSharp() { if (!sharp) sharp = require('sharp'); return sharp; }

export const IMG_DIR = path.join(DATA, 'images');
const UA = 'PurdayDiscovery/0.1 (+https://purday.app)';
const MAX_IMG_BYTES = 5_000_000;
const PER_PLACE_DOWNLOADS = 12;
// Inner pages worth reading for what a place offers.
export const INNER = /galer|gallery|photo|album|menu|carte|nos-plats|plats|chambre|room|suite|h[ée]bergement|service|activit|loisir|piscine|pool|spa|wellness|fitness|restaurant|offre|promo|voyage|circuit|s[ée]jour|package|forfait|omra|hajj|excursion|event|[ée]v[ée]nement|tarif|prix|price|brochure|catalogue|about|propos|qui-sommes|facilit|equipement|équipement|عروض|رحلات|خدمات|قائمة/i;
const JUNK = /sprite|favicon|icon[s_-]|[-_/]icon\b|pixel|spacer|blank\.|loader|loading|placeholder|flag[s_-]|avatar|emoji|gravatar|wp-includes|\/tr\?|captcha|badge|rating|stars?\.|arrow|btn[-_]|button|bullet|social|facebook|instagram|twitter|whatsapp|youtube|tiktok|linkedin|paypal|visa\.|mastercard|cib\.|edahabia|google-?play|app-?store/i;

function imageCandidates(html, baseUrl, page) {
  const out = new Map();
  const add = (u, source, alt = null) => {
    if (!u) return; u = decode(u.trim());
    if (/^data:|\.svg(\?|$)/i.test(u)) return;
    let abs; try { abs = new URL(u, baseUrl).href; } catch { return; }
    if (!/^https?:/i.test(abs) || JUNK.test(abs)) return;
    if (!out.has(abs)) out.set(abs, { url: abs, source, alt: alt ? decode(alt).slice(0, 200) : null, page_url: page });
  };
  for (const m of html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:image|twitter:image)(?::src)?["'][^>]*content=["']([^"']+)/gi)) add(m[1], 'og_image');
  for (const m of html.matchAll(/<img\b([^>]*)>/gi)) {
    const a = m[1]; const attr = (n) => a.match(new RegExp(`\\b${n}=["']([^"']+)["']`, 'i'))?.[1];
    const srcset = attr('data-srcset') ?? attr('srcset');
    const best = srcset ? srcset.split(',').map((s) => s.trim().split(/\s+/)).sort((x, y) => (parseInt(y[1]) || 0) - (parseInt(x[1]) || 0))[0]?.[0] : null;
    add(attr('data-src') ?? attr('data-lazy-src') ?? attr('data-original') ?? best ?? attr('src'), 'img', attr('alt') ?? attr('title'));
  }
  for (const m of html.matchAll(/background(?:-image)?\s*:\s*url\(\s*['"]?([^'")]+)['"]?\s*\)/gi)) add(m[1], 'css_background');
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"']+\.(?:jpe?g|png|webp))["']/gi)) add(m[1], 'linked_image');
  for (const m of html.matchAll(/"image"\s*:\s*(?:\[\s*)?"([^"]+)"/g)) add(m[1].replace(/\\\//g, '/'), 'jsonld');
  return [...out.values()];
}

async function fetchBinary(url, timeoutMs = 20000) {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'image/avif,image/webp,image/*,application/pdf,*/*;q=0.5' }, redirect: 'follow', signal: ctrl.signal });
    const type = r.headers.get('content-type') ?? '';
    const len = Number(r.headers.get('content-length') ?? 0);
    if (len > MAX_IMG_BYTES * 4) { ctrl.abort(); return { status: r.status, type, buf: null, tooBig: true }; }
    const chunks = []; let size = 0; const reader = r.body?.getReader();
    if (reader) for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX_IMG_BYTES * 4) { ctrl.abort(); return { status: r.status, type, buf: null, tooBig: true }; } chunks.push(value); }
    return { status: r.status, type, buf: Buffer.concat(chunks) };
  } finally { clearTimeout(t); }
}

// Download one image, normalise to JPEG <= 1280 px, store by content hash.
export async function downloadImage(url) {
  const r = await fetchBinary(url);
  if (r.tooBig) return { status: 'too_big' };
  if (r.status >= 400 || !r.buf?.length) return { status: 'http_error', error: `HTTP ${r.status}` };
  if (!/image/i.test(r.type) && !/\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(url)) return { status: 'not_image', error: r.type };
  const sha1 = crypto.createHash('sha1').update(r.buf).digest('hex');
  const s = loadSharp();
  let meta; try { meta = await s(r.buf, { animated: false }).metadata(); } catch (e) { return { status: 'undecodable', error: e.message.slice(0, 120) }; }
  if ((meta.width ?? 0) < 200 || (meta.height ?? 0) < 150) return { status: 'too_small', sha1, width: meta.width, height: meta.height, bytes: r.buf.length };
  const file = path.join(IMG_DIR, sha1.slice(0, 2), `${sha1}.jpg`);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await s(r.buf, { animated: false }).rotate().resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toFile(file);
  }
  return { status: 'downloaded', sha1, width: meta.width, height: meta.height, bytes: r.buf.length, file: path.relative(DATA, file) };
}

// Which images to download first: share images and structured data, then ones whose name or
// alt text says what they show, then page order. Logos last.
const TELLING = /menu|carte|plat|dish|food|pizza|chambre|room|suite|piscine|pool|spa|hammam|gym|fitness|terrasse|terrace|plage|beach|vue|view|salle|hall|restaurant|caf[ée]|interieur|interior|exterieur|facade|galer|gallery|activit|loisir|kids|enfant|jeux|voyage|circuit|omra|promo|offre|affiche|flyer|poster|brochure|tarif/i;
const rank = (c) => (c.source === 'og_image' || c.source === 'jsonld' ? 0 : TELLING.test(`${c.url} ${c.alt ?? ''}`) ? 1 : /logo/i.test(`${c.url} ${c.alt ?? ''}`) ? 3 : 2);

export async function visualCrawl(db, { limit = 100, parallel = 2, stopFile = null, log = console.log } = {}) {
  const PRIORITY = ['stay', 'entertainment', 'outdoor', 'culture', 'sport_wellness', 'nightlife', 'agency', 'food', 'shopping'];
  const cand = db.prepare(`select p.place_id, p.name, p.category, e.url website, p.review_count from places p
      join enrichment e on e.place_id = p.place_id and e.status = 'ok'
      where p.coord_flag != 'outside_region' and not exists (select 1 from pages g where g.place_id = p.place_id)`).all()
    .map((r) => ({ ...r, kind: groupOf(r.category) }))
    .filter((r) => PRIORITY.includes(r.kind))
    .sort((a, b) => PRIORITY.indexOf(a.kind) - PRIORITY.indexOf(b.kind) || (b.review_count ?? 0) - (a.review_count ?? 0))
    .slice(0, limit);
  log(`visual: ${cand.length} places to crawl`);
  const insPage = db.prepare(`insert into pages(url, place_id, fetched_at, http_status, title, text, links, images) values (?,?,datetime('now'),?,?,?,?,?)
    on conflict(url) do update set fetched_at = excluded.fetched_at, http_status = excluded.http_status, title = excluded.title, text = excluded.text, links = excluded.links, images = excluded.images`);
  const insImg = db.prepare('insert or ignore into images(place_id, url, source, page_url, alt) values (?,?,?,?,?)');
  const upImg = db.prepare("update images set status = ?, file = ?, sha1 = ?, width = ?, height = ?, bytes = ?, fetched_at = datetime('now'), error = ? where place_id = ? and url = ?");
  const insDoc = db.prepare("insert or ignore into documents(place_id, url, status) values (?,?,'found')");
  const stats = { places: 0, pages: 0, candidates: 0, downloaded: 0, tooSmall: 0, failed: 0, docs: 0, errors: 0 };
  const stopped = () => !!stopFile && fs.existsSync(stopFile);
  let cursor = 0;
  const one = async (r) => {
    const home = await get(r.website);
    if (home.status >= 400 || !home.text) { insPage.run(r.website, r.place_id, home.status, null, null, '[]', '[]'); return; }
    const pages = [{ url: home.url, html: home.text, status: home.status }];
    const p0 = parsePage(home.text, home.url);
    const inner = [...new Map(p0.internal.filter((l) => INNER.test(`${l.url} ${l.label}`) && l.url !== home.url).map((l) => [l.url.replace(/\/$/, ''), l])).values()].slice(0, 4);
    for (const l of inner) {
      if (!(await allowed(l.url))) continue;
      try { const pg = await get(l.url); if (pg.status < 400 && pg.text) pages.push({ url: pg.url, html: pg.text, status: pg.status }); } catch { /* skip page */ }
      await new Promise((s) => setTimeout(s, 700));
    }
    const cands = new Map(); const docs = new Set();
    for (const pg of pages) {
      const parsed = pg === pages[0] ? p0 : parsePage(pg.html, pg.url);
      const imgs = imageCandidates(pg.html, pg.url, pg.url);
      for (const c of imgs) if (!cands.has(c.url)) cands.set(c.url, c);
      for (const d of parsed.pdf) docs.add(d);
      insPage.run(pg.url, r.place_id, pg.status, parsed.title, parsed.text ?? '', JSON.stringify(parsed.internal.slice(0, 80)), JSON.stringify(imgs.map((i) => i.url).slice(0, 80)));
      stats.pages++;
    }
    for (const c of cands.values()) insImg.run(r.place_id, c.url, c.source, c.page_url, c.alt);
    for (const d of docs) { insDoc.run(r.place_id, d); stats.docs++; }
    stats.candidates += cands.size;
    const order = [...cands.values()].sort((a, b) => rank(a) - rank(b));
    let got = 0; const seenSha = new Set();
    for (const c of order) {
      if (got >= PER_PLACE_DOWNLOADS) break;
      try {
        const d = await downloadImage(c.url);
        if (d.sha1 && seenSha.has(d.sha1)) { upImg.run('duplicate', null, d.sha1, d.width, d.height, d.bytes, null, r.place_id, c.url); continue; }
        if (d.sha1) seenSha.add(d.sha1);
        upImg.run(d.status, d.file ?? null, d.sha1 ?? null, d.width ?? null, d.height ?? null, d.bytes ?? null, d.error ?? null, r.place_id, c.url);
        if (d.status === 'downloaded') { got++; stats.downloaded++; } else if (d.status === 'too_small') stats.tooSmall++; else stats.failed++;
      } catch (e) { upImg.run('error', null, null, null, null, null, String(e.message).slice(0, 120), r.place_id, c.url); stats.failed++; }
    }
    log(`visual ${r.name} [${r.kind}]: ${pages.length} page(s), ${cands.size} image candidates, ${got} downloaded, ${docs.size} pdf`);
  };
  const worker = async () => {
    while (cursor < cand.length) {
      if (stopped()) { log('visual: STOP file found, stopping'); return; }
      await memoryGate(log, 'visual ', stopped);
      if (stopped()) return;
      const r = cand[cursor++];
      try { await one(r); stats.places++; } catch (e) { stats.errors++; log(`visual ${r.name}: ${e.message}`); try { insPage.run(r.website, r.place_id, null, null, null, '[]', '[]'); } catch { /* ignore */ } }
      if (stats.places % 50 === 0) log(`visual: ${stats.places}/${cand.length} places, ${stats.downloaded} images, ${freeMb()} MB free`);
      await new Promise((s) => setTimeout(s, 1000));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, parallel) }, worker));
  stats.min_free_mb = memStats.minFreeMb; stats.memory_pauses = memStats.pauses;
  log(`visual: ${JSON.stringify(stats)}`);
  return stats;
}

// One more attempt for image downloads that failed transiently (5xx, timeout, reset) on hosts that
// served other images fine. Hosts that never served an image are left alone; each image is retried
// once only (marked "retried" in error), so dead sources are not hit repeatedly.
export async function retryImages(db, { log = console.log } = {}) {
  const host = (u) => { try { return new URL(u).hostname; } catch { return '?'; } };
  const okHosts = new Set(db.prepare("select url from images where status = 'downloaded'").all().map((r) => host(r.url)));
  const rows = db.prepare(`select id, url from images where ((status = 'http_error' and error like 'HTTP 5%') or (status = 'error' and error not like '%locked%'))
    and coalesce(error, '') not like '%retried%'`).all().filter((r) => okHosts.has(host(r.url)));
  const up = db.prepare('update images set status = ?, sha1 = ?, width = ?, height = ?, bytes = ?, file = ?, error = ?, fetched_at = ? where id = ?');
  const st = { tried: rows.length, downloaded: 0, failed: 0 };
  for (const r of rows) {
    let d; try { d = await downloadImage(r.url); } catch (e) { d = { status: 'error', error: String(e.message ?? e).slice(0, 100) }; }
    if (d.status === 'downloaded') st.downloaded++; else st.failed++;
    up.run(d.status, d.sha1 ?? null, d.width ?? null, d.height ?? null, d.bytes ?? null, d.file ?? null, d.status === 'downloaded' ? null : `${d.error ?? d.status} (retried)`, new Date().toISOString(), r.id);
  }
  log(`retry-images: ${JSON.stringify(st)}`);
  return st;
}
