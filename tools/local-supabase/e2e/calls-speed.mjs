// How long from pressing call to hearing each other, on several networks. Works on any version
// of the app, so before and after can be compared.   run.sh calls-speed:<label>
import fs from 'node:fs'; import path from 'node:path';
import { person, close } from './ui.mjs'; import { id, ok, finish, psql, until, sleep } from './lib.mjs';
const NET = { broadband: [20, 3e6, 1e6], mobile: [300, 200e3, 90e3], far: [900, 1.2e6, 6e5], poor: [1500, 60e3, 40e3] }; // latency ms, bytes/s down, up
const slow = async (p, n) => { p.cdp ??= await p.ctx.newCDPSession(p.page); await p.cdp.send('Network.enable'); const [latency, down, up] = NET[n]; await p.cdp.send('Network.emulateNetworkConditions', { offline: false, latency, downloadThroughput: down, uploadThroughput: up }); };
const instrument = (p) => p.page.addInitScript(() => { const R = window.RTCPeerConnection; window.__pcs = []; window.RTCPeerConnection = class extends R { constructor(...a) { super(...a); window.__pcs.push(this); } }; window.__early = 0; setInterval(async () => { const t = document.querySelector('[role=dialog]')?.innerText ?? ''; if (!/\d:\d\d/.test(t)) return; let b = 0; for (const pc of window.__pcs) (await pc.getStats()).forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'audio') b += s.bytesReceived; }); if (!b) window.__early += 50; }, 50); });
const hears = (p) => p.page.evaluate(async () => { let e = 0; for (const pc of window.__pcs) { if (pc.connectionState === 'closed') continue; (await pc.getStats()).forEach((s) => { if (s.type === 'inbound-rtp' && s.kind === 'audio') e += s.totalAudioEnergy ?? 0; }); } return e > 0.0005; });
psql(`delete from calls; delete from notifications; update call_settings set enabled=true, allowed_kinds='{direct,group,outing}', video_allowed=true`); const out = {};
for (const [name, a, b] of [['both on broadband', 'broadband', 'broadband'], ['caller on mobile data', 'mobile', 'broadband'], ['caller far away', 'far', 'broadband'], ['caller on a very poor line', 'poor', 'broadband'], ['both on a poor line', 'poor', 'poor']]) {
  const [ava, dan] = await Promise.all([person('ava', 8081, false, { touch: true }), person('dan', 8082, false, { touch: true })]); await Promise.all([ava, dan].map(instrument));
  await Promise.all([ava.go(`/messages/with/${id('dan')}`), dan.go('/outings')]); await ava.btn('Audio call').waitFor({ timeout: 20000 }); await sleep(8000); await Promise.all([slow(ava, a), slow(dan, b)]); await sleep(1500);
  const t0 = Date.now(); await ava.btn('Audio call').click(); const card = dan.page.getByRole('alertdialog').getByRole('button', { name: 'Accept', exact: true }); await card.waitFor({ timeout: 30000 }); const rang = Date.now() - t0;
  await card.click(); const t1 = Date.now(); const both = await until(async () => { const [x, y] = await Promise.all([hears(ava), hears(dan)]); return x && y; }, 45000);
  const lie = await ava.page.evaluate(() => window.__early) + await dan.page.evaluate(() => window.__early);
  out[name] = { rang, afterAnswer: both ? Date.now() - t1 : null, timerWithoutSound: lie }; ok('speed', name, both, out[name]); if (process.argv[2] !== 'before') ok('truth', `${name}: no timer before sound arrives`, lie === 0, lie);
  psql('delete from calls'); await Promise.all([ava, dan].map((p) => p.ctx.close()));
}
fs.writeFileSync(path.join('.evidence', `speed-${process.argv[2] ?? 'now'}.json`), JSON.stringify(out, null, 1)); psql('update call_settings set enabled=false'); await close(); finish('calls speed');
