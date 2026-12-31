// Post-process `expo export -p web` output so it can be served by any static host.
//
// Why: Metro puts some assets under dist/assets/node_modules/... (fonts, navigation
// icons). Cloudflare Pages never uploads anything inside a `node_modules` folder, so
// those requests fell through to the SPA fallback (index.html) and the app, which
// waits for its fonts, rendered blank. Moving the folder to dist/assets/nm and
// rewriting the references fixes it everywhere (EAS Hosting serves it the same way).
//
// Usage: node scripts/web/prepare-static.mjs [distDir=dist]
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve(process.argv[2] ?? 'dist');
const from = path.join(dist, 'assets', 'node_modules');
const to = path.join(dist, 'assets', 'nm');
if (!fs.existsSync(from)) { console.log('prepare-static: nothing to move'); process.exit(0); }
if (fs.existsSync(to)) { console.error('prepare-static: dist/assets/nm already exists'); process.exit(1); }
// Windows may hold a freshly written folder for a moment (virus scan): try again rather than fail the build.
for (let i = 0; ; i++) { try { fs.renameSync(from, to); break; } catch (e) { if (i >= 9 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000); } }

let files = 0, refs = 0;
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { walk(p); continue; }
    if (!/\.(js|html|json|css|webmanifest)$/.test(e.name)) continue;
    const s = fs.readFileSync(p, 'utf8');
    const n = s.split('/assets/node_modules/').length - 1;
    if (!n) continue;
    fs.writeFileSync(p, s.split('/assets/node_modules/').join('/assets/nm/'));
    files += 1; refs += n;
  }
};
walk(dist);

const left = [];
const scan = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name === 'node_modules') left.push(p); scan(p); } } };
scan(dist);
if (left.length) { console.error('prepare-static: node_modules folders remain:', left); process.exit(1); }
console.log(`prepare-static: moved assets/node_modules -> assets/nm; rewrote ${refs} references in ${files} file(s)`);
