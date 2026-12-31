// Adapter for gosom/google-maps-scraper (MIT) in fast mode: one search (term) around one
// point. Fast mode is plain HTTP (no browser), returns up to ~20 places per batch and
// `depth` batches, restricted to `radius` metres around the point.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './db.mjs';

export const BIN = process.env.GMAPS_BIN ?? path.join(DATA, 'bin', 'google_maps_scraper-1.32.0-windows-amd64.exe');
export const BATCH = 20;

export function zoomFor(radiusM) {
  if (radiusM > 3500) return 13;
  if (radiusM > 1800) return 14;
  if (radiusM > 900) return 15;
  return 16;
}

export function parseResults(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const l = line.trim();
    if (!l) continue;
    try { const v = JSON.parse(l); if (Array.isArray(v)) out.push(...v.filter(Boolean)); else if (v && v.place_id) out.push(v); } catch { /* partial line */ }
  }
  return out;
}

export function searchPoint({ lat, lng, radiusM, term, lang = 'fr', depth = 10, timeoutMs = 240000, workDir }) {
  return new Promise((resolve) => {
    const dir = fs.mkdtempSync(path.join(workDir ?? path.join(DATA, 'tmp'), 'job-'));
    const input = path.join(dir, 'q.txt'); const results = path.join(dir, 'r.jsonl'); const logf = path.join(dir, 'log.txt');
    fs.writeFileSync(input, `${term}\n`);
    const args = ['-fast-mode', '-geo', `${lat.toFixed(6)},${lng.toFixed(6)}`, '-zoom', String(zoomFor(radiusM)), '-radius', String(Math.round(radiusM)),
      '-depth', String(depth), '-lang', lang, '-json', '-input', input, '-results', results, '-exit-on-inactivity', '1m', '-c', '1'];
    const t0 = Date.now();
    const log = fs.openSync(logf, 'w');
    const child = spawn(BIN, args, { stdio: ['ignore', log, log], windowsHide: true });
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs);
    child.on('close', (code) => {
      clearTimeout(timer); fs.closeSync(log);
      const text = fs.existsSync(results) ? fs.readFileSync(results, 'utf8') : '';
      const logText = fs.existsSync(logf) ? fs.readFileSync(logf, 'utf8') : '';
      const records = parseResults(text);
      const errors = logText.split(/\r?\n/).filter((l) => /"level":"(error|fatal)"|panic|429|captcha|unusual traffic/i.test(l)).slice(-3);
      fs.rmSync(dir, { recursive: true, force: true });
      resolve({ records, code, timedOut, ms: Date.now() - t0, errors, args });
    });
    child.on('error', (e) => { clearTimeout(timer); resolve({ records: [], code: -1, timedOut: false, ms: Date.now() - t0, errors: [String(e.message)], args }); });
  });
}

// Many terms round one point in ONE run: a single small process (about 45 MB) and about 2 s a term instead of 10.
// Each term carries its own id, which comes back on every result. -> Map id -> records
export function searchBatch({ lat, lng, radiusM, terms, lang = 'fr', depth = 10, timeoutMs = 300000 }) {
  return new Promise((resolve) => {
    const dir = fs.mkdtempSync(path.join(DATA, 'tmp', 'job-')); const input = path.join(dir, 'q.txt'); const results = path.join(dir, 'r.jsonl'); const logf = path.join(dir, 'log.txt');
    fs.writeFileSync(input, terms.map((t) => `${t.term} #!#${t.id}`).join('\n') + '\n'); const t0 = Date.now(); const out = fs.openSync(logf, 'w'); let timedOut = false; let over = false;
    const end = (code, more = []) => { if (over) return; over = true; clearTimeout(timer); fs.closeSync(out); const text = fs.existsSync(results) ? fs.readFileSync(results, 'utf8') : ''; const said = fs.readFileSync(logf, 'utf8');
      const by = new Map(terms.map((t) => [String(t.id), []])); for (const r of parseResults(text)) if (r) by.get(String(r.input_id))?.push(r);
      const errors = [...more, ...said.split(/\r?\n/).filter((l) => /"level":"(error|fatal)"|panic|"status(Code)?":429|captcha|unusual traffic/i.test(l)).slice(-3)]; try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* tidied next time */ }
      resolve({ by, code, timedOut, errors, blocked: errors.some((e) => /429|captcha|unusual traffic/i.test(e)), ms: Date.now() - t0 }); };
    const child = spawn(BIN, ['-fast-mode', '-geo', `${lat.toFixed(6)},${lng.toFixed(6)}`, '-zoom', String(zoomFor(radiusM)), '-radius', String(Math.round(radiusM)), '-depth', String(depth), '-lang', lang, '-json', '-input', input, '-results', results, '-exit-on-inactivity', '1m', '-c', '2'], { stdio: ['ignore', out, out], windowsHide: true });
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeoutMs); child.on('close', (code) => end(code)); child.on('error', (e) => end(-1, [String(e.message)]));
  });
}
