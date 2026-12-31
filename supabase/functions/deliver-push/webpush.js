// Web Push with nothing but the platform's own cryptography: RFC 8291 (the message is sealed for one browser; Google, Mozilla
// and Apple carry it without being able to read it) and RFC 8292 (VAPID: a signature instead of an account). Pure ASCII.
const enc = new TextEncoder(); const S = () => globalThis.crypto.subtle;
export const toB64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const join = (...p) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };
const P256 = { name: 'ECDH', namedCurve: 'P-256' };
export const jwk = (pub, d) => { const b = fromB64(pub); return { kty: 'EC', crv: 'P-256', x: toB64(b.slice(1, 33)), y: toB64(b.slice(33, 65)), ...(d ? { d } : {}), ext: true }; };
const hkdf = async (salt, ikm, info, n) => new Uint8Array(await S().deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await S().importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));

// Only the browsers' own delivery services: an address is given by whoever registers, and the server must not be sent elsewhere.
const CARRIERS = [/^fcm\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];
export function carrierOk(endpoint) { try { const u = new URL(endpoint); return u.protocol === 'https:' && !u.port && !u.username && !u.password && CARRIERS.some((r) => r.test(u.hostname)); } catch { return false; } }

// `fixed` is for the published test example only.
export async function seal(text, p256dh, auth, fixed) {
  const theirs = fromB64(p256dh); const mine = fixed ? { publicKey: await S().importKey('jwk', jwk(fixed.pub), P256, true, []), privateKey: await S().importKey('jwk', jwk(fixed.pub, fixed.d), P256, true, ['deriveBits']) } : await S().generateKey(P256, true, ['deriveBits']);
  const ours = new Uint8Array(await S().exportKey('raw', mine.publicKey)); const salt = fixed ? fromB64(fixed.salt) : globalThis.crypto.getRandomValues(new Uint8Array(16));
  const shared = new Uint8Array(await S().deriveBits({ name: 'ECDH', public: await S().importKey('raw', theirs, P256, false, []) }, mine.privateKey, 256));
  const ikm = await hkdf(fromB64(auth), shared, join(enc.encode('WebPush: info\0'), theirs, ours), 32);
  const key = await S().importKey('raw', await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']); const iv = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(await S().encrypt({ name: 'AES-GCM', iv }, key, join(enc.encode(text), Uint8Array.of(2))));
  return join(salt, Uint8Array.of(0, 0, 16, 0, 65), ours, body);
}
export async function signFor(endpoint, { pub, d, contact }, now = Date.now()) {
  const part = (o) => toB64(enc.encode(JSON.stringify(o))); const head = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: contact })}`;
  const key = await S().importKey('jwk', jwk(pub, d), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  return `vapid t=${head}.${toB64(await S().sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head)))}, k=${pub}`;
}
// 'sent' | 'gone' (the browser gave this address up: forget it) | 'later' (try again next minute) | 'refused' (trying again would not help)
export async function sendWeb(sub, message, keys, send = fetch) {
  if (!carrierOk(sub.endpoint)) return 'gone';
  let r; try {
    r = await send(sub.endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000), body: await seal(JSON.stringify(message), sub.p256dh, sub.auth),
      headers: { authorization: await signFor(sub.endpoint, keys), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'normal' } });
  } catch { return 'later'; }
  try { await r.body?.cancel(); } catch { /* nothing to read */ }
  return r.status >= 200 && r.status < 300 ? 'sent' : r.status === 404 || r.status === 410 ? 'gone' : r.status === 429 || r.status >= 500 ? 'later' : 'refused';
}
