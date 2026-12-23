// PDF documents linked from business websites (menus, brochures, price lists, catalogues):
// download (capped), read the text layer, OCR scanned pages, extract facts. Resumable.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DATA, tx } from './db.mjs';
import { allowed } from './enrich.mjs';
import { factsFrom } from './extract.mjs';
import { ocrBatch } from './vision.mjs';
import { memoryGate, stats as memStats } from './resources.mjs';

const UA = 'PurdayDiscovery/0.1 (+https://purday.app)';
const MAX = 15_000_000;
const PY = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'pdftext.py');

export async function documents(db, { limit = 200, stopFile = null, log = console.log } = {}) {
  // Seed from enrichment's pdf links (homepages read earlier) as well as the visual crawl.
  const seed = db.prepare("insert or ignore into documents(place_id, url, status) values (?,?,'found')");
  tx(db, () => { for (const e of db.prepare("select place_id, pdf_links from enrichment where status = 'ok' and pdf_links != '[]'").all()) for (const u of JSON.parse(e.pdf_links)) seed.run(e.place_id, u); });
  const rows = db.prepare("select id, place_id, url from documents where status = 'found' order by id limit ?").all(limit);
  log(`docs: ${rows.length} PDFs to read`);
  const up = db.prepare("update documents set status = ?, kind = ?, file = ?, pages = ?, text = ?, ocr = ?, fetched_at = datetime('now'), error = ? where id = ?");
  const insX = db.prepare('insert or ignore into extracted(place_id, source_kind, source_ref, kind, value, price_value, currency, context, confidence) values (?,?,?,?,?,?,?,?,?)');
  const insOffer = db.prepare("insert or ignore into agency_offers(place_id, url, title, destination, price_text, price_value, currency, dates_text, snippet, kind, retrieved_at, source) values (?,?,?,?,?,?,?,?,?,?,datetime('now'),'pdf')");
  const dir = path.join(DATA, 'docs'); const pngDir = path.join(DATA, 'tmp', 'pdfpages'); fs.mkdirSync(dir, { recursive: true });
  const stats = { pdfs: rows.length, read: 0, scannedPages: 0, ocrPages: 0, menus: 0, brochures: 0, facts: 0, offers: 0, failed: 0 };
  for (const r of rows) {
    if (stopFile && fs.existsSync(stopFile)) { log('docs: STOP file found'); break; }
    await memoryGate(log, 'docs ');
    try {
      if (!(await allowed(r.url))) { up.run('robots_disallow', null, null, null, null, 0, null, r.id); continue; }
      const res = await fetch(r.url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30000), redirect: 'follow' });
      const len = Number(res.headers.get('content-length') ?? 0);
      if (!res.ok || len > MAX) { up.run(res.ok ? 'too_big' : 'http_error', null, null, null, null, 0, `HTTP ${res.status} ${len || ''}`, r.id); stats.failed++; continue; }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > MAX || buf.subarray(0, 4).toString() !== '%PDF') { up.run('not_pdf', null, null, null, null, 0, res.headers.get('content-type'), r.id); stats.failed++; continue; }
      const sha = crypto.createHash('sha1').update(buf).digest('hex'); const file = path.join(dir, `${sha}.pdf`);
      if (!fs.existsSync(file)) fs.writeFileSync(file, buf);
      const out = spawnSync('python', ['-I', PY, file, pngDir, '20'], { encoding: 'utf8', windowsHide: true, timeout: 180000 });
      const j = JSON.parse(out.stdout || '{}');
      if (j.error) throw new Error(j.error);
      let text = (j.text ?? []).join('\n'); let ocrPages = 0;
      if (j.scanned?.length) {
        stats.scannedPages += j.scanned.length;
        const o = ocrBatch(j.scanned);
        for (const p of j.scanned) { const t = o.get(p)?.text; if (t) { text += `\n${t}`; ocrPages++; } try { fs.rmSync(p); } catch { /* ignore */ } }
        stats.ocrPages += ocrPages;
      }
      const lines = text.split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
      const { facts, freshness, latestYear, menuish, tripish } = factsFrom(lines);
      const menuItems = facts.filter((f) => f.kind === 'menu_item').length; const packages = facts.filter((f) => f.kind === 'package').length;
      const kind = packages >= 1 || (tripish && facts.some((f) => f.kind === 'destination')) ? 'brochure' : menuItems >= 3 || menuish ? 'menu' : 'document';
      if (kind === 'menu') stats.menus++; if (kind === 'brochure') stats.brochures++;
      tx(db, () => {
        up.run('read', kind, path.relative(DATA, file), j.pages ?? null, text.slice(0, 20000), ocrPages, null, r.id);
        for (const f of facts) { insX.run(r.place_id, 'pdf', r.url, f.kind, f.value, f.price_value ?? null, f.currency ?? null, f.context ?? null, f.confidence); stats.facts++; }
        for (const f of facts.filter((f) => f.kind === 'package')) {
          const k = freshness === 'current_year' ? 'published' : freshness === 'stale' ? 'possibly_stale' : freshness === 'last_year' ? 'last_year' : 'undated_document';
          insOffer.run(r.place_id, r.url, f.value.slice(0, 160), f.value.split(' — ')[0] || null, f.value.split(' — ')[1] ?? null, f.price_value, f.currency, latestYear ? String(latestYear) : null, f.context, k); stats.offers++;
        }
      });
      stats.read++;
      log(`docs ${r.url.slice(0, 80)}: ${j.pages} page(s), ${kind}, ${facts.length} facts${ocrPages ? `, ${ocrPages} OCR page(s)` : ''}`);
    } catch (e) { up.run('error', null, null, null, null, 0, String(e.message).slice(0, 160), r.id); stats.failed++; }
  }
  stats.min_free_mb = memStats.minFreeMb; stats.memory_pauses = memStats.pauses;
  log(`docs: ${JSON.stringify(stats)}`);
  return stats;
}
