// Records are not places: repeats merge, a lone listing is never "verified", unknown hours are never "ready".
import assert from 'node:assert/strict'; import { unify, levelOf, usable } from '../tools/discovery/lib/scoreboard.mjs'; import { isOpenAirName } from '../tools/discovery/lib/open-air.mjs';
let k = 0; const ok = (c, m) => { assert.ok(c, m); k += 1; }; const at = (src, name, dLat = 0, more = {}) => ({ src, ref: `${src}${name}${dLat}`, name, category: 'Restaurant', kind: 'food', lat: 35.7 + dLat, lng: -0.6, phone: null, site: null, hours: false, plain: false, air: false, ...more });
let u = unify([at('overture', 'Restaurant Le Corsaire', 0.0001, { conf: 0.9 }), at('google', 'Le Corsaire', 0, { votes: 40 }), at('osm', 'Le Corsaire', 0.0001, { hours: true })]);
ok(u.places.length === 1 && u.dup === 2, 'one restaurant in three sources is one place'); ok(levelOf(u.places[0]) === 'verified' && usable(u.places[0]), 'two sources, with hours: ready');
u = unify([at('google', 'Le Corsaire'), at('google', 'Dar Zitoun', 0.0001)]); ok(u.places.length === 2, 'neighbours stay two places'); ok(levelOf(u.places[0]) === 'google_only' && !usable({ ...u.places[0], hours: true }), 'Google alone is never ready');
u = unify([at('google', 'Le Corsaire'), at('google', 'Le Corsaire', 0.0001)]); ok(u.places.length === 1 && levelOf(u.places[0]) === 'google_only', 'the same source twice is not a second opinion');
u = unify([at('google', 'Le Corsaire'), at('osm', 'Le Corsaire', 0.0001)]); ok(!usable(u.places[0]), 'verified without hours is not ready'); ok(levelOf({ src: new Set(['overture']), conf: 0.4 }) === 'weak');
u = unify([at('google', 'Le Corsaire'), at('osm', 'Le Corsaire', 0.0001, { category: null })]); ok(u.places.length === 2, 'a record of no known kind confirms nothing');
ok(isOpenAirName('Plage des Andalouses', 'beach') && !isOpenAirName('Beach Club Plage', 'beach'), 'a beach has no door, a beach club has');
console.log(`scoreboard: ${k} checks passed`);
