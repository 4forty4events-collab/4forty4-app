// Radar model: lanes, freshness, approximate locations, sonar placement, OSM handling.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

let pass = 0, fail = 0;
const results = [];
function t(name, fn) {
  try { fn(); pass++; results.push(['PASS', name, '']); }
  catch (e) { fail++; results.push(['FAIL', name, e.message.split('\n')[0]]); }
}
const require = createRequire(path.join(process.argv[2], 'noop.js'));
const R = require(path.join(process.argv[2], 'lib/radar/radarModel.js'));
const { haversineM } = require(path.join(process.argv[2], 'lib/geo.js'));

const NOW = new Date('2026-12-15T18:30:00'); // a Tuesday evening, local time
const allWeek = (v) => Object.fromEntries(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d) => [d, v]));
// Distinct default coordinates per venue: 3+ venues on one point are (correctly) treated
// as placeholder geocodes.
let seq = 0;
const venue = (o) => ({ kind: 'venue', id: o.id, name: o.name ?? o.id, category: o.category ?? 'cafe', lat: o.lat ?? 36.75 + (++seq) / 1000, lng: o.lng ?? 3.05,
  distance_m: o.d ?? 300, bearing_deg: o.b ?? 90, is_gem: !!o.gem, source: o.source ?? 'google_maps_scrape',
  data_as_of: o.asOf ?? '2026-07-03T00:00:00Z', hours: o.hours ?? null, recent_posts: 0 });

