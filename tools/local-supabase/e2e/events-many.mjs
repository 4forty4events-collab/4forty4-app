// A full programme: every event must be reachable by scrolling, on a phone and on a desktop. Run alone.
import { person, close, consoleErrors } from './ui.mjs';
import { ok, finish, psql, until } from './lib.mjs';
const N = 40; psql(`delete from events where title like 'Many %'`);
psql(`insert into events (title, market, category, city, start_time, end_time, start_time_known, duration_days, status) select 'Many ' || lpad(n::text, 2, '0'), 'DZ', 'culture', case when n % 2 = 0 then 'Oran' else 'Algiers' end, d, d + interval '3 days', false, 3, 'scheduled' from (select n, date_trunc('day', now()) + (n / 3 - 1) * interval '1 day' d from generate_series(1, ${N}) n) x`);
for (const [who, port, desk] of [['dan', 8081, false], ['ben', 8082, true]]) {
  const p = await person(who, port, desk); const where = desk ? 'desktop' : 'phone'; await p.go('/events'); await p.sees('Many 01');
  const more = p.page.getByRole('button', { name: /^Show \d+ more/ }).filter({ visible: true }); if (await more.count()) await more.first().click();
  const seen = new Set(); const read = async () => { for (const s of (await p.page.locator('body').innerText()).match(/Many \d\d/g) ?? []) seen.add(s); return seen.size >= N; };
  await until(async () => { await p.page.mouse.move(195, 500); await p.page.mouse.wheel(0, 900); return read(); }, 12000, 250);
  ok(where, `all ${N} events can be reached`, seen.size === N, seen.size); await p.shot(`em-${where}`);
}
const hol = psql(`insert into events (title, market, category, city, start_time, start_time_known, duration_days, status) values ('Many vacances d''hiver', 'DZ', 'culture', 'Oran', now() + interval '1 day', false, 1, 'scheduled') returning id`).trim().split('\n')[0];
const q = await person('dan', 8081, false); await q.go(`/p/event/${hol}`); ok('category', 'a holiday programme is Culture, not a job advert', await q.sees("Many vacances d'hiver") && await q.page.getByText('Culture', { exact: true }).filter({ visible: true }).count() > 0);
psql(`delete from events where title like 'Many %'`);
ok('errors', 'no uncaught page errors', consoleErrors.length === 0, consoleErrors.slice(0, 5)); await close(); finish('events, a full programme');
