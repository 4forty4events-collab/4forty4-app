// Executable checks for the pure logic behind Live Outing Mode and the safety filters.
// These modules had never been run once — they were written, committed and shipped
// straight into a UI. Everything here is deterministic and dependency-free.
import assert from 'node:assert/strict';

let pass = 0, fail = 0;
const results = [];
function t(name, fn) {
  try { fn(); pass++; results.push(['PASS', name, '']); }
  catch (e) { fail++; results.push(['FAIL', name, e.message.split('\n')[0]]); }
}

import { createRequire } from 'node:module';
import path from 'node:path';

// The modules under test are loaded from a CJS build (see build-cjs.mjs): they use
// Metro-style extensionless imports that Node's ESM resolver rejects but require() handles.
const ROOT = process.argv[2];
const require = createRequire(path.join(ROOT, 'noop.js'));
const load = (rel) => require(path.join(ROOT, rel));

const { orderStops, currentStop, nextStop, outingProgress, plannedRouteMeters, distanceToStop } =
  load('lib/live/progress.js');
const { parseDayRange, hoursStatus, todayHoursText, marketNow, weekRows } = load('lib/live/venueHours.js');
const { companionMessage, outingSummaryLine } = load('lib/live/companion.js');
const { filterHidden, filterHiddenStories, filterHiddenConversations, filterHiddenActivity } =
  load('lib/safety/visibility.js');

// ---------------------------------------------------------------- progress
t('orderStops sorts by day, then sortOrder, then createdAt', () => {
  const out = orderStops([
    { id: 'c', dayDate: '2026-01-02', sortOrder: 0 },
    { id: 'a', dayDate: '2026-01-01', sortOrder: 1 },
    { id: 'b', dayDate: '2026-01-01', sortOrder: 0 },
  ]);
  assert.deepEqual(out.map((x) => x.id), ['b', 'a', 'c']);
});

t('currentStop / nextStop pick the right rows', () => {
  const items = [
    { id: '1', state: 'completed', sortOrder: 0 },
    { id: '2', state: 'current', sortOrder: 1 },
    { id: '3', state: 'upcoming', sortOrder: 2 },
  ];
  assert.equal(currentStop(items).id, '2');
  assert.equal(nextStop(items).id, '3');
});

t('outingProgress: percent counts skipped as settled', () => {
  const p = outingProgress({}, [
    { id: '1', state: 'completed', sortOrder: 0 },
    { id: '2', state: 'skipped', sortOrder: 1 },
    { id: '3', state: 'upcoming', sortOrder: 2 },
    { id: '4', state: 'upcoming', sortOrder: 3 },
  ]);
  assert.equal(p.total, 4); assert.equal(p.done, 1); assert.equal(p.skipped, 1);
  assert.equal(p.remaining, 2); assert.equal(p.percent, 50);
});

t('outingProgress: elapsed is NULL without started_at (never 0)', () => {
  const p = outingProgress({}, [{ id: '1', state: 'upcoming' }]);
  assert.equal(p.elapsedMins, null, 'elapsed must be null, not 0');
  assert.equal(p.avgStopMins, null, 'avg of nothing is not zero');
  assert.equal(p.etaFinish, null, 'no measured pace => no ETA');
});

t('outingProgress: elapsed computed from startedAt', () => {
  const started = new Date(Date.now() - 90 * 60000).toISOString();
  const p = outingProgress({ startedAt: started }, [{ id: '1', state: 'current' }]);
  assert.ok(Math.abs(p.elapsedMins - 90) <= 1, `got ${p.elapsedMins}`);
});

t('outingProgress: avg + ETA appear once a stop has arrive+complete', () => {
  const a = new Date(Date.now() - 60 * 60000).toISOString();
  const b = new Date(Date.now() - 30 * 60000).toISOString();
  const p = outingProgress({ startedAt: a }, [
    { id: '1', state: 'completed', sortOrder: 0, arrivedAt: a, completedAt: b },
    { id: '2', state: 'current', sortOrder: 1 },
  ]);
  assert.equal(p.avgStopMins, 30);
  assert.ok(p.etaFinish instanceof Date);
});

