# Infrastructure backlog

Tracked tasks that must be done before real traffic. Each says what runs today, why it has
to change, the options, and what "done" means. Nothing here is started without its own go
when it costs money.

## INFRA-1: Move map data off the public OpenStreetMap services (before real traffic)

Status: open, tracked 2026-12-22. Owner decision needed on provider (paid) or self-hosting.

### What runs today

| Use | Where in code | Service called from the browser/phone |
|---|---|---|
| Map tiles (web map) | `components/discovery/ExploreMap.web.js` | `https://tile.openstreetmap.org/{z}/{x}/{y}.png` |
| Around here (place pages) | `lib/essentials.js` → `lib/radar/osm.js` `overpassQuery(…, { race: true })` | `overpass-api.de`, `maps.mail.ru` mirror (native also tries kumi.systems, private.coffee) |
| Radar supplement | `lib/radar/osm.js` `scanOsm` | same Overpass endpoints, sequential |

### Why it must change

* The OSM Foundation's tile usage policy forbids heavy use of `tile.openstreetmap.org` by apps
  and can block us without warning. Public Overpass instances are volunteer-run, rate limit
  per IP (seen on 2026-12-22: main instance 30 s+ or refused, mirror returning XML errors) and
  ask apps not to depend on them.
* Everything already degrades honestly (Around here and Radar say "isn't answering" with Try
  again; the map keeps its list), so the risk is quality and being blocked, not wrong data.

### Options

1. Self-hosted Overpass + tiles on one small VPS (Algeria extract, ~0.5 GB PBF for the region;
   Overpass needs ~20 GB disk and 2-4 GB RAM for a country extract; tiles as a PMTiles file
   served from R2, which we already pay for). Lowest running cost, most work.
2. Paid tiles (MapTiler / Stadia / Protomaps hosted) + paid Overpass (e.g. a managed instance)
   or a nightly precomputed "essentials" layer: run the essentials query for every catalogue
   venue server-side once a week and store results in R2 / a table, so phones never call
   Overpass for Around here.
3. Hybrid: PMTiles on R2 for tiles (no tile server), precomputed essentials for catalogue
   places, Overpass kept only for Radar's live scan.

Recommendation: option 3. It removes the per-user public dependency for the two features used
most, needs no new paid service beyond R2 storage, and keeps Radar's current behaviour.

### Done means

* No production request goes to `tile.openstreetmap.org` or a public Overpass instance from
  Around here; attribution kept ("© OpenStreetMap contributors", ODbL).
* Around here still shows the same rows for Le Dauphin (test venue
  `514163be-d58f-4908-a007-f2e7bd5d3ea2`) and its honest states; `scripts/essentials.test.mjs`
  still passes; the place-page journey still passes on 390 and 1440.
* Endpoint URLs come from config, so switching provider is a config change.

### Until then

Keep the current code. Do not raise request volume (no prefetching of Around here, no wider
Radar scans).
