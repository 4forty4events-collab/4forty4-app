// Browser helpers. One isolated context per person. Any request that does not go to this
// machine is aborted and recorded, so the run itself proves the app stayed local.
import path from 'node:path';
import { createRequire } from 'node:module';
import { evidence, signIn } from './lib.mjs';
const require = createRequire(path.join(process.env.PW_DIR ?? '.', 'x.js'));
const { chromium } = require('playwright-core');

// MEDIA=1: Chrome's built-in fake microphone (a beep every second) and camera (a moving test picture).
// Everything after the device is the real browser: MediaRecorder, WebRTC, codecs, playback.
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: process.env.MEDIA ? ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] : [] });
const FN = { 'voice-note': 9101, 'call-token': 9102, 'harvest-events': 9103, 'chat-photo': 9104 };
export const outside = new Set(); export const consoleErrors = [];
const LOCAL = /^(https?|wss?):\/\/(127\.0\.0\.1|localhost)(:\d+)?\//;
// signedOut: starts as a visitor. `google` in what it returns stands in for Google only: the app leaves for
// the sign-in address and comes back to /auth-callback exactly as it does live.
export async function person(name, port, desktop = false, { media = !!process.env.MEDIA, locale = 'en-GB', viewport, signedOut = false, touch = false, dpr } = {}) {
  const client = await signIn(name);
  const ctx = await browser.newContext({ permissions: media ? ['microphone', 'camera'] : [], viewport: viewport ?? (desktop ? { width: 1440, height: 900 } : { width: 390, height: 844 }), locale, serviceWorkers: 'block', ...(dpr ? { deviceScaleFactor: dpr } : {}), ...(touch ? { hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36' } : {}) });
  await ctx.route(() => true, (r) => {
    const u = r.request().url();
    const fn = /\/functions\/v1\/([a-z-]+)/.exec(u)?.[1];
    if (LOCAL.test(u) && FN[fn]) return r.continue({ url: `http://127.0.0.1:${FN[fn]}/` });
    if (LOCAL.test(u) || /^(data|blob):/.test(u)) return r.continue();
    outside.add(new URL(u).host); return r.abort();
  });
  if (signedOut) {
    await ctx.route(/\/auth\/v1\/authorize/, (r) => r.fulfill({ status: 302, headers: { location: `${new URL(r.request().url()).searchParams.get('redirect_to')}?code=from-google` } }));
    await ctx.route(/\/auth\/v1\/token\?grant_type=pkce/, (r) => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(client.session) }));
  } else await ctx.addInitScript((s) => localStorage.setItem('sb-127-auth-token', s), JSON.stringify(client.session));
  const page = await ctx.newPage(); const frames = [];
  page.on('websocket', (ws) => { if (!LOCAL.test(ws.url())) outside.add(new URL(ws.url()).host); ws.on('framereceived', (f) => frames.push(String(f.payload))); });
  page.on('pageerror', (e) => consoleErrors.push(`${name}: ${e.message}`));
  page.setDefaultTimeout(15000);
  const base = `http://localhost:${port}`;
  const p = {
    name, client, ctx, page, frames, base,
    go: (u) => page.goto(base + u, { waitUntil: 'load' }),
    btn: (n, exact = true) => page.getByRole('button', { name: n, exact }),
    text: (s) => page.getByText(s, { exact: true }).filter({ visible: true }),
    sees: (s, ms = 8000) => p.text(s).first().waitFor({ timeout: ms }).then(() => true, () => false),
    gone: async (s, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await p.text(s).count() === 0) return true; await page.waitForTimeout(100); } return false; },
    shot: (f) => page.screenshot({ path: path.join(evidence, `${f}.png`) }),
    async say(body) { const box = page.getByRole('textbox', { name: 'Message…' }); await box.fill(body); await p.btn('Send message').click(); },
    async openGroup(g) { await p.go('/messages'); await page.getByRole('button', { name: new RegExp(`^${g}`) }).first().click(); await page.getByRole('textbox', { name: 'Message…' }).waitFor(); },
    info: () => p.btn('Group info').first().click(),
    row: (who) => page.locator(`xpath=//*[normalize-space(text())='${who}']/ancestor::*[.//*[@role='button']][1]`).filter({ visible: true }).last(),
  };
  return p;
}
export const close = () => browser.close();