t('outingProgress: empty itinerary does not divide by zero', () => {
  const p = outingProgress({}, []);
  assert.equal(p.total, 0); assert.equal(p.percent, 0);
  assert.ok(Number.isFinite(p.index));
});

t('plannedRouteMeters null with <2 located stops, sums otherwise', () => {
  assert.equal(plannedRouteMeters([{ lat: 36.7, lng: 3.05 }]), null);
  const m = plannedRouteMeters([
    { lat: 36.7, lng: 3.05, sortOrder: 0 },
    { lat: 36.71, lng: 3.06, sortOrder: 1 },
  ]);
  assert.ok(m > 500 && m < 2500, `implausible route metres: ${m}`);
});

t('distanceToStop returns null without coords', () => {
  assert.equal(distanceToStop(null, { lat: 1, lng: 1 }), null);
  assert.equal(distanceToStop({ lat: 1, lng: 1 }, { lat: null, lng: null }), null);
});

// ------------------------------------------------------------- venueHours
t('parseDayRange handles en dash, Closed, 24 hours', () => {
  assert.deepEqual(parseDayRange('Closed'), { closed: true });
  assert.deepEqual(parseDayRange('Open 24 hours'), { allDay: true });
  const r = parseDayRange('11 AM–12 AM');   // en dash, midnight close
  assert.equal(r.open, 11 * 60); assert.equal(r.close, 0); assert.equal(r.overnight, true);
});

t('a day in two halves is read whole, or not at all', () => {
  const d = parseDayRange('11 am–12:30 pm\n3–5:30 pm'); assert.deepEqual(d.ranges.map((r) => [r.open, r.close]), [[660, 750], [900, 1050]]);
  const week = Object.fromEntries(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((x) => [x, '11 am–12:30 pm\n3–5:30 pm']));
  assert.equal(hoursStatus(week, new Date(2027, 0, 4, 11, 30)).open, true); assert.deepEqual(hoursStatus(week, new Date(2027, 0, 4, 13, 0)), { open: false, closesInMins: null, opensInMins: 120 }); assert.equal(hoursStatus(week, new Date(2027, 0, 4, 17, 0)).closesInMins, 30); assert.equal(hoursStatus(week, new Date(2027, 0, 4, 18, 0)).open, false);
  assert.equal(parseDayRange('11 am–12:30 pm, by appointment'), null); assert.equal(parseDayRange('3–6 PM, 1–2 PM'), null);
  assert.equal(parseDayRange('6 a.m.–10 p.m.').open, 360); assert.equal(parseDayRange('7.00 pm–2.30 am').close, 150); assert.equal(parseDayRange('11–2 PM'), null, 'eleven in the evening to two? not guessed');
});
t('parseDayRange returns null on junk rather than guessing', () => {
  assert.equal(parseDayRange('sometimes'), null);
  assert.equal(parseDayRange(''), null);
  assert.equal(parseDayRange(null), null);
});

t('parseDayRange: 12 AM is midnight, 12 PM is noon', () => {
  assert.equal(parseDayRange('12 AM–6 AM').open, 0);
  assert.equal(parseDayRange('12 PM–11 PM').open, 12 * 60);
});

t('hoursStatus: open now, with a closing countdown', () => {
  const now = new Date('2026-03-04T14:00:00');            // a Wednesday
  const st = hoursStatus({ Wednesday: '9 AM–6 PM' }, now);
  assert.equal(st.open, true); assert.equal(st.closesInMins, 240);
});

t('hoursStatus: before opening reports opensInMins', () => {
  const now = new Date('2026-03-04T07:00:00');
  const st = hoursStatus({ Wednesday: '9 AM–6 PM' }, now);
  assert.equal(st.open, false); assert.equal(st.opensInMins, 120);
});

