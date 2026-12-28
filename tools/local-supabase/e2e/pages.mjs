// Every page a brand-new account can reach, on a phone and a desktop and in three languages: it must open, fit,
// say something and stay in its language (the list printed at the end should hold only names).
import crypto from 'node:crypto';
import { person, close, consoleErrors, outside } from './ui.mjs';
import { id, ok, finish, psql, until, sleep, accounts, newClient } from './lib.mjs';
const email = `walk${Date.now()}@purday.test`, password = crypto.randomBytes(18).toString('base64url');
psql(`delete from auth.users where email like 'walk%@purday.test'`);
const made = await newClient().auth.signUp({ email, password, options: { data: { full_name: 'Nour Test' } } }); if (made.error) throw made.error;
accounts.nour = { id: made.data.user.id, email, password }; psql(`update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id='${id('nour')}'`);
const see = (p, re, ms = 10000) => p.page.getByText(re).filter({ visible: true }).first().waitFor({ timeout: ms }).then(() => true, () => false);
const tap = (p, re) => p.page.getByRole('button', { name: re }).filter({ visible: true }).first().click();
const path = (p) => new URL(p.page.url()).pathname;
const venue = psql(`select id from venues limit 1`);
const PAGES = ['/', '/feed', '/outings', '/saved', '/you', '/search', '/nearby', '/radar', '/events', '/excursions', '/organisers', '/now', '/plan', '/blueprints', '/offline', '/share', '/story/new', '/notifications', '/messages', '/messages/requests', '/tag-requests', '/activity', '/calendar', '/enquiries', '/calls', '/settings', '/settings/hidden', '/safety', '/store', '/about', '/help', `/u/${id('ava')}`, `/u/${id('nour')}/followers`, ...(venue ? [`/p/venue/${venue}`] : [])];
const texts = (p) => p.page.evaluate(() => { const o = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const e = w.currentNode.parentElement; const s = w.currentNode.textContent.trim(); if (s && e && !/SCRIPT|STYLE|NOSCRIPT/.test(e.tagName) && e.getClientRects().length && !e.closest('[aria-hidden=true]')) o.push(s); } document.querySelectorAll('[aria-label],[placeholder]').forEach((e) => { if (e.getClientRects().length && !e.closest('[aria-hidden=true]')) for (const a of ['aria-label', 'placeholder']) if (e.getAttribute(a)) o.push(e.getAttribute(a)); }); return o; });
const seen = {};
const walk = async (label, port, desktop, locale, lang) => {
  const p = await person('nour', port, desktop, { locale }); await p.ctx.addInitScript((l) => localStorage.setItem('app.language', l), lang); seen[label] = {};
  for (const u of PAGES) {
    await p.go(u); let t = []; await until(async () => { t = await texts(p); return t.join('').length > 60 && await p.page.locator('[role=progressbar]:visible').count() === 0; }, 7000, 250); await sleep(350); t = await texts(p); seen[label][u] = t;
    const wide = await p.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); const keys = t.filter((s) => /^[a-z]{2,8}\.[a-zA-Z0-9_]+$/.test(s) || /undefined|\[object|NaN|â€|Ã./.test(s));
    await p.shot(`n-${label}-${u.split('/').slice(1, 3).join('_').slice(0, 24) || 'home'}`);
    if (t.join('').length < 25 || wide > 1 || keys.length) ok(label, `${u} opens properly`, false, { chars: t.join('').length, text: t.join(' | ').slice(0, 60), wide, keys });
  }
  return p;
};
// On a busy computer: bash e2e/run.sh pages:phone,desk  (one after the other; fr and ar need phone to compare with)
const WALKS = { phone: [8081, false, 'en-GB', 'en'], desk: [8082, true, 'en-GB', 'en'], fr: [8081, false, 'fr-FR', 'fr'], ar: [8082, false, 'ar-DZ', 'ar'] };
const only = process.argv[2]?.split(','); const labels = only ?? Object.keys(WALKS); const walks = [];
if (only) for (const l of labels) walks.push(await walk(l, ...WALKS[l])); else walks.push(...await Promise.all(labels.map((l) => walk(l, ...WALKS[l]))));
ok('pages', `${PAGES.length} pages opened ${labels.length} ways`, Object.values(seen).every((s) => Object.keys(s).length === PAGES.length));
for (const l of ['fr', 'ar'].filter((x) => seen[x] && seen.phone)) { const left = {}; for (const u of PAGES) for (const s of new Set(seen[l][u])) if (/[a-z]{3,} [a-z]{2,}/i.test(s) && seen.phone[u].includes(s)) (left[s] ??= []).push(u); console.log(`SAME AS ENGLISH (${l}):\n${Object.entries(left).map(([s, u]) => `   ${u.slice(0, 3).join(' ')}  ${s.slice(0, 110)}`).join('\n')}`); }

ok('app', 'no page errors', consoleErrors.length === 0, consoleErrors.slice(0, 5));
psql(`delete from auth.users where id='${id('nour')}'`); await close(); finish('EVERY PAGE, NEW ACCOUNT');