t('placeholder points (3+ venues on one coordinate) are approximate, no distance, never plotted', () => {
  const rows = R.buildResults({ catalog: [venue({ id: 'a', lat: 36.7536, lng: 3.0587 }), venue({ id: 'b', lat: 36.7536, lng: 3.0587 }), venue({ id: 'c', lat: 36.7536, lng: 3.0587 }), venue({ id: 'd', lat: 36.76, lng: 3.06 })], now: NOW });
  const a = rows.find((r) => r.id === 'a');
  assert.equal(a.approxLocation, true);
  assert.equal(a.distanceM, null);
  assert.equal(a.distanceText, 'Location approximate');
  assert.equal(R.blipPosition(a, 1000, 300), null);
  assert.equal(rows.find((r) => r.id === 'd').approxLocation, false);
});
t('open now comes from the venue’s own hours; unknown hours say nothing', () => {
  const rows = R.buildResults({ catalog: [venue({ id: 'open', hours: allWeek('8 AM–11 PM') }), venue({ id: 'closed', hours: allWeek('6 AM–10 AM') }), venue({ id: 'none' })], now: NOW });
  assert.equal(rows.find((r) => r.id === 'open').open.open, true);
  assert.equal(rows.find((r) => r.id === 'closed').open.text, 'Closed now');
  assert.equal(rows.find((r) => r.id === 'none').open, null);
});
t('source labels say where facts came from and how old they are', () => {
  const [imp, man] = R.buildResults({ catalog: [venue({ id: 'i' }), venue({ id: 'm', source: 'manual', asOf: '2026-12-15T18:00:00' })], now: NOW });
  assert.equal(imp.sourceInfo.text, 'Imported listing · Jul 2026');
  assert.equal(man.sourceInfo.text, 'Added by Purday · 30 min ago');
  const [osm] = R.buildResults({ osm: { items: [{ osm_id: 'node/1', name: 'X', category: 'cafe', lat: 1, lng: 1, distance_m: 10, bearing_deg: 0 }], cached: true, fetchedAt: '2026-12-13T18:30:00' }, now: NOW });
  assert.equal(osm.sourceInfo.text, 'OpenStreetMap · saved 2 d ago');
});
t('events: on now vs starting soon', () => {
  const ev = (id, s, e) => ({ kind: 'event', id, name: id, category: 'music', lat: 36.75, lng: 3.05, distance_m: 100, bearing_deg: 0, starts_at: s, ends_at: e, venue_name: 'Hall' });
  const rows = R.buildResults({ catalog: [ev('now', '2026-12-15T18:00:00', '2026-12-15T20:00:00'), ev('soon', '2026-12-15T19:00:00', null)], now: NOW });
  assert.equal(rows.find((r) => r.id === 'now').timing.text, 'On now');
  assert.equal(rows.find((r) => r.id === 'soon').timing.text, 'Starts in 30 min');
});
t('an event with only a date never gets an hour', () => {
  const [e] = R.buildResults({ catalog: [{ kind: 'event', id: 'd', name: 'd', category: 'culture', lat: 36.75, lng: 3.05, distance_m: 9, bearing_deg: 0, starts_at: '2026-12-15T23:00:00Z', ends_at: null }], now: new Date('2026-12-15T18:30:00Z') });
  assert.equal(e.timing.tk, 'radar.tomorrow');
});
t('reasons are facts the row holds; similar places are the same kind, close, and not closed', () => {
  const rows = R.buildResults({ now: NOW, catalog: [venue({ id: 'a', lat: 36.75, lng: 3.05, hours: allWeek('8 AM–11 PM'), d: 200 }), venue({ id: 'near', lat: 36.751, lng: 3.05 }), venue({ id: 'open', lat: 36.755, lng: 3.05, hours: allWeek('8 AM–11 PM') }), venue({ id: 'shut', lat: 36.7501, lng: 3.05, hours: allWeek('6 AM–10 AM') }), venue({ id: 'other', lat: 36.7502, lng: 3.05, category: 'hotel' }), venue({ id: 'far', lat: 36.80, lng: 3.05 })] });
  const by = (id) => rows.find((r) => r.id === id);
  assert.deepEqual(R.similarTo(rows, by('a')).map((x) => x.row.id), ['open', 'near']);
  assert.ok(R.whyHere(by('a')).some((w) => w.tk === 'place.openNow')); assert.deepEqual(R.whyHere({ rating: 5, reviewCount: 3 }), []);
});
t('lanes: each result once, events first, closed standouts not promoted, OSM last', () => {
  const rows = R.buildResults({ catalog: [
    venue({ id: 'gem', gem: true, hours: allWeek('8 AM–11 PM'), d: 500 }),
    venue({ id: 'gemClosed', gem: true, hours: allWeek('6 AM–10 AM'), d: 100 }),
    venue({ id: 'openPlain', hours: allWeek('8 AM–11 PM'), d: 50 }),
    { kind: 'event', id: 'ev', name: 'ev', category: 'music', lat: 1, lng: 1, distance_m: 10, bearing_deg: 0, starts_at: '2026-12-15T19:00:00' },
  ], osm: { items: [{ osm_id: 'n/1', name: 'O', category: 'cafe', lat: 1, lng: 1, distance_m: 5, bearing_deg: 0 }] }, now: NOW });
  const lanes = R.laneResults(rows);
  assert.deepEqual(lanes.map((l) => l.id), ['happening', 'gems', 'open', 'around', 'osm']);
  assert.deepEqual(lanes.find((l) => l.id === 'gems').items.map((r) => r.id), ['gem']);
  const all = lanes.flatMap((l) => l.items.map((r) => r.key));
  assert.equal(all.length, new Set(all).size);
  assert.equal(all.length, rows.length);
});
t('category filter narrows every lane', () => {
  const rows = R.buildResults({ catalog: [venue({ id: 'c', category: 'cafe' }), venue({ id: 'h', category: 'hotel' })], now: NOW });
  const lanes = R.laneResults(rows, { category: 'hotel' });
  assert.deepEqual(lanes.flatMap((l) => l.items.map((r) => r.id)), ['h']);
});
t('sonar: north is up, east is right, distance scales to the scope edge', () => {
  const north = R.blipPosition({ distanceM: 1000, bearing: 0 }, 1000, 200);
  const east = R.blipPosition({ distanceM: 500, bearing: 90 }, 1000, 200);
  assert.ok(Math.abs(north.x - 100) < 0.01 && Math.abs(north.y - 10) < 0.01);
  assert.ok(Math.abs(east.x - 145) < 0.01 && Math.abs(east.y - 100) < 0.01);
  const far = R.blipPosition({ distanceM: 9000, bearing: 180 }, 1000, 200);
  assert.ok(Math.abs(far.y - 190) < 0.01, 'clamped to the edge');
});
t('OSM tiles: bounded, nearest first, cover the circle', () => {
  const tiles = R.tilesForCircle(36.7538, 3.0588, 1000);
  assert.ok(tiles.length >= 4 && tiles.length <= 9);
  assert.equal(tiles[0].key, `${Math.floor(36.7538 / 0.01)}:${Math.floor(3.0588 / 0.01)}`);
  assert.ok(R.tilesForCircle(36.75, 3.05, 5000).length === 9, 'capped at 9');
  const neg = R.tilesForCircle(-17.8292, 31.0522, 500);
  assert.equal(neg[0].key, `${Math.floor(-17.8292 / 0.01)}:${Math.floor(31.0522 / 0.01)}`);
});
t('OSM categories: places worth going to only', () => {
  assert.equal(R.osmCategory({ amenity: 'cafe' }), 'cafe');
  assert.equal(R.osmCategory({ tourism: 'museum' }), 'culture');
  assert.equal(R.osmCategory({ historic: 'castle' }), 'culture');
  assert.equal(R.osmCategory({ amenity: 'atm' }), null);
  assert.equal(R.osmCategory({ historic: 'yes' }), null);
});
t('OSM dedupe drops places the catalog already lists nearby, keeps same-name far away', () => {
  const catalog = [{ kind: 'venue', name: 'Café Tantonville', lat: 36.7800, lng: 3.0600 }];
  const kept = R.dedupeOsm([
    { name: 'Cafe Tantonville', lat: 36.7801, lng: 3.0601 },
    { name: 'Cafe Tantonville', lat: 36.7900, lng: 3.0600 },
    { name: 'Other place', lat: 36.7800, lng: 3.0600 },
  ], catalog, haversineM);
  assert.deepEqual(kept.map((k) => k.lat), [36.79, 36.78]);
});
t('age labels', () => {
  assert.equal(R.ageLabel(new Date(NOW.getTime() - 30e3).toISOString(), NOW), 'just now');
  assert.equal(R.ageLabel(new Date(NOW.getTime() - 5 * 3600e3).toISOString(), NOW), '5 h ago');
  assert.equal(R.ageLabel(null, NOW), null);
});

