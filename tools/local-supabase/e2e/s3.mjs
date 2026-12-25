// A stand-in for the private R2 bucket: S3 path-style PUT/GET/DELETE, in memory. It verifies
// AWS SigV4 signatures, expiry and signed headers itself, so an unsigned, expired, altered or
// wrong-size request is refused as R2 would. It is NOT R2; the real bucket stays untested here.
import http from 'node:http';
import crypto from 'node:crypto';
export const KEY = 'local-access'; export const SECRET = 'local-secret';
const objects = new Map(); let failNext = 0; let slow = 0;
const h = (k, m) => crypto.createHmac('sha256', k).update(m).digest();
const enc = (s) => encodeURIComponent(s).replace(/[!*'()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
function verify(req, u, len) {
  const q = Object.fromEntries(u.searchParams); const sig = q['X-Amz-Signature']; if (!sig) return 'unsigned';
  delete q['X-Amz-Signature'];
  const d = q['X-Amz-Date']; const at = Date.UTC(+d.slice(0, 4), d.slice(4, 6) - 1, +d.slice(6, 8), +d.slice(9, 11), +d.slice(11, 13), +d.slice(13, 15));
  if (Date.now() > at + q['X-Amz-Expires'] * 1000) return 'expired';
  const names = q['X-Amz-SignedHeaders'].split(';');
  const canon = [req.method, u.pathname, Object.keys(q).sort().map((k) => `${enc(k)}=${enc(q[k])}`).join('&'), names.map((n) => `${n}:${n === 'content-length' ? len : req.headers[n]}\n`).join(''), names.join(';'), 'UNSIGNED-PAYLOAD'].join('\n');
  const scope = q['X-Amz-Credential'].split('/').slice(1); let k = `AWS4${SECRET}`; for (const p of scope) k = h(k, p);
  return h(k, ['AWS4-HMAC-SHA256', d, scope.join('/'), crypto.createHash('sha256').update(canon).digest('hex')].join('\n')).toString('hex') === sig ? null : 'bad signature';
}
export function serve(port) {
  return new Promise((res) => http.createServer((req, r) => {
    const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', async () => {
      const body = Buffer.concat(chunks); const u = new URL(req.url, `http://${req.headers.host}`);
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,PUT', 'access-control-allow-headers': '*' };
      const end = (c, b = '', x = {}) => { r.writeHead(c, { ...cors, ...x }); r.end(b); };
      if (req.method === 'OPTIONS') return end(204);
      if (u.pathname === '/_ctl') { failNext = Number(u.searchParams.get('fail') ?? 0); slow = Number(u.searchParams.get('slow') ?? 0); return end(200, JSON.stringify([...objects].map(([k, v]) => ({ key: k, size: v.body.length, type: v.type })))); }
      const why = verify(req, u, body.length); if (why) return end(403, why);
      if (slow) await new Promise((x) => { setTimeout(x, slow); });
      if (req.method === 'PUT') { if (failNext > 0) { failNext -= 1; return end(500); } objects.set(u.pathname, { body, type: req.headers['content-type'] }); return end(200); }
      if (req.method === 'DELETE') { objects.delete(u.pathname); return end(204); }
      const o = objects.get(u.pathname); if (!o) return end(404);
      const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
      if (!m) return end(200, o.body, { 'content-type': o.type, 'accept-ranges': 'bytes', 'content-length': o.body.length });
      const a = +m[1]; const b = Math.min(m[2] ? +m[2] : Infinity, o.body.length - 1);
      return end(206, o.body.subarray(a, b + 1), { 'content-type': o.type, 'content-range': `bytes ${a}-${b}/${o.body.length}`, 'accept-ranges': 'bytes', 'content-length': b - a + 1 });
    });
  }).listen(port, '127.0.0.1', res));
}
