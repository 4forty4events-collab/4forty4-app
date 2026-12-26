// The event finder's newer parts: feeds, places, reader (robots, retry), quality, schedule.
import assert from 'node:assert/strict';
import { findDates } from '../lib/events/listing.js';
import { feedsOf, fromTribe, fromIcs } from '../lib/events/feeds.js';
import { placeIn, townOf, hallAndTown, abroadIn } from '../lib/events/places.js';
import { audienceOf, confidenceOf, canPublishAlone } from '../lib/events/quality.js';
import { createReader } from '../lib/events/reader.js';
import { nextCheck, missesAfter } from '../lib/events/schedule.js';
import { scanOrganiser, verdictFor } from '../lib/events/harvest.js';
const now = Date.parse('2026-12-26T10:00:00Z'); const today = '2026-12-26';

// a date without a year: only its weekday can settle it, and then it is marked
const w = findDates('Vendredi 22 janvier à 19h30', { now })[0]; assert.deepEqual([w.start, w.inferred], ['2027-01-22', true]);
assert.equal(findDates('Vendredi 23 janvier', { now }).length, 0, 'the weekday contradicts every nearby year'); assert.equal(findDates('22 janvier', { now }).length, 0, 'no weekday, no year, no date');
assert.equal(findDates('Vendredi 22 janvier 2027', { now })[0].inferred, undefined); assert.equal(findDates('Vendredi 22 janvier').length, 0, 'not without knowing today');

// machine calendars
assert.deepEqual(feedsOf('<a href="/x.ics">cal</a><link type="text/calendar" href="https://other.dz/y.ics">', 'https://a.dz/'), [{ kind: 'ics', url: 'https://a.dz/x.ics' }], 'its own calendar only');
assert.equal(feedsOf('<script src="/wp-content/plugins/the-events-calendar/tribe-events.js">', 'https://a.dz/agenda')[0].kind, 'tribe');
const tribe = fromTribe(JSON.stringify({ events: [{ title: 'Nuit &amp; jazz', url: 'https://a.dz/e/1', start_date: '2027-01-08 19:00:00', end_date: '2027-01-08 22:00:00', venue: { venue: 'Salle Nour', city: 'Oran' }, cost_details: { values: ['1500'], currency_code: 'DZD' } }, { title: 'Passé', url: 'https://a.dz/e/2', start_date: '2026-01-08 19:00:00' }] }), { today });
assert.deepEqual(tribe.map((x) => [x.title, x.startDate, x.time, x.endTime, x.venue, x.price, x.currency]), [['Nuit & jazz', '2027-01-08', '19:00', '22:00', 'Salle Nour', 1500, 'DZD']]); assert.deepEqual(fromTribe('<html>', { today }), []);
const ics = fromIcs('BEGIN:VEVENT\r\nSUMMARY:Marche\\, du\r\n  port\r\nDTSTART:20270109T180000Z\r\nDTEND:20270109T200000Z\r\nEND:VEVENT\r\nBEGIN:VEVENT\r\nSUMMARY:Salon\r\nDTSTART;VALUE=DATE:20270110\r\nDTEND;VALUE=DATE:20270113\r\nSTATUS:CANCELLED\r\nEND:VEVENT', { today, pageUrl: 'https://a.dz/' });
assert.deepEqual(ics.map((x) => [x.title, x.startDate, x.endDate, x.time, x.status]), [['Marche, du port', '2027-01-09', null, '19:00', 'scheduled'], ['Salon', '2027-01-10', '2027-01-12', null, 'cancelled']]);

// places
assert.equal(townOf('Route 75, Oran 31000, Algeria'), 'Oran'); assert.equal(placeIn("12 rue de Constantine, Annaba"), 'Annaba'); assert.equal(placeIn('Séjour en Algérie'), null); assert.equal(placeIn('رحلة إلى تيميمون'), 'Timimoun');
assert.deepEqual(hallAndTown('El Nour comedy club, Oran'), { venue: 'El Nour comedy club', near: 'El Nour comedy club, Oran' }); assert.equal(hallAndTown('Une soirée, des amis'), null); assert.ok(abroadIn('Nouvel An à Istanbul') && abroadIn('رحلة إلى تركيا')); assert.equal(abroadIn('Séjour à Djanet'), null);

