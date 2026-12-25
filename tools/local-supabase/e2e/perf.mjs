// How long the main screens take on this machine: first content, last spinner gone, bytes.
import { person, close } from './ui.mjs';
const p = await person('dan', 8082); let bytes = 0; p.page.on('response', async (r) => { try { bytes += (await r.body()).length; } catch { /* gone */ } });
for (const [n, u] of [['Discover', '/'], ['Events', '/events'], ['Organisers', '/organisers'], ['Outings', '/outings'], ['Search', '/search'], ['Messages', '/messages'], ['Feed', '/feed']]) {
  bytes = 0; const t = Date.now(); await p.go(u); await p.page.waitForFunction(() => document.body.innerText.length > 80); const first = Date.now() - t;
  const spin = await p.page.waitForFunction(() => !document.querySelector('[role=progressbar]'), null, { timeout: 15000 }).then(() => Date.now() - t, () => 'never'); await p.page.waitForTimeout(400); console.log(`${n}: words ${first} ms, settled ${spin} ms, ${Math.round(bytes / 1024)} kB uncompressed`);
}
await close();