// Follow mode: rescan on meaningful movement only.
t('follow: first fix always scans', () => assert.equal(R.followShouldRescan({ last: null, pos: { lat: 36.75, lng: 3.05 }, radiusM: 1000, lastAt: 0, now: 1 }), true));
t('follow: 60 m of GPS drift does not rescan', () => assert.equal(R.followShouldRescan({ last: { lat: 36.75, lng: 3.05 }, pos: { lat: 36.7505, lng: 3.0503 }, radiusM: 1000, lastAt: 0, now: 60000 }), false));
t('follow: a quarter of the radius rescans (300 m at 1 km)', () => assert.equal(R.followShouldRescan({ last: { lat: 36.75, lng: 3.05 }, pos: { lat: 36.7528, lng: 3.05 }, radiusM: 1000, lastAt: 0, now: 60000 }), true));
t('follow: small move after 5 minutes rescans', () => assert.equal(R.followShouldRescan({ last: { lat: 36.75, lng: 3.05 }, pos: { lat: 36.7506, lng: 3.05 }, radiusM: 1000, lastAt: 0, now: 6 * 60000 }), true));
t('follow: standing still never rescans', () => assert.equal(R.followShouldRescan({ last: { lat: 36.75, lng: 3.05 }, pos: { lat: 36.75, lng: 3.05 }, radiusM: 1000, lastAt: 0, now: 60 * 60000 }), false));

for (const [s, n, m] of results) console.log(`  ${s}  ${n}${m ? `  — ${m}` : ''}`);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