// who it is for, and how sure
for (const [t, a] of [['Salon international de la pharmacie', 'trade'], ['Colloque national sur la biodiversité', 'academic'], ['Festival du théâtre professionnel', null], ["Exposition d'arts plastiques", null], ['Soirée andalouse', null]]) assert.equal(audienceOf({ title: t }), a, t);
assert.equal(audienceOf({ title: 'Programme culturel de décembre', days: 31 }), 'programme'); assert.equal(audienceOf({ title: "Programme des vacances d'hiver, théâtre", days: 10 }), null); assert.equal(audienceOf({ title: 'Le voyage', film: true }), 'film');
const sure = { evidence: 'structured', read_at: '2026-12-26T10:00:00Z', notes: [], event_status: 'scheduled', verdict: 'new', audience: null }; const c = (x) => ({ ...sure, ...x, ...confidenceOf({ ...sure, ...x }) });
assert.ok(canPublishAlone(c({}))); for (const x of [{ audience: 'trade' }, { event_status: 'cancelled' }, { verdict: 'conflict' }, { evidence: 'listing' }, { notes: ['year_from_weekday'] }, { notes: ['date_conflict:a/b'] }, { notes: ['town_unclear'] }]) assert.ok(!canPublishAlone(c(x)), JSON.stringify(x));

// the reader: robots, private addresses, one retry, honest failures
const web = (map) => { const log = []; let clock = 0; const r = createReader({ now: () => clock, sleep: async (n) => { clock += n; }, resolve: async (h) => (h === 'inside.dz' ? ['10.0.0.4'] : ['41.1.1.1']), fetch: async (u) => { log.push([u.href ?? String(u), clock]); const v = map[u.pathname + u.search]; const x = typeof v === 'function' ? v() : v; if (x === 'down') throw new Error('down'); return typeof x === 'number' ? new Response('', { status: x }) : x ? new Response(x) : new Response('', { status: 404 }); } }); return { r, log }; };
const why = (p) => p.then(() => 'read', (e) => e.reason);
let s = web({ '/robots.txt': 'User-agent: BadBot\nDisallow: /\n\nUser-agent: *\nDisallow: /prive/\nAllow: /prive/agenda\nCrawl-delay: 3', '/a': 'A', '/b': 'B', '/prive/agenda': 'P' });
assert.equal(await why(s.r('https://a.dz/prive/x')), 'robots'); assert.equal((await s.r('https://a.dz/prive/agenda')).html, 'P', 'the more specific rule wins'); await s.r('https://a.dz/a'); await s.r('https://a.dz/b'); const at = s.log.filter(([u]) => /\/[ab]$/.test(u)).map(([, t]) => t); assert.ok(at[1] - at[0] >= 3000, 'the delay the site asks for is kept');
s = web({ '/robots.txt': 'User-agent: PurdayEventCheck\nDisallow: /\nUser-agent: *\nAllow: /', '/a': 'A' }); assert.equal(await why(s.r('https://a.dz/a')), 'robots', 'a rule naming us counts');
s = web({ '/robots.txt': 503, '/a': 'A' }); assert.equal(await why(s.r('https://a.dz/a')), 'http_503', 'rules that cannot be read are not taken as a yes');
let tries = 0; s = web({ '/a': () => (++tries === 1 ? 503 : 'A') }); assert.equal((await s.r('https://a.dz/a')).html, 'A'); assert.equal(tries, 2);
tries = 0; s = web({ '/a': () => { tries += 1; return 403; } }); assert.equal(await why(s.r('https://a.dz/a')), 'http_403'); assert.equal(tries, 1, 'a refusal is not argued with'); s = web({ '/a': 'down' }); assert.equal(await why(s.r('https://a.dz/a')), 'unreachable');
for (const u of ['http://127.0.0.1/', 'https://inside.dz/', 'http://localhost/', 'https://a.dz:8443/', 'file:///etc/passwd']) assert.equal(await why(s.r(u)), 'address_refused', u); assert.equal(await why(s.r('https://www.instagram.com/x')), 'social_by_hand');

// when to look again
const days = (o, r) => { const n = nextCheck(o, r, now); return [n.fails, n.quiet, Math.round((Date.parse(n.next_check_at) - now) / 864e5)]; };
assert.deepEqual(days({}, { items: [1] }), [0, 0, 1]); assert.deepEqual(days({ quiet: 2 }, { items: [] }), [0, 3, 8]); assert.deepEqual(days({ fails: 2 }, { items: [], failure: 'unreachable' }), [3, 0, 4]); assert.deepEqual(days({ fails: 9 }, { items: [], failure: 'http_500' }), [10, 0, 30]); assert.deepEqual(days({}, { items: [], failure: 'robots' }), [1, 0, 30]); assert.deepEqual(days({ fails: 5, quiet: 1 }, { items: [1] }), [0, 0, 1], 'one good reading clears it');
assert.equal(missesAfter(2, 'gone'), 3); assert.equal(missesAfter(2, 'failed'), 2, 'no answer says nothing about the event'); assert.equal(missesAfter(2, 'seen'), 0);

