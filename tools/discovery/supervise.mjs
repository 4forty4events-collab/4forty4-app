#!/usr/bin/env node
// Keeps the national acquisition going by itself. Start it once:   node supervise.mjs      (or collection.cmd)
// Stop it and everything it started: create the file data/STOP.    See where it is: data/national/status.md
//
// It keeps ONE collector running, restarts it if it dies, stops it when memory is really short and starts it again when
// there is room. Every `every` minutes the results are placed, checked, merged and counted beside the collector when memory
// allows, otherwise in its place for a few minutes. When the queue is empty it asks whether the country is covered; thin
// provinces and kinds are asked again; only then does it move on to reading the places' own websites. It publishes nothing.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn, execFile } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { takeLock, freeLock } from './lib/lock.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url)); const DATA = path.join(ROOT, 'data'); const NAT = path.join(DATA, 'national');
// The decision, alone and testable. s: what is true now -> what to do.
export function decide(s, L) {
  if (s.stop) return s.collector || s.processor ? 'end-children' : 'exit';
  if (s.freeMb < L.critical) return s.processor ? 'kill-processor' : s.collector ? 'kill-collector' : 'wait';
  const alone = s.waitedLong ? L.tight : L.alone; // counting needs about 430 MB, collecting about 100
  if (s.due && !s.processor) { if (s.freeMb >= (s.collector ? L.both : alone)) return 'process'; if (s.overdue && s.collector && !s.yielding && s.freeMb >= alone - 80) return 'yield'; if (s.yielding && !s.collector) return 'give-up'; }
  if (!s.collector && !s.yielding && s.pending > 0) return s.freeMb >= L.start && s.now >= s.notBefore ? 'collect' : 'wait';
  if (!s.collector && !s.processor && s.pending === 0) return s.freeMb >= alone && s.now >= s.notBefore ? 'next-phase' : 'wait';
  return 'wait';
}
export const LIMITS = { critical: 300, start: 600, tight: 700, alone: 900, both: 1300 };
// Tries again quickly at first, then less often: a fault that stays must not become a storm of restarts.
export const backoff = (fails) => Math.min(30, 2 ** Math.max(0, fails - 1)) * 60e3;

