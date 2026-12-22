// Memory guard shared by discovery and enrichment. Before each unit of work: if free physical
// memory is under PAUSE_MB, wait (logging once a minute) until it is back over RESUME_MB.
// Progress is already saved per job, so a pause loses nothing. Thresholds via env.
import os from 'node:os';
export const PAUSE_MB = Number(process.env.DISCOVERY_PAUSE_MB ?? 1100);
export const RESUME_MB = Number(process.env.DISCOVERY_RESUME_MB ?? 1600);
export const freeMb = () => Math.round(os.freemem() / 1048576);
export const stats = { minFreeMb: Infinity, pauses: 0, pausedMs: 0 };
export async function memoryGate(log, label = '', shouldStop = () => false) {
  let mb = freeMb(); stats.minFreeMb = Math.min(stats.minFreeMb, mb);
  if (mb >= PAUSE_MB) return;
  stats.pauses++; const t0 = Date.now();
  log(`memory: ${mb} MB free (< ${PAUSE_MB}), pausing ${label}until ${RESUME_MB} MB`);
  let n = 0;
  while ((mb = freeMb()) < RESUME_MB) {
    if (shouldStop()) break;
    await new Promise((s) => setTimeout(s, 15000));
    if (++n % 4 === 0) log(`memory: still paused, ${mb} MB free`);
  }
  stats.pausedMs += Date.now() - t0;
  log(`memory: ${freeMb()} MB free, resuming ${label}after ${Math.round((Date.now() - t0) / 1000)} s`);
}
