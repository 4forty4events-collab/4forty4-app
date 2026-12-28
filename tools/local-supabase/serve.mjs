// Serves the local web build (single-page fallback) on 8081 and 8082, loopback only.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const dist = process.env.DIST ? path.resolve(process.env.DIST) : path.join(path.dirname(fileURLToPath(import.meta.url)), '.dist');
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
// The real site-wide headers, so a policy that would block a feature in production blocks it here.
const site = Object.fromEntries(fs.readFileSync(fileURLToPath(new URL('../../public/_headers', import.meta.url)), 'utf8').split(/^\/\*\s*$/m)[1].split(/\r?\n\s*\r?\n/)[0].trim().split(/\r?\n/).map((l) => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
for (const port of (process.env.PORTS ?? '8081,8082').split(',').map(Number)) http.createServer((q, s) => {
  let f = path.join(dist, path.normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)));
  if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(dist, 'index.html');
  s.writeHead(200, { ...site, 'Content-Type': T[path.extname(f)] ?? 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
