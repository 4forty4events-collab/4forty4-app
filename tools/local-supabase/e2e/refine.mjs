// View all, the Places pages, and a wish typed in plain words, as a person uses them.
import { person, close, consoleErrors } from './ui.mjs';
import { ok, finish, sleep } from './lib.mjs';
const [dan, ava] = await Promise.all([person('dan', 8082), person('ava', 8081, true)]);
const url = (p) => new URL(p.page.url()); const body = (p) => p.page.locator('body').innerText();
for (const [who, p] of [['phone', dan], ['desktop', ava]]) {
  await p.go('/'); await sleep(3000); const all = p.page.getByText('View all', { exact: true }).filter({ visible: true }); await all.first().waitFor({ timeout: 15000 }).catch(() => {}); const n = await all.count(); ok('discover', `${who}: View all on the shelves`, n >= 1, n);
  await all.last().scrollIntoViewIfNeeded(); await all.last().click(); await sleep(2000); ok('places', `${who}: it opens a list with its own address`, /\/places\//.test(url(p).pathname), url(p).pathname);
  const here = url(p).pathname; const words = await body(p); await p.page.reload(); await sleep(2500); ok('places', `${who}: a refresh keeps the same list`, url(p).pathname === here && (await body(p)).slice(0, 60) === words.slice(0, 60));
  await p.go('/places/gems'); await sleep(2500); ok('gems', `${who}: no hotel among hidden gems`, !/\bHotel\b|\bHôtel\b/i.test((await body(p)).replace(/Hidden gems/g, '')));
  const sort = p.page.getByText('Top rated', { exact: true }).filter({ visible: true }).first(); await sort.click(); await sleep(1200); ok('places', `${who}: the order chosen is in the address`, /sort=/.test(url(p).search), url(p).search);
  await p.go('/places/nonsense'); await sleep(2000); ok('places', `${who}: an unknown list does not leave a blank page`, (await body(p)).length > 60);
  await p.go('/search?q=dinner%20then%20a%20view'); ok('wish', `${who}: a sentence becomes filters in words`, await p.sees('Dinner', 15000) && await p.sees('A view', 5000)); await p.shot(`refine-wish-${who}`);
  const x = p.page.getByRole('button', { name: /A view/ }).first(); await x.click(); await sleep(1200); ok('wish', `${who}: a filter can be taken off`, await p.text('A view').count() === 0, url(p).search);
  await p.go('/search?q=Opera'); await sleep(2500); ok('wish', `${who}: a name is still searched as a name`, !/Search these exact words/.test(await body(p)));
}
ok('errors', 'no uncaught page errors', consoleErrors.length === 0, consoleErrors.slice(0, 4)); await close(); finish('refine suite');