// scanning: lists without a year, site banners, dates written by software
const site = (pages) => ({ now, getPage: async (u) => { if (!(u in pages)) throw Object.assign(new Error(u), { reason: 'http_404' }); return { html: pages[u], url: u }; } });
const card = (n, d, t = `Circuit numéro ${n}`) => [`https://a.dz/trips/circuit-${n}`, `<h1>${t}</h1><p>Départ ${d}</p>`]; const listOf = (n) => Array.from({ length: n }, (_, i) => `<a href="/trips/circuit-${i + 1}">DÉC. 28</a>`).join('');
let r = await scanOrganiser({ website: 'https://a.dz/', kind: 'agency' }, site({ 'https://a.dz/': listOf(1), ...Object.fromEntries([card(1, '28 décembre 2026', 'Circuit de Djanet')]) })); assert.deepEqual(r.items.map((x) => [x.title, x.start_date, x.destination, x.evidence]), [['Circuit de Djanet', '2026-12-28', 'Djanet', 'page']], 'the page gives the year its list left out');
r = await scanOrganiser({ website: 'https://a.dz/', kind: 'agency' }, site({ 'https://a.dz/': listOf(5), ...Object.fromEntries([1, 2, 3, 4, 5].map((n) => card(n, '2 août 2027'))) })); assert.equal(r.items.length, 0, 'a banner date on every page belongs to none of them');
r = await scanOrganiser({ website: 'https://a.dz/', kind: 'agency' }, site({ 'https://a.dz/': listOf(1), ...Object.fromEntries([card(1, '3 janvier 2027 ou 9 janvier 2027')]) })); assert.equal(r.items.length, 0, 'two dates: not ours to choose');
const ld = (o) => `<script type="application/ld+json">${JSON.stringify({ '@type': 'Event', ...o })}</script>`;
r = await scanOrganiser({ website: 'https://a.dz/', kind: 'listing' }, site({ 'https://a.dz/': ld({ name: 'Demo tour', startDate: '2026-12-26T11:01:00+01:00' }) + ld({ name: 'Festival du port', startDate: '2026-12-28', endDate: '2026-12-30', location: { name: 'Salle Nour', address: 'Oran 31000' } }) }));
assert.deepEqual(r.items.map((x) => [x.title, x.start_date, x.end_date, x.start_time, x.city, x.place]), [['Festival du port', '2026-12-28', '2026-12-30', null, 'Oran', 'Salle Nour']]);
r = await scanOrganiser({ website: 'https://a.dz/', kind: 'listing' }, site({ 'https://a.dz/': Array.from({ length: 10 }, (_, i) => ld({ name: `Soirée ${i}`, startDate: `2027-01-${10 + i}T${i < 8 ? '09:00' : '20:00'}`, location: 'Oran' })).join('') })); assert.deepEqual([...new Set(r.items.map((x) => x.start_time))], [null, '20:00'], 'an hour the site puts on everything is not a start time');
r = await scanOrganiser({ website: 'https://a.dz/', kind: 'agency' }, { ...site({ 'https://a.dz/': listOf(1) }), fresh: () => true }); assert.equal(r.items.length, 0);

// the same thing on two sites, with different ends
const a = { source_url: 'https://a.dz/1', title: 'Cirque Nour 2', start_date: '2026-12-26', end_date: '2026-12-27', city: 'Oran', category: 'culture', notes: [] }; const b = { ...a, source_url: 'https://b.dz/9', title: 'Spectacle pour enfants « Cirque Nour 2 »', start_date: '2026-12-27', end_date: null };
assert.deepEqual([verdictFor(b, { events: [], items: [a] }).verdict, verdictFor({ ...b, city: 'Annaba' }, { events: [], items: [a] }).verdict], ['duplicate', 'new']);
assert.equal(verdictFor({ ...b, title: 'Magic show', start_time: '15:00', place: 'Salle Nour' }, { events: [], items: [{ ...a, title: 'Spectacle de magie', start_date: '2026-12-27', start_time: '15:00', place: 'SALLE NOUR' }] }).note, 'possible_duplicate');
{ // one agency's site, two titles for the same coach; another return date is another trip
  const o = { source_url: 'https://h.dz/a', title: 'Ghardaïa, Zelfana et El Guerara', category: 'tourism', start_date: '2026-12-29', end_date: '2027-01-01', destination: 'Ghardaïa', price: 24000, notes: [], event_status: 'scheduled' }; const q = { ...o, source_url: 'https://h.dz/b', title: 'Safari à Guerrara en bus' };
  assert.equal(verdictFor(q, { events: [], items: [o] }).note, 'same_offer'); assert.equal(verdictFor({ ...q, end_date: '2027-01-02' }, { events: [], items: [o] }).verdict, 'new'); assert.equal(verdictFor({ ...q, source_url: 'https://other.dz/b' }, { events: [], items: [o] }).verdict, 'new');
}
console.log('finder: all passed');
