// One holder at a time, and never a dead one: the holder touches its file every 30 s. A process number alone is not proof of
// life (Windows gives it to another program later), so a lock nobody has touched for `staleMs` is free whatever its number.
import fs from 'node:fs';
export function takeLock(file, { staleMs = 5 * 60e3 } = {}) {
  try { const pid = Number(fs.readFileSync(file, 'utf8')); if (pid && pid !== process.pid && Date.now() - fs.statSync(file).mtimeMs < staleMs) { try { process.kill(pid, 0); return false; } catch { /* that run is gone */ } } } catch { /* free */ }
  fs.writeFileSync(file, String(process.pid)); const beat = setInterval(() => { try { const t = new Date(); fs.utimesSync(file, t, t); } catch { /* given back */ } }, 30e3); beat.unref(); process.once('exit', () => freeLock(file)); return true;
}
export function freeLock(file) { try { if (Number(fs.readFileSync(file, 'utf8')) === process.pid) fs.rmSync(file); } catch { /* already gone */ } }
