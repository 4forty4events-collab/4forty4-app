// Alerts while Purday is closed, from a message being written to Chrome showing it: local database, the real delivery function
// (run by deno here), and Google's real push carrier with throwaway keys. Invented people. Chrome opens off-screen.
//   needs: app.sh build && app.sh serve; deno
import { spawn, execFileSync } from 'node:child_process'; import crypto from 'node:crypto'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createRequire } from 'node:module';
import { API, psql, signIn, id, ok, finish, until, sleep, root } from './lib.mjs';
const { chromium } = createRequire(path.join(process.env.PW_DIR, 'x.js'))('playwright-core'); const site = 'http://localhost:8081';
const secret = JSON.parse(execFileSync('docker', ['inspect', '--format', '{{json .Config.Env}}', 'supabase_rest_purday-local'])).find((x) => x.startsWith('PGRST_JWT_SECRET=')).slice(17);
const role = (() => { const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'); let k = secret; try { const j = JSON.parse(secret); k = Buffer.from((j.keys ?? [j]).find((x) => x.k).k, 'base64url'); } catch { /* a plain secret */ } const h = `${b({ alg: 'HS256', typ: 'JWT' })}.${b({ role: 'service_role', exp: Math.floor(Date.now() / 1000) + 3600 })}`; return `${h}.${crypto.createHmac('sha256', k).update(h).digest('base64url')}`; })();
const keys = JSON.parse(fs.readFileSync(path.join(root, '.push-keys.json'), 'utf8')); const call = crypto.randomUUID();
const fn = spawn('deno', ['run', '-A', '--no-lock', '--no-config', '--node-modules-dir=none', path.join(root, '../../supabase/functions/deliver-push/index.ts')], { env: { ...process.env, SUPABASE_URL: API, SUPABASE_SERVICE_ROLE_KEY: role, SCHEDULER_SECRET: call, WEB_PUSH_PUBLIC: keys.pub, WEB_PUSH_PRIVATE: keys.d } }); let log = ''; fn.stderr.on('data', (d) => { log += d; }); fn.stdout.on('data', (d) => { log += d; });
const deliver = async (h = { 'x-scheduler-secret': call }) => { const r = await fetch('http://localhost:8000', { method: 'POST', headers: h }); return r.status === 200 ? r.json() : { status: r.status }; };
const end = async (label) => { fn.kill(); await ctx?.close().catch(() => {}); fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); finish(label); };
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'purday-push-')); let ctx;
if (!(await until(async () => { try { return (await fetch('http://localhost:8000', { method: 'OPTIONS' })).ok; } catch { return false; } }, 60000, 500))) { ok(0, 'the delivery function starts', false, log.slice(-600)); await end('web push'); }
psql("delete from web_push_subscriptions; update notifications set pushed_at = now() where pushed_at is null; delete from push_tokens;");
process.on('uncaughtException', async (e) => { ok(9, 'the test ran to its end', false, e.message.slice(0, 300)); await end('web push'); });
const ava = await signIn('ava'); const dan = await signIn('dan');
ctx = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: false, viewport: { width: 412, height: 860 }, args: ['--window-position=-3000,0'], ignoreDefaultArgs: ['--disable-background-networking', '--disable-component-update', '--disable-default-apps'] });
await ctx.grantPermissions(['notifications'], { origin: site });
await ctx.addInitScript((s) => { if (location.port === '8081' && !sessionStorage.getItem('out')) localStorage.setItem('sb-127-auth-token', s); }, JSON.stringify(dan.session));
let p = ctx.pages()[0]; const rows = () => Number(psql(`select count(*) from web_push_subscriptions where user_id = '${id('dan')}'`));
await p.goto(`${site}/settings`); const sw = () => p.getByRole('switch', { name: 'Alerts when Purday is closed' }); await sw().waitFor({ timeout: 30000 });
ok(1, 'off until asked for', !(await sw().isChecked()) && rows() === 0); await sw().click();
ok(1, 'the switch turns on, and the server knows this browser', await until(async () => rows() === 1 && (await sw().isChecked()), 30000), (await p.innerText('body')).match(/Alerts when[^\n]*\n[^\n]*/)?.[0]);
const carrier = psql(`select split_part(endpoint, '/', 3) from web_push_subscriptions limit 1`); ok(1, 'through the browser\'s own carrier', carrier === 'fcm.googleapis.com', carrier);
// Purday closed
// Windows does not list what Chrome has shown, so the worker notes each alert it asked for and whether Chrome accepted it.
const worker = async () => { const w = ctx.serviceWorkers()[0] ?? (await ctx.waitForEvent('serviceworker', { timeout: 15000 })); await w.evaluate(() => { if (self.__seen) return; self.__seen = []; const o = self.registration.showNotification.bind(self.registration); self.registration.showNotification = (title, x) => o(title, x).then(() => { self.__seen.push({ title, body: x.body, lang: x.lang, dir: x.dir, data: x.data }); }); }); return w; };
const shown = async () => (await worker()).evaluate(() => self.__seen); const wipe = async () => (await worker()).evaluate(() => { self.__seen = []; });
const arrived = (ms = 25000) => until(async () => { const x = await shown(); return x.length ? x : null; }, ms, 500);
const write = async (body) => { const { error } = await ava.from('direct_messages').insert({ sender_id: id('ava'), recipient_id: id('dan'), body }); if (error) throw error; };
await p.goto('about:blank'); await write('the secret plan is couscous');
ok(2, 'nobody without the password can set it off', (await deliver({})).status === 401);
await worker(); let t = Date.now(); let r = await deliver(); ok(2, 'one message, one alert sent', r.web?.sent === 1 && r.accepted === 0, r);
let s = await arrived(); ok(2, 'Chrome shows it with Purday closed', s?.length === 1, `${s?.[0]?.title} (${Date.now() - t} ms)`);
ok(2, 'it says who, never what', /sent you a message$/.test(s?.[0]?.title ?? '') && !/couscous|secret/.test(JSON.stringify(s)), s?.[0]);
r = await deliver(); ok(2, 'never sent twice', !r.web?.sent, r);
// pressing it, with no Purday open: the worker leaves it for the app that opens
const press = async (n) => (await worker()).evaluate(async (data) => { const e = new ExtendableEvent('notificationclick'); e.notification = { close() {}, data }; self.dispatchEvent(e); await new Promise((f) => setTimeout(f, 800)); }, n.data);
await press(s[0]); p = await ctx.newPage(); await p.goto(`${site}/`); ok(3, 'pressed while closed: opens on that conversation', await p.waitForURL(/messages\/with\//, { timeout: 25000 }).then(() => true, () => false), p.url());
// open in another tab, not looked at
await p.goto(`${site}/settings`); await sw().waitFor(); await wipe(); const other = await ctx.newPage(); await other.goto('about:blank'); await other.bringToFront(); // the test browser tells every tab it is being looked at; here one tab really is behind another
const real = await p.context().newCDPSession(p); await real.send('Emulation.setFocusEmulationEnabled', { enabled: false }); console.log('     as Chrome sees it:', await (await worker()).evaluate(async () => (await self.clients.matchAll({ type: 'window' })).map((c) => `${c.visibilityState}, focused ${c.focused}`)));
 await write('second secret'); await deliver();
ok(4, 'open but not looked at: still shown', (await arrived())?.length === 1);
await p.evaluate(() => { window.__same = 1; }); await press(s[0]); ok(4, 'pressed while open: goes there without reloading (a call would survive)', await p.waitForURL(/messages\/with\//, { timeout: 15000 }).then(() => p.evaluate(() => window.__same === 1), () => false), p.url()); await real.detach(); await other.close();
// being looked at: the screen itself says it
await p.goto(`${site}/settings`); await sw().waitFor(); await wipe(); await p.bringToFront(); await write('seen secret'); r = await deliver(); await sleep(5000); ok(4, 'being looked at: no alert on top', r.web?.sent === 1 && (await shown()).length === 0);
// language
await p.goto(`${site}/settings`); await p.evaluate(() => localStorage.setItem('app.language', 'ar')); await p.reload(); ok(5, 'the server learns the language at the next start', await until(() => psql(`select lang from web_push_subscriptions limit 1`) === 'ar', 20000, 400)); await wipe(); await p.goto('about:blank'); await write('third secret'); await deliver();
s = await arrived(); ok(5, 'in Arabic, right to left', s?.[0]?.lang === 'ar' && s[0].dir === 'rtl' && /رسالة/.test(s[0].title), s?.[0]?.title);
// already read; an address given up; off
await write('fourth secret'); psql(`update notifications set read_at = now() where user_id = '${id('dan')}' and pushed_at is null`); r = await deliver(); ok(6, 'already read inside Purday: not announced', r.web?.sent === 0, r.web);
psql(`insert into web_push_subscriptions (endpoint, user_id, p256dh, auth) select 'https://fcm.googleapis.com/fcm/send/long-gone-address', user_id, p256dh, auth from web_push_subscriptions limit 1`); await write('fifth secret'); r = await deliver();
ok(6, 'an address the browser gave up is forgotten, the other still gets it', r.web?.sent === 1 && r.web?.gone === 1 && rows() === 1, r.web);
await p.goto(`${site}/settings`); await p.evaluate(() => localStorage.setItem('app.language', 'en')); await p.reload(); await sw().waitFor(); await sw().click(); ok(7, 'off: the server forgets this browser', await until(async () => rows() === 0 && !(await sw().isChecked()), 15000)); await write('sixth secret'); r = await deliver(); ok(7, 'and sends nothing', !r.web?.sent && r.no_device >= 1, r);
await sw().click(); await until(() => rows() === 1, 20000); await p.evaluate(() => sessionStorage.setItem('out', '1')); const out = p.getByRole('button', { name: /^(sign|log) out$/i }).first(); await out.scrollIntoViewIfNeeded(); await out.click(); await sleep(500); const sure = p.getByRole('button', { name: /^(sign|log) out$/i }); if (rows() && await sure.count()) await sure.last().click().catch(() => {});
ok(8, 'signing out stops alerts on this device', await until(() => rows() === 0, 15000));
// the sender as it is before the keys are set: nothing goes to browsers, everything else as before
fn.kill(); await sleep(800); const bare = spawn('deno', ['run', '-A', '--no-lock', '--no-config', '--node-modules-dir=none', path.join(root, '../../supabase/functions/deliver-push/index.ts')], { env: { ...process.env, SUPABASE_URL: API, SUPABASE_SERVICE_ROLE_KEY: role, SCHEDULER_SECRET: call, WEB_PUSH_PUBLIC: '', WEB_PUSH_PRIVATE: '' } });
await until(async () => { try { return (await fetch('http://localhost:8000', { method: 'OPTIONS' })).ok; } catch { return false; } }, 30000, 400); await write('seventh secret'); r = await deliver(); ok(9, 'without the keys: as today', r.notifications === 1 && r.no_device === 1 && r.web?.sent === 0 && !r.errors?.length, r); bare.kill();
await end('web push');
