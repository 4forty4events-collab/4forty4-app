// When exactly is an event over? The app (lib/events/status) and the database (events.visible_until)
// must answer the same, at the minute before and the minute after, for every shape an event can have.
// Then three real rows on the real screens. Under a minute.
import { createRequire } from 'node:module'; import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { id, ok, finish, psql, root, newClient } from './lib.mjs';
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'purday-expiry-')); spawnSync(process.execPath, [path.join(root, '../../scripts/_build-cjs.mjs'), out], { cwd: path.join(root, '../..') }); const S = createRequire(path.join(out, 'x.js'))(path.join(out, 'lib/events/status.js'));
// name, market, start, end, days, hour known, when it must be over (UTC)
const CASES = [
  ['one evening, end known', 'DZ', '2027-01-05T19:00:00Z', '2027-01-05T22:30:00Z', 1, true, '2027-01-05T22:30:00Z'],
  ['a night that runs past midnight', 'DZ', '2027-01-05T21:00:00Z', '2027-01-06T02:00:00Z', 1, true, '2027-01-06T02:00:00Z'],
  ['one evening, nobody said when it ends', 'DZ', '2027-01-05T19:00:00Z', null, 1, true, '2027-01-06T07:00:00Z'],
  ['today, only the date is known', 'DZ', '2027-01-04T23:00:00Z', null, 1, false, '2027-01-05T23:00:00Z'],
  ['three days, end known', 'DZ', '2027-01-05T09:00:00Z', '2027-01-07T18:00:00Z', 1, true, '2027-01-07T18:00:00Z'],
  ['three days, only a length', 'DZ', '2027-01-04T23:00:00Z', null, 3, false, '2027-01-07T23:00:00Z'],
  ['three days with a first hour, only a length', 'DZ', '2027-01-05T08:00:00Z', null, 3, true, '2027-01-07T23:00:00Z'],
  ['a last day that ends at Algiers midnight', 'DZ', '2027-01-05T08:00:00Z', '2027-01-06T23:00:00Z', 1, true, '2027-01-06T23:00:00Z'],
  ['just before midnight in Algiers is still that day', 'DZ', '2027-01-05T22:59:00Z', null, 1, false, '2027-01-05T23:00:00Z'],
  ['just after midnight in Algiers is the next day', 'DZ', '2027-01-05T23:01:00Z', null, 1, false, '2027-01-06T23:00:00Z'],
  ['the same date in Harare ends an hour earlier', 'ZW', '2027-01-04T22:00:00Z', null, 1, false, '2027-01-05T22:00:00Z'],
  ['over New Year', 'DZ', '2026-12-31T20:00:00Z', '2027-01-01T03:00:00Z', 1, true, '2027-01-01T03:00:00Z'],
  ['the last of February', 'DZ', '2027-02-26T23:00:00Z', null, 2, false, '2027-02-28T23:00:00Z'],
];
for (const [name, market, start, end, days, known, over] of CASES) {
  const db = Number(psql(`select extract(epoch from public.event_visible_until('${start}', ${end ? `'${end}'` : 'null'}, ${days}, ${known}, '${market}'))::bigint * 1000`)); const ev = { startTime: start, endTime: end, durationDays: days, startTimeKnown: known, market }; const app = S.eventEnd(ev); const want = Date.parse(over);
  ok('rule', name, db === want && app === want, db === want && app === want ? undefined : { want: over, db: new Date(db).toISOString(), app: new Date(app).toISOString() });
  ok('minute', `${name}: there a minute before, gone at the minute`, S.eventStatus(ev, want - 60e3)?.id !== 'ended' && S.eventStatus(ev, want)?.id === 'ended', S.eventStatus(ev, want - 60e3)?.id);
}
ok('rule', 'an event with no date is never listed', psql("select public.event_visible_until(null, null, 1, true, 'DZ') is null") === 't' && S.eventEnd({}) === null);
// On rows, through the list a visitor reads.
psql("delete from events where title like 'Expiry %'"); const row = (t, a, b, d, k) => psql(`insert into events (title, category, market, start_time, end_time, duration_days, start_time_known, status, created_by) values ('Expiry ${t}', 'culture', 'DZ', ${a}, ${b}, ${d}, ${k}, 'scheduled', '${id('ava')}')`); const today = "(date_trunc('day', now() at time zone 'Africa/Algiers') at time zone 'Africa/Algiers')";
row('last day today', `${today} - interval '2 days'`, 'null', 3, false); row('ended yesterday', `${today} - interval '3 days'`, 'null', 3, false); row('ended a minute ago', "now() - interval '3 hours'", "now() - interval '1 minute'", 1, true); row('ends in a minute', "now() - interval '3 hours'", "now() + interval '90 seconds'", 1, true); row('no end, started 11 h ago', "now() - interval '11 hours'", 'null', 1, true); row('no end, started 13 h ago', "now() - interval '13 hours'", 'null', 1, true);
const { data, error } = await newClient().rpc('discover', { p_market: 'DZ', p_text: 'expiry', p_kinds: ['event'], p_limit: 50 }); const got = (data ?? []).map((x) => x.item?.title ?? x.title ?? x.name).filter((t) => /^Expiry/.test(t)).map((t) => t.slice(7)).sort();
ok('list', 'a visitor sees exactly the ones still running', !error && JSON.stringify(got) === JSON.stringify(['ends in a minute', 'last day today', 'no end, started 11 h ago']), error ?? got); psql("delete from events where title like 'Expiry %'"); finish('expiry');