async function main() {
  const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : Number(process.argv[i + 1]); }; const every = arg('every', 45) * 60e3; const LOCK = path.join(DATA, 'supervisor.lock'); const STOP = path.join(DATA, 'STOP'); const PAUSE = path.join(DATA, 'STOP.collector');
  fs.mkdirSync(path.join(DATA, 'logs'), { recursive: true }); if (fs.existsSync(STOP)) { console.log('paused (data/STOP is there); nothing started. Resume with: collection.cmd resume'); return; } const logf = path.join(DATA, 'logs', 'supervisor.log'); const log = (t) => { const l = `${new Date().toISOString()} ${t}`; console.log(l); fs.appendFileSync(logf, l + '\n'); };
  if (!takeLock(LOCK)) { console.log('supervisor: already running; nothing started'); return; } fs.rmSync(PAUSE, { force: true });
  const { DatabaseSync } = await import('node:sqlite'); const db = new DatabaseSync(path.join(DATA, 'discovery.sqlite'), { readOnly: true }); db.exec('pragma busy_timeout = 30000');
  const Q = db.prepare("select sum(j.status in ('pending','running')) pending, sum(j.status = 'done') done, sum(j.status = 'failed') failed from jobs j where j.cell_id in (select id from cells where region_id <> 'algiers')"); const count = () => { const r = Q.get(); return { pending: r.pending ?? 0, done: r.done ?? 0, failed: r.failed ?? 0 }; };
  const R = db.prepare('select count(*) n from enrichment'); const sites = () => R.get().n; // websites read so far: while a round still reads new ones, the next follows at once
  const K = { collector: null, processor: null }; const S = { began: Date.now(), lastProcess: 0, fails: 0, notBefore: 0, yielding: false, phase: 'collecting', restarts: 0, memoryStops: 0, chromeMb: null }; const c0 = count(); let q = c0; let lastSeen = 0; const pace = [];
  const counted = () => { try { return fs.statSync(path.join(NAT, 'scoreboard.json')).mtimeMs; } catch { return 0; } };
  const start = (what, args) => { const out = fs.openSync(path.join(DATA, 'logs', 'national-rounds.out'), 'a'); const p = spawn(process.execPath, ['--no-warnings', 'run.mjs', ...args], { cwd: ROOT, stdio: ['ignore', out, out], windowsHide: true, env: { ...process.env, DISCOVERY_PAUSE_MB: '450', DISCOVERY_RESUME_MB: '600', COLLECT_STOP: PAUSE, SUPERVISOR_PID: String(process.pid) } }); fs.closeSync(out); K[what] = p; if (what === 'processor') S.read = sites(); const t = Date.now(); log(`${what} started (${args.join(' ')})`); let over = false;
    const end = (code) => { if (over) return; over = true; K[what] = null; log(`${what} ended (${code ?? 'stopped'}) after ${Math.round((Date.now() - t) / 60e3)} min`); if (what === 'processor') { S.yielding = false; fs.rmSync(PAUSE, { force: true }); if (code === 0) S.lastProcess = Date.now(); else S.lastProcess = Date.now() - every + 10 * 60e3; } if (p.wanted) return; if (code === 0 && Date.now() - t > 60e3) S.fails = 0; else { S.fails += 1; S.notBefore = Date.now() + backoff(S.fails); S.restarts += 1; } }; p.on('close', end); p.on('error', (e) => { log(`${what}: ${e.message}`); end(-1); }); };
  const kill = (what) => { const p = K[what]; if (!p || p.wanted) return; p.wanted = true; execFile('taskkill', ['/PID', String(p.pid), '/T', '/F'], () => {}); }; // our own child and what it started, nothing else
  const chrome = () => new Promise((ok) => execFile('tasklist', ['/FI', 'IMAGENAME eq chrome.exe', '/FO', 'CSV', '/NH'], { windowsHide: true, timeout: 20000 }, (e, t) => ok(e ? null : Math.round(t.split(/\r?\n/).reduce((s, l) => s + (Number((l.split('","')[4] ?? '').replace(/\D/g, '')) || 0), 0) / 1024))));
  const board = () => { try { return JSON.parse(fs.readFileSync(path.join(NAT, 'scoreboard.json'), 'utf8')); } catch { return null; } }; const checks = () => { try { const o = {}; for (const r of JSON.parse(fs.readFileSync(path.join(NAT, 'assessment.json'), 'utf8')).rows) o[r.state] = (o[r.state] ?? 0) + 1; return o; } catch { return {}; } };
  const status = (freeMb, act) => { pace.push([Date.now(), q.done]); while (pace.length > 2 && Date.now() - pace[0][0] > 60 * 60e3) pace.shift(); const mins = (Date.now() - pace[0][0]) / 60e3; const perMin = mins >= 5 ? (q.done - pace[0][1]) / mins : null; const b = board();
    const o = { at: new Date().toISOString(), phase: S.phase, doing: [K.collector && 'collecting', K.processor && 'processing'].filter(Boolean).join(' and ') || act, freeMb, chromeMb: S.chromeMb, searches: q, sinceStart: q.done - c0.done, perMinute: perMin && +perMin.toFixed(1), hoursLeft: perMin ? +(q.pending / perMin / 60).toFixed(1) : null, restarts: S.restarts, memoryStops: S.memoryStops, counted: b && { at: b.at, unique: b.all.unique, verified: b.all.levels.verified, hours: b.all.hours, usable: b.all.usable, kinds: b.kinds }, coverage: checks() };
    fs.writeFileSync(path.join(NAT, 'status.json'), JSON.stringify(o, null, 1)); fs.writeFileSync(path.join(NAT, 'status.md'), `# Acquisition, ${o.at.slice(0, 16)} UTC\n\n${o.phase}: ${o.doing}. ${q.done} searches done, ${q.pending} left, ${q.failed} failed${perMin ? `; ${o.perMinute} a minute over the last hour, about ${o.hoursLeft} h left` : ''}. Free memory ${freeMb} MB, Chrome ${S.chromeMb ?? '?'} MB. Restarts ${S.restarts}, stops for memory ${S.memoryStops}.\n\n${b ? `Counted ${b.at.slice(0, 16)}: ${b.all.unique} unique places, ${b.all.levels.verified} confirmed, ${b.all.usable} ready for an outing.\n\n| Kind | Unique | Confirmed | Ready |\n|---|---|---|---|\n${Object.entries(b.kinds).map(([k, v]) => `| ${k} | ${v.unique} | ${v.verified} | ${v.usable} |`).join('\n')}\n\n` : ''}Province and kind: ${Object.entries(o.coverage).map(([k, v]) => `${k} ${v}`).join('; ')}\n`); return o; };
  log(`supervisor: started, ${q.pending} searches waiting, ${os.freemem() / 1048576 | 0} MB free`); let low = 0; let tick = 0; let lastWait = '';
  for (;;) {
    if (Date.now() - lastSeen > 30e3) { q = count(); lastSeen = Date.now(); } if (tick++ % 30 === 0) S.chromeMb = await chrome();
    const freeMb = Math.round(os.freemem() / 1048576); low = freeMb < LIMITS.critical ? low + 1 : 0; const since = Date.now() - Math.max(S.lastProcess, counted()); const s = { stop: fs.existsSync(STOP), freeMb: low && low < 3 ? LIMITS.critical : freeMb, collector: !!K.collector, processor: !!K.processor, yielding: S.yielding, pending: q.pending, due: since > every, overdue: since > 2 * every, waitedLong: since > 6 * every, now: Date.now(), notBefore: S.notBefore };
    const act = decide(s, LIMITS);
    if (act === 'exit') { status(freeMb, 'stopped'); log('supervisor: stopped by data/STOP'); break; } else if (act === 'end-children') { kill('processor'); fs.writeFileSync(PAUSE, 'stop'); }
    else if (act === 'kill-collector' || act === 'kill-processor') { S.memoryStops += 1; S.notBefore = Date.now() + 60e3; log(`memory: ${freeMb} MB free, Chrome ${S.chromeMb} MB; ${act.slice(5)} stopped, what is done is saved`); kill(act.slice(5)); low = 0; }
    else if (act === 'process') start('processor', ['national', 'process', '--sites', S.phase === 'enriching' ? '80' : '0']);
    else if (act === 'yield') { if (!S.yielding) { S.yielding = true; log('processing is overdue: the collector finishes its circle and makes room'); fs.writeFileSync(PAUSE, 'yield'); } }
    else if (act === 'give-up') { S.yielding = false; S.lastProcess = Date.now() - every + 15 * 60e3; fs.rmSync(PAUSE, { force: true }); log(`no room to process (${freeMb} MB free): collecting goes on, tried again in 15 minutes`); }
    else if (act === 'collect') { fs.rmSync(PAUSE, { force: true }); S.phase = 'collecting'; start('collector', ['collect', '--minutes', '720']); }
    else if (act === 'next-phase') { const a = checks(); if (S.phase !== 'enriching' && !S.deepened) { S.deepened = true; start('processor', ['national', 'deepen']); } else if (S.phase !== 'enriching') { S.phase = 'enriching'; log(`discovery: queue empty and thin spots asked again. ${JSON.stringify(a)}. Now the places' own websites`); start('processor', ['national', 'process', '--sites', '80']); } else if (sites() > S.read && Date.now() - S.lastProcess > 60e3) start('processor', ['national', 'process', '--sites', '80']); }
    if (q.pending > 0) S.deepened = S.deepened && S.phase !== 'enriching' ? S.deepened : false;
    if (tick % 3 === 1) { const o = status(freeMb, act); if (tick % 180 === 1) log(`progress: ${q.done} done, ${q.pending} left, ${o.perMinute ?? '?'} a minute, ${freeMb} MB free, Chrome ${S.chromeMb} MB`); } if (act === 'wait' && !s.collector && !s.processor) { const w = freeMb < (q.pending ? LIMITS.start : LIMITS.alone) ? 'waiting for memory' : 'waiting to try again'; if (w !== lastWait) log(`${w}: ${freeMb} MB free, Chrome ${S.chromeMb} MB`); lastWait = w; } else lastWait = '';
    await new Promise((r) => setTimeout(r, 10e3));
  }
  fs.rmSync(PAUSE, { force: true }); db.close(); freeLock(LOCK);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
