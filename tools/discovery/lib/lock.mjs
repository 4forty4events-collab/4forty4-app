// One holder at a time, and never a dead one: the holder touches its file every 30 s. A process number alone is not proof of
// life (Windows gives it to another program later), so a lock nobody has touched for `staleMs` is free whatever its number.
// Creating it is one indivisible act of the file system ('wx': create, fail if it is there), so of many that start in the
// same instant exactly one wins. A dead lock is taken over in place, behind a gate only one can pass, after a second look.
import fs from 'node:fs';
const create = (f) => { try { const h = fs.openSync(f, 'wx'); fs.writeSync(h, String(process.pid)); fs.closeSync(h); return true; } catch (e) { if (['EEXIST', 'EPERM', 'EBUSY', 'EACCES'].includes(e.code)) return false; throw e; } };
const held = (f, staleMs) => { let pid; let age; try { pid = Number(fs.readFileSync(f, 'utf8')); age = Date.now() - fs.statSync(f).mtimeMs; } catch { return true; } // in someone's hands this instant
  if (!pid) return age < 5000; if (age >= staleMs) return false; if (pid === process.pid) return false; try { process.kill(pid, 0); return true; } catch { return false; } };
export function takeLock(file, { staleMs = 5 * 60e3 } = {}) {
  let mine = create(file);
  if (!mine && !held(file, staleMs)) { const gate = `${file}.gate`; try { if (Date.now() - fs.statSync(gate).mtimeMs > 60e3) fs.rmSync(gate); } catch { /* no gate left behind */ }
    if (create(gate)) { try { if (!held(file, staleMs)) { fs.writeFileSync(file, String(process.pid)); mine = true; } } finally { fs.rmSync(gate, { force: true }); } } }
  if (!mine) return false;
  const beat = setInterval(() => { try { const t = new Date(); fs.utimesSync(file, t, t); } catch { /* given back */ } }, 30e3); beat.unref(); process.once('exit', () => freeLock(file)); return true;
}
export function freeLock(file) { try { if (Number(fs.readFileSync(file, 'utf8')) === process.pid) fs.rmSync(file); } catch { /* already gone */ } }