t('hoursStatus: an overnight range from YESTERDAY still reads open', () => {
  const now = new Date('2026-03-04T01:00:00');            // 1am Wednesday
  const st = hoursStatus({ Tuesday: '8 PM–3 AM', Wednesday: 'Closed' }, now);
  assert.equal(st.open, true, 'a bar open till 3am must not read as closed at 1am');
  assert.equal(st.closesInMins, 120);
});

t('hoursStatus: unknown/unparseable returns null, never a guess', () => {
  assert.equal(hoursStatus(null), null);
  assert.equal(hoursStatus({ Wednesday: 'ask us' }, new Date('2026-03-04T14:00:00')), null);
});

t('todayHoursText returns the venue’s own words', () => {
  assert.equal(todayHoursText({ Wednesday: '9 AM–6 PM' }, new Date('2026-03-04T10:00:00')), '9 AM–6 PM');
});

// -------------------------------------------------------------- companion
t('companion: at the stop => check_in, highest priority', () => {
  const m = companionMessage({ stop: { id: 's', title: 'Bar', arrivedAt: null }, distanceM: 50 });
  assert.equal(m.action, 'check_in');
  assert.equal(m.tone, 'good');
});

t('companion: already arrived => no arrival prompt', () => {
  const m = companionMessage({ stop: { id: 's', title: 'Bar', arrivedAt: new Date().toISOString() }, distanceM: 50 });
  assert.equal(m, null);
});

t('companion: approaching => navigate', () => {
  const m = companionMessage({ stop: { id: 's', title: 'Bar' }, distanceM: 800 });
  assert.equal(m.action, 'navigate');
});

t('companion: far away with nothing else to say => silent', () => {
  assert.equal(companionMessage({ stop: { id: 's', title: 'Bar' }, distanceM: 50000 }), null);
});

t('companion: closing soon OUTRANKS approaching', () => {
  const now = new Date('2026-03-04T17:30:00');            // Wednesday, closes 18:00
  const m = companionMessage({
    stop: { id: 's', title: 'Museum', hours: { Wednesday: '9 AM–6 PM' } },
    distanceM: 800, now,
  });
  assert.equal(m.tone, 'urgent');
  assert.ok(/closes in 30 minutes/.test(m.text), m.text);
});

t('companion: returns AT MOST ONE message (cannot spam)', () => {
  const now = new Date('2026-03-04T17:30:00');
  const m = companionMessage({
    stop: { id: 's', title: 'X', hours: { Wednesday: '9 AM–6 PM' }, startTime: '16:00' },
    distanceM: 50, now,
  });
  assert.ok(m && typeof m === 'object' && !Array.isArray(m));
});

t('companion: message carries a stable key for dismissal', () => {
  const a = companionMessage({ stop: { id: 'abc', title: 'X' }, distanceM: 50 });
  const b = companionMessage({ stop: { id: 'abc', title: 'X' }, distanceM: 60 });
  assert.equal(a.key, b.key);
});

t('outingSummaryLine never invents a superlative', () => {
  assert.equal(outingSummaryLine({ done: 0 }), 'Outing closed.');
  assert.equal(outingSummaryLine({ done: 1, elapsedMins: 45 }), '1 stop in 45 minutes.');
  assert.equal(outingSummaryLine({ done: 3, elapsedMins: 200 }), '3 stops over 3 hours.');
  assert.ok(!/best|amazing|great/i.test(outingSummaryLine({ done: 9, elapsedMins: 600 })));
});

// ------------------------------------------------------------- visibility
const hidden = new Set(['B']);
t('filterHidden drops ownerId and author.id shapes alike', () => {
  const rows = [{ ownerId: 'A' }, { ownerId: 'B' }, { author: { id: 'B' } }, { author: { id: 'C' } }];
  assert.equal(filterHidden(rows, hidden).length, 2);
});

t('filterHidden preserves undefined (loading) and empty', () => {
  assert.equal(filterHidden(undefined, hidden), undefined);
  const empty = [];
  assert.equal(filterHidden(empty, hidden), empty, 'must be the same array reference');
});

