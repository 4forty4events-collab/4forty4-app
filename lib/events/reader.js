// Reads public web pages for the event finder: robots.txt obeyed, one request at a time per
// site with a pause, private addresses refused, and one retry when a failure looks temporary.
// fetch, DNS and the clock are passed in, so every rule here is tested without a network.
export const UA = 'PurdayEventCheck/1.0';
const fail = (reason) => Object.assign(new Error(reason), { reason });
const PRIVATE = /^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|22[4-9]|2[3-5]\d)\.|^(::1?$|::ffff:|f[cd]|fe[89ab])/i;
// Worth one more try: no answer, "busy", or the site's own error. A 403 or 404 is an answer.
export const temporary = (reason) => /^(unreachable|http_(408|429|5\d\d))$/.test(reason ?? '');

export function createReader({ fetch, resolve = null, localHost = null, gap = 700, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), deadline = Infinity }) {
  const robots = new Map(); const turn = new Map();
  async function assertPublic(u) {
    if (localHost && u.host === localHost) return; // local tests only
    if (!/^https?:$/.test(u.protocol) || u.username || (u.port && !['80', '443'].includes(u.port))) throw fail('address_refused');
    const h = u.hostname.replace(/^\[|\]$/g, '');
    if ((!h.includes('.') && !h.includes(':')) || /(^|\.)(localhost|local|internal)$/i.test(h) || PRIVATE.test(h) || /^[\d.x]+$/i.test(h)) throw fail('address_refused');
    if (/(^|\.)(instagram|facebook|tiktok)\.com$/i.test(h)) throw fail('social_by_hand');
    let ips = null; try { ips = await resolve?.(h); } catch { /* no resolver: the literal checks above still hold */ }
    if (ips?.some((ip) => PRIVATE.test(ip))) throw fail('address_refused');
  }
  async function once(url, max) {
    let u = new URL(url); const until = AbortSignal.timeout(20_000);
    for (let hop = 0; hop < 5; hop += 1) {
      await assertPublic(u);
      let r; try { r = await fetch(u, { redirect: 'manual', signal: until, headers: { 'user-agent': UA, accept: 'text/html,application/json,text/calendar,text/plain' } }); } catch { throw fail('unreachable'); }
      if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { await r.body?.cancel(); u = new URL(r.headers.get('location'), u); continue; }
      if (!r.ok) { await r.body?.cancel(); throw Object.assign(fail(`http_${r.status}`), { wait: Number(r.headers.get('retry-after')) * 1000 || 0 }); }
      const chunks = []; let n = 0; const rd = r.body.getReader();
      try { for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > max) { await rd.cancel(); break; } chunks.push(value); } } catch { throw fail('unreachable'); }
      const all = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0)); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
      return { html: new TextDecoder().decode(all), url: u.href };
    }
    throw fail('too_many_redirects');
  }
  async function read(url, max = 3_000_000) {
    try { return await once(url, max); } catch (e) {
      const wait = Math.max(1500, e.wait ?? 0); if (!temporary(e.reason) || wait > 8000 || now() + wait > deadline) throw e;
      await sleep(wait); return once(url, max);
    }
  }
  function rulesFor(text) { // the group naming us, else the one for everybody
    const groups = []; let g = null; let naming = false;
    for (const line of text.split(/\r?\n/)) { const m = /^\s*(user-agent|allow|disallow|crawl-delay)\s*:\s*([^#]*)/i.exec(line); if (!m) continue; const k = m[1].toLowerCase(); const v = m[2].trim();
      if (k === 'user-agent') { if (!naming) { g = { names: [], rules: [] }; groups.push(g); } g.names.push(v.toLowerCase()); naming = true; } else { naming = false; if (k === 'crawl-delay') { if (g) g.delay = Number(v) * 1000 || 0; } else if (g && v) g.rules.push({ ok: k === 'allow', len: v.length, re: new RegExp(`^${v.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$')}`) }); } }
    const ours = groups.filter((x) => x.names.some((n) => n !== '*' && 'purdayeventcheck'.includes(n.split('/')[0]) && n.length > 3));
    const mine = ours.length ? ours : groups.filter((x) => x.names.includes('*'));
    return { rules: mine.flatMap((x) => x.rules), delay: Math.min(10_000, Math.max(0, ...mine.map((x) => x.delay ?? 0))) };
  }
  // No robots file: nothing is refused. A site too broken to serve it: not read until it can.
  async function rules(url) {
    const u = new URL(url);
    if (!robots.has(u.origin)) robots.set(u.origin, once(`${u.origin}/robots.txt`, 200_000).then((r) => (/<html/i.test(r.html) ? { rules: [], delay: 0 } : rulesFor(r.html)), (e) => { if (temporary(e.reason)) { robots.delete(u.origin); throw e; } return { rules: [], delay: 0 }; }));
    const set = await robots.get(u.origin); const p = u.pathname + u.search; const hit = set.rules.filter((r) => r.re.test(p)).sort((a, b) => b.len - a.len || Number(b.ok) - Number(a.ok))[0]; // the most specific rule wins
    return { ok: !hit || hit.ok, delay: set.delay };
  }
  return async function getPage(url) {
    const u = new URL(url); await assertPublic(u);
    const r = await rules(url); if (!r.ok) throw fail('robots');
    const mine = (turn.get(u.host) ?? Promise.resolve(0)).then(async (last) => { const wait = last + Math.max(gap, r.delay) - now(); if (wait > 0) await sleep(wait); if (now() > deadline) throw fail('out_of_time'); });
    // the next request to this site starts `gap` after this one did, even if this one failed
    turn.set(u.host, mine.then(() => now(), () => now()));
    await mine; return read(url);
  };
}
