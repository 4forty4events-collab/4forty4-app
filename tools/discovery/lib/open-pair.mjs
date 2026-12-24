// Destinations confirmed by two open datasets with no Google involvement: an OpenStreetMap place and
// an Overture place that agree on name (distinctive words, not trade words or commune names), kind and
// position (within 60 m). Neither record was linked to a Google discovery, so these are places the
// Google sweep missed or listed differently. The published position is the OSM one (mapped by a
// person); Overture is the second, independent confirmation.
// Writes data/exports/open_pair.jsonl (read by `publish --tier openpair`) and open_pair_rejected.jsonl.
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from './db.mjs';
import { inGeometry } from './geo.mjs';
import { tokens } from './normalize.mjs';
import { GeoIndex } from './quality.mjs';
import { typeFromCategory, typeFromName } from './taxonomy.mjs';
import { namesAgree, kindsAgree, isDestination, distinct, setPlaceWords } from './dataset.mjs';
import { catalogueCategory } from './publish.mjs';

// OSM tags the taxonomy does not map, read as Purday kinds.
const OSM_KIND = {
  ice_cream: ['food', 'ice_cream'], confectionery: ['food', 'pastry_shop'], chocolate: ['food', 'pastry_shop'], coffee: ['food', 'cafe'], tea: ['food', 'tea_room'],
  swimming_pool: ['sport_wellness', 'sports_complex'], sports_hall: ['sport_wellness', 'sports_complex'], horse_riding: ['sport_wellness', 'sports_complex'], ice_rink: ['entertainment', 'ice_rink'],
  miniature_golf: ['entertainment', 'mini_golf'], golf_course: ['sport_wellness', 'sports_complex'], park: ['outdoor', 'park'], garden: ['outdoor', 'park'], attraction: ['culture', 'landmark'],
  viewpoint: ['outdoor', 'viewpoint'], theatre: ['culture', 'theatre'], cinema: ['entertainment', 'cinema'], arts_centre: ['culture', 'art_gallery'], gallery: ['culture', 'art_gallery'], art: ['culture', 'art_gallery'],
  music_venue: ['nightlife', 'night_club'], planetarium: ['culture', 'museum'], water_park: ['entertainment', 'water_park'], amusement_arcade: ['entertainment', 'arcade'], bowling_alley: ['entertainment', 'bowling'],
};
const SKIP = /^(pitch|track|playground|community_centre|studio|internet_cafe|events_venue|food_court|hackerspace|picnic_site|club_|craft_|shop_|antiques|frame|photo|music|deli|seafood|dance)/;

export function openPair(db, { log = console.log, radius = 60 } = {}) {
  setPlaceWords(db.prepare('select name from communes').all().flatMap((r) => [...tokens(r.name)]));
  const communes = db.prepare("select name, geometry from communes where region_id = 'algiers'").all().map((c) => ({ name: c.name, g: JSON.parse(c.geometry) }));
  const linkedOsm = new Set(db.prepare("select ref from links where source = 'osm'").all().map((r) => r.ref));
  const linkedOvt = new Set(db.prepare("select ref from links where source = 'overture'").all().map((r) => r.ref));
  const ovt = new GeoIndex(db.prepare('select id, name, category, lat, lng, websites, phones, confidence, retrieved_at from overture_places where lat is not null').all().filter((o) => !linkedOvt.has(o.id)));
  const cat = new GeoIndex(db.prepare('select venue_id, name, lat, lng from catalog where lat is not null').all());
  const st = { osm: 0, notDestination: 0, generic: 0, noPair: 0, outside: 0, inCatalogue: 0, ok: 0 };
  const ok = [], rej = [];
  for (const o of db.prepare('select osm_id, name, category, lat, lng, tags, retrieved_at from osm_places where name is not null').all()) {
    if (linkedOsm.has(o.osm_id)) continue;
    st.osm++;
    if (SKIP.test(o.category ?? '')) { st.notDestination++; continue; }
    const t = typeFromCategory(o.category ?? '') ?? (OSM_KIND[o.category] ? { kind: OSM_KIND[o.category][0], type: OSM_KIND[o.category][1] } : null) ?? typeFromName(o.name);
    if (!t || !isDestination(t.kind, t.type, o.name) || !catalogueCategory(t.kind, t.type)) { st.notDestination++; continue; }
    if (!distinct(o.name).size) { st.generic++; continue; }
    const pair = ovt.near(o, radius).map(([v, d]) => ({ v, d })).filter(({ v }) => namesAgree(o.name, v.name) === true && kindsAgree(t.kind, v.category, v.name)).sort((a, b) => a.d - b.d)[0];
    if (!pair) { st.noPair++; continue; }
    const com = communes.find((c) => inGeometry(o, c.g));
    if (!com) { st.outside++; continue; }
    const dup = cat.near(o, 150).map(([k]) => k).find((k) => namesAgree(o.name, k.name) === true);
    if (dup) { st.inCatalogue++; rej.push({ osm: o.osm_id, name: o.name, why: `already in the catalogue as ${dup.name}` }); continue; }
    const tags = JSON.parse(o.tags ?? '{}');
    const website = tags.website ?? tags['contact:website'] ?? JSON.parse(pair.v.websites ?? '[]')[0] ?? null;
    const insta = tags['contact:instagram'] ?? null;
    ok.push({
      gid: `osm:${o.osm_id}`, name: o.name.trim(), raw_category: catalogueCategory(t.kind, t.type), lat: +(+o.lat).toFixed(7), lng: +(+o.lng).toFixed(7), address: com.name,
      phone: tags.phone ?? tags['contact:phone'] ?? null, website, instagram: insta,
      attributions: [
        { field: 'name', source: 'osm', ref: o.osm_id, licence: 'ODbL-1.0', at: o.retrieved_at },
        { field: 'position', source: 'osm', ref: o.osm_id, licence: 'ODbL-1.0', at: o.retrieved_at },
        { field: 'identity', source: 'overture', ref: `${pair.v.id} ("${pair.v.name}", ${Math.round(pair.d)} m)`, licence: 'CDLA-Permissive-2.0', at: pair.v.retrieved_at },
        { field: 'category', source: 'purday', ref: `mapped by Purday from the OSM tag (${o.category})`, licence: null, at: null },
        { field: 'address', source: 'geoboundaries', ref: `commune: ${com.name}`, licence: 'CC BY 4.0', at: null },
        ...(tags.phone || tags['contact:phone'] ? [{ field: 'phone', source: 'osm', ref: o.osm_id, licence: 'ODbL-1.0', at: o.retrieved_at }] : []),
      ],
    });
    st.ok++;
  }
  fs.writeFileSync(path.join(DATA, 'exports', 'open_pair.jsonl'), ok.map((r) => JSON.stringify(r)).join('\n') + (ok.length ? '\n' : ''));
  fs.writeFileSync(path.join(DATA, 'exports', 'open_pair_rejected.jsonl'), rej.map((r) => JSON.stringify(r)).join('\n') + '\n');
  log(`open-pair: ${JSON.stringify(st)}`);
  return st;
}