t('filterHidden with an empty hidden set returns the SAME reference', () => {
  const rows = [{ ownerId: 'A' }];
  assert.equal(filterHidden(rows, new Set()), rows, 'no filtering => no new array => memo stays stable');
});

t('filterHidden keeps rows with no resolvable author', () => {
  assert.equal(filterHidden([{ foo: 1 }], hidden).length, 1);
});

t('filterHiddenStories drops the whole author group', () => {
  assert.deepEqual(filterHiddenStories([{ id: 'A' }, { id: 'B' }], hidden).map((g) => g.id), ['A']);
});

t('filterHiddenConversations keys on otherId', () => {
  assert.equal(filterHiddenConversations([{ otherId: 'A' }, { otherId: 'B' }], hidden).length, 1);
});

t('filterHiddenActivity drops on actor OR subject', () => {
  const rows = [
    { actor_id: 'A', subject_id: null },
    { actor_id: 'B', subject_id: null },
    { actor_id: 'A', subject_id: 'B' },
  ];
  assert.equal(filterHiddenActivity(rows, hidden).length, 1);
});


// opening hours on the place page: venue-city clock + week from today
t('marketNow reads Algiers wall-clock time (UTC+1, no DST)', () => {
  const d = marketNow('DZ', new Date('2026-12-15T22:30:00Z'));
  assert.equal(d.getHours(), 23); assert.equal(d.getMinutes(), 30);
});
t('marketNow crosses midnight into the next Algiers day', () => {
  const d = marketNow('DZ', new Date('2026-12-15T23:30:00Z')); // Tue 23:30Z = Wed 00:30 Algiers
  assert.equal(d.getDay(), 3); assert.equal(d.getHours(), 0);
});
t('marketNow: unknown market keeps the device clock', () => {
  const n = new Date('2026-12-15T10:00:00Z');
  assert.equal(marketNow('XX', n), n);
});
t('weekRows starts today and skips missing days', () => {
  const rows = weekRows({ Monday: 'Closed', Tuesday: '9 AM–5 PM', Thursday: '9 AM–5 PM' }, new Date(2026, 11, 15)); // a Tuesday
  assert.deepEqual(rows.map((r) => r.day), ['Tuesday', 'Thursday', 'Monday']);
  assert.equal(rows[0].today, true); assert.equal(rows[1].today, false);
});
t('weekRows: no hours -> nothing to show', () => { assert.deepEqual(weekRows(null), []); });

// ------------------------------------------------------------------ report
// ---- notification links ---------------------------------------------------------
{
  const L = load('lib/notifications/links.js');
  t('trip invite opens its outing; the inviter id stays out of the link', () => {
    const link = L.toLink({ type: 'trip_invite', route: 'TripWorkspace', payload: { tripId: 't-1', title: 'Beach day', myRole: 'viewer', actorId: 'u-a' } });
    assert.deepEqual(link, { screen: 'TripWorkspace', params: { tripId: 't-1', title: 'Beach day', myRole: 'viewer' } });
    assert.equal(L.actorIdFrom({ tripId: 't-1', actorId: 'u-a' }), 'u-a');
  });
  t('venue and event rows open the place page; no route means no link', () => {
    assert.deepEqual(L.toLink({ venue_id: 'v1' }), { screen: 'ListingDetail', params: { id: 'v1', kind: 'venue' } });
    assert.deepEqual(L.toLink({ event_id: 'e1' }), { screen: 'ListingDetail', params: { id: 'e1', kind: 'event' } });
    assert.equal(L.toLink({ type: 'recommendation' }), null);
    assert.deepEqual(L.toLink({ type: 'group_message', route: 'GroupThread', payload: { groupId: 'g-1', name: 'Crew', actorId: 'u-a', messageId: 'm-1' } }), { screen: 'GroupThread', params: { groupId: 'g-1', name: 'Crew' } });
  });
}

