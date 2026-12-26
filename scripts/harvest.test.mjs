import assert from 'node:assert/strict';
import { scanOrganiser, verdictFor, placeIn } from '../lib/events/harvest.js';
import { stale } from './sync-harvest.mjs';
assert.deepEqual(stale(), [], 'run: node scripts/sync-harvest.mjs');
const now = Date.parse('2027-01-01T10:00:00Z');
const site = (pages) => ({ now, getPage: async (u) => { if (!(u in pages)) throw Object.assign(new Error(u), { reason: 'http_404' }); return { html: pages[u], url: u }; } });
const ld = (o) => `<script type="application/ld+json">${JSON.stringify({ '@type': 'Event', ...o })}</script>`;
const r = await scanOrganiser({ website: 'https://a.dz/', kind: 'agency', city: 'Algiers' }, site({
  'https://a.dz/': '<a href="/agenda">Agenda</a>',
  'https://a.dz/agenda': `<a href="/t/1">Séjour à Djanet depuis Alger</a> 12 février 2027, 4 jours, 45 000 DA <a href="/t/2">Soirée Gnawa</a> 13 février 2027 <a href="/t/3">Omra Ramadan</a> 15 février 2027 <a href="/t/4">Vieux</a> 3 mars 2020`,
  'https://a.dz/t/1': 'Séjour à Djanet du 12 février 2027', 'https://a.dz/t/2': ld({ name: 'Soirée Gnawa', startDate: '2027-02-14T20:00', location: { name: 'Salle Ibn Khaldoun', address: { addressLocality: 'Alger' } } }),
}));
assert.deepEqual(r.items.map((x) => [x.title, x.category, x.start_date, x.end_date, x.start_time, x.destination, x.price, x.evidence]), [
  ['Séjour à Djanet depuis Alger', 'tourism', '2027-02-12', null, null, 'Djanet', 45000, 'page'], ['Soirée Gnawa', 'tourism', '2027-02-14', null, '20:00', null, null, 'structured']]);
assert.ok(r.items[0].problems.includes('return_unstated'), 'a length is not a return date: a person decides');
assert.ok(r.items[1].notes.some((n) => n.startsWith('date_conflict:2027-02-13/2027-02-14')), 'list and page disagree: say so');
assert.equal((await scanOrganiser({ website: 'https://b.dz/' }, site({}))).failure, 'http_404'); assert.equal((await scanOrganiser({}, site({}))).failure, 'no_page');
const old = globalThis.Date.now; Date.now = () => now; // verdicts below are judged on that day
const x = { source_url: 'u', title: 'Concert Legends', start_date: '2027-01-22', end_date: null, price: 1000, event_status: 'scheduled', evidence: 'page', category: 'music_event', notes: [] };
const e = { id: 'E', source_url: 'u', title: 'Concert Legends', start_time: '2027-01-22T16:30:00Z', end_time: null, price: 1000, status: 'scheduled' };
assert.equal(verdictFor(x, { events: [], items: [] }).verdict, 'new'); assert.equal(verdictFor(x, { events: [e], items: [] }).verdict, 'duplicate');
assert.equal(verdictFor(x, { events: [{ ...e, end_time: '2027-01-22T22:30:00Z' }], items: [] }).verdict, 'duplicate', 'a same-night end is not a change');
assert.equal(verdictFor({ ...x, event_status: 'cancelled' }, { events: [e], items: [] }).verdict, 'updated');
assert.deepEqual(verdictFor({ ...x, start_date: '2027-01-29' }, { events: [e], items: [] }), { verdict: 'updated', event_id: 'E', note: 'moved_from:2027-01-22' });
assert.equal(verdictFor({ ...x, source_url: 'v' }, { events: [e], items: [] }).note, 'same_as_published');
const trip = { ...x, title: 'Taghit et Béni Abbès', category: 'tourism', source_url: 'w', price: 29000, host_name: 'Ellia' };
assert.equal(verdictFor(trip, { events: [], items: [{ source_url: 'z', title: 'Taghit Béni Abbès en bus', start_date: '2027-01-22', price: 25500, host_name: 'Natir' }] }).verdict, 'new', 'two agencies, two trips');
assert.equal(placeIn('Oran vers Taghit'), 'Oran'); assert.equal(placeIn('Sporange'), null);
Date.now = old;
console.log('harvest: all passed');
