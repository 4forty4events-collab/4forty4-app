// After a production deploy: keeps this build's scripts and rules, so the next release can carry them (see pack-scripts.mjs).
// Usage: node scripts/web/keep-release.mjs [distDir=dist]
import fs from 'node:fs'; import path from 'node:path';
const dist = path.resolve(process.argv[2] ?? 'dist'), to = path.resolve('dist-local/last-release'), rel = '_expo/static/js/web';
if (!fs.readFileSync(path.join(dist, '_headers'), 'utf8').includes('# Packed by')) { console.error('keep-release: this build was not packed'); process.exit(1); }
fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(path.join(to, rel), { recursive: true }); fs.cpSync(path.join(dist, rel), path.join(to, rel), { recursive: true }); fs.copyFileSync(path.join(dist, '_headers'), path.join(to, '_headers')); fs.copyFileSync(path.join(dist, 'index.html'), path.join(to, 'index.html'));
console.log(`keep-release: ${fs.readdirSync(path.join(to, rel)).length} scripts kept in ${to}`);