// Outing shortlist ranking.
{
  const R = load('lib/coordination/shortlistRank.js');
  const c = (id, createdAt) => ({ id, createdAt });
  t('shortlist ranks by net votes, then yes count, then earliest proposal', () => {
    const cands = [c('a', '2026-12-01'), c('b', '2026-12-02'), c('d', '2026-12-03'), c('e', '2026-12-00')];
    const votes = [
      { candidateId: 'b', userId: 'u1', value: 1 }, { candidateId: 'b', userId: 'u2', value: 1 },
      { candidateId: 'd', userId: 'u1', value: 1 }, { candidateId: 'd', userId: 'u2', value: 1 }, { candidateId: 'd', userId: 'u3', value: 1 }, { candidateId: 'd', userId: 'u4', value: -1 },
      { candidateId: 'a', userId: 'u1', value: -1 },
    ];
    const r = R.rankShortlist(cands, votes, 'u1');
    assert.deepEqual(r.map((x) => x.id), ['d', 'b', 'e', 'a']);
    assert.equal(r[0].yes, 3); assert.equal(r[0].no, 1); assert.equal(r[0].myVote, 1);
    assert.equal(r[3].myVote, -1);
    assert.equal(r[2].myVote, 0);
  });
  t('shortlist ignores invalid vote values and keeps who voted', () => {
    const r = R.rankShortlist([c('a', '1')], [{ candidateId: 'a', userId: 'u1', value: 5 }, { candidateId: 'a', userId: 'u2', value: 1 }], null);
    assert.equal(r[0].score, 1); assert.deepEqual(r[0].yesBy, ['u2']); assert.equal(r[0].myVote, 0);
  });
  t('"Everyone\'s in" only when every person on the outing said yes', () => {
    assert.equal(R.isUnanimous({ yes: 3 }, 3), true);
    assert.equal(R.isUnanimous({ yes: 2 }, 3), false);
    assert.equal(R.isUnanimous({ yes: 1 }, 1), false, 'a solo outing is not a group decision');
  });
  t('tapping your current vote clears it; tapping the other switches', () => {
    assert.equal(R.nextVote(1, 1), 0); assert.equal(R.nextVote(0, 1), 1); assert.equal(R.nextVote(1, -1), -1);
  });
}

// search intent: a category word plus a place becomes a category filter + place text
const { searchIntent } = load('lib/discovery/searchIntent.js');
t('searchIntent: "restaurants in Chéraga" -> restaurant category + "chéraga"', () => {
  assert.deepEqual(searchIntent('Restaurants in Chéraga'), { text: 'chéraga', categories: ['restaurant'] });
  assert.deepEqual(searchIntent('activités Ben Aknoun').categories, ['entertainment', 'sports', 'outdoor', 'culture', 'wellness']);
  assert.equal(searchIntent('cafés à Hydra').text, 'hydra');
  assert.deepEqual(searchIntent('things to do in Kouba'), { text: 'kouba', categories: ['entertainment', 'sports', 'outdoor', 'culture', 'wellness'] });
  assert.deepEqual(searchIntent('مطاعم الشراقة'), { text: 'الشراقة', categories: ['restaurant'] });
});
t('searchIntent leaves plain names and lone category words alone', () => {
  assert.deepEqual(searchIntent('ZPH'), { text: 'ZPH', categories: null });
  assert.deepEqual(searchIntent('Zephyr Lounge'), { text: 'Zephyr Lounge', categories: null });
  assert.deepEqual(searchIntent('restaurants'), { text: 'restaurants', categories: null });
  assert.deepEqual(searchIntent('Garden City', ['cafe']), { text: 'Garden City', categories: ['cafe'] });
  assert.deepEqual(searchIntent('Restaurant Orion Brèche'), { text: 'Restaurant Orion Brèche', categories: null });
  assert.deepEqual(searchIntent('Zephyr Lounge Hydra').categories, null);
});

const w = Math.max(...results.map((r) => r[1].length));
for (const [s, n, m] of results) console.log(`  ${s}  ${n.padEnd(w)}  ${m}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
