// The web app live in production (57d3cd9, built into .dist by hand) on the migrated database:
// what people see in the minutes between applying the migrations and releasing the new app.
import { person, close, consoleErrors } from './ui.mjs';
import { ok, finish, until, sleep, id, psql } from './lib.mjs';
const failed = []; const [ava, dan] = await Promise.all([person('ava', 8081, true), person('dan', 8082)]);
for (const p of [ava, dan]) p.page.on('response', (r) => { if (/54321\/rest/.test(r.url()) && r.status() >= 400) failed.push(`${r.status()} ${new URL(r.url()).pathname}`); });
for (const u of ['/', '/search', '/events', '/outings', '/saved', '/you', '/messages', '/notifications', '/feed']) { await dan.go(u); let n = 0; await until(async () => { n = (await dan.page.locator('body').innerText()).trim().length; return n > 60; }, 8000); ok('pages', `${u} shows content`, n > 60, n); }
await dan.go('/messages'); await dan.page.getByRole('button', { name: /Ava/ }).first().click(); await dan.page.getByRole('textbox').last().waitFor(); const words = `ancien ${Date.now()}`;
await ava.go('/messages'); await ava.page.getByRole('button', { name: /Dan/ }).first().click(); await ava.page.getByRole('textbox').last().fill(words); await ava.page.getByRole('button', { name: /Send/ }).last().click();
ok('messages', 'a direct message still arrives live', await dan.sees(words, 10000)); psql(`delete from direct_messages where body = '${words}'`);
ok('requests', 'the database refuses nothing it asks for', failed.length === 0, [...new Set(failed)]); ok('page', 'no script errors', consoleErrors.length === 0, consoleErrors.slice(0, 5));
await close(); finish('old client');
