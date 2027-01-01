# Research progress

Regenerated from the data by `tools/progress_report.py` on 2027-01-01. Every number below is counted from the files, not estimated.

## Totals

- Place records: **3959** in 16 cities (215 high, 999 medium, 2745 low confidence).
- Linked to an existing Purday venue (enrichment, not duplicates): 505.
- With coordinates: 1423; with published hours: 308; with a sourced DZD price: 105.
- Records with EN/FR/AR descriptions: 778.
- Curated combinations: 146.
- Searches logged: 1357; district × category cells marked done: 252, marked thin after retries: 761.
- Ingest dry-run: 933 new rows, 505 enrichments of existing rows, 2521 held for review (low confidence, suspected duplicates of existing rows, possibly closed).

## By city (the 11 target cities first)

| City | Records | High/Med/Low | Nightlife | Dining | Cafés | Outdoors | Culture | Activities | Stays | Linked to DB | Districts searched | Searches | Combos |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Algiers | 1410 | 39/240/1131 | 52 | 920 | 194 | 85 | 68 | 63 | 28 | 395 | 39 | 184 | 17 |
| Oran | 628 | 39/125/464 | 32 | 334 | 94 | 59 | 49 | 39 | 21 | 30 | 22 | 150 | 17 |
| Constantine | 301 | 23/79/199 | 14 | 159 | 59 | 12 | 30 | 19 | 8 | 14 | 13 | 133 | 13 |
| Annaba | 219 | 18/43/158 | 5 | 114 | 7 | 34 | 17 | 24 | 18 | 14 | 12 | 132 | 13 |
| Béjaïa | 391 | 9/110/272 | 5 | 143 | 110 | 73 | 29 | 8 | 23 | 8 | 11 | 128 | 13 |
| Tizi Ouzou | 160 | 7/58/95 | 2 | 56 | 14 | 38 | 30 | 14 | 6 | 6 | 13 | 89 | 12 |
| Tipaza | 158 | 6/61/91 | 0 | 57 | 10 | 49 | 31 | 3 | 8 | 9 | 11 | 85 | 9 |
| Boumerdès | 144 | 1/86/57 | 1 | 54 | 12 | 50 | 14 | 7 | 6 | 9 | 11 | 64 | 8 |
| Sétif | 166 | 19/49/98 | 4 | 72 | 29 | 9 | 18 | 14 | 20 | 6 | 12 | 94 | 10 |
| Tlemcen | 180 | 18/72/90 | 7 | 62 | 20 | 26 | 41 | 10 | 14 | 10 | 13 | 125 | 12 |
| Ghardaïa | 134 | 13/46/75 | 0 | 47 | 18 | 19 | 20 | 4 | 26 | 3 | 11 | 95 | 10 |
| Biskra | 10 | 4/5/1 | 0 | 0 | 0 | 5 | 2 | 0 | 3 | 0 | — | — | 2 |
| Blida | 13 | 3/7/3 | 0 | 1 | 0 | 7 | 3 | 0 | 2 | 0 | — | — | 3 |
| Djanet | 13 | 6/2/5 | 0 | 0 | 0 | 6 | 5 | 0 | 2 | 0 | — | — | 2 |
| Jijel | 18 | 3/11/4 | 0 | 0 | 0 | 13 | 2 | 1 | 2 | 1 | — | — | 3 |
| Timimoun | 14 | 7/5/2 | 0 | 0 | 0 | 3 | 7 | 0 | 4 | 0 | — | — | 2 |

## Category cells still thin after retries (district × category group, from the research logs)

- **Algiers:** day_trips (30), aesthetic (25), culture (24), nightlife (23), activities (20), cafes (19), dining (12)
- **Oran:** day_trips (14), activities (12), nightlife (12), cafes (11), culture (10), aesthetic (8), dining (5)
- **Constantine:** daytrips (11), nightlife (10), activities (10), culture (9), cafes (8), aesthetic (7), dining (6)
- **Annaba:** nightlife (11), cafes (11), dining (10), activities (9), day_trips (9), culture (8), aesthetic (6)
- **Béjaïa:** nightlife (11), activities (8), cafes (6), culture (5), dining (3), aesthetic (2), day_trips (2)
- **Tizi Ouzou:** nightlife (12), cafes (12), activities (11), day_trips (11), aesthetic (10), culture (9), dining (8)
- **Tipaza:** nightlife (10), day_trips (10), culture (9), activities (9), cafes (7), aesthetic (5), dining (4)
- **Boumerdès:** nightlife (10), day_trips (10), cafes (9), culture (8), activities (8), aesthetic (6), dining (5)
- **Sétif:** 1 (10), 4 (10), 6 (9), 7 (8), 3 (8), 5 (7), 2 (7)
- **Tlemcen:** activities (12), nightlife (11), cafes (11), day_trips (9), dining (8), aesthetic (8), culture (6)
- **Ghardaïa:** nightlife (11), cafes (11), activities (10), dining (10), aesthetic (9), culture (9), day_trips (7)

## Quality and coverage (wave 4)

- Algiers commune × category matrix: `engineering/coverage/algiers-commune-matrix.md` (and `.json`).
- Nationwide quality metrics: `engineering/coverage/quality-metrics.json` (unique places, independently verified, hours, coordinates, prices, links, images, enrichment verdicts, search languages, outing status).
- Research-gap assessment: `gap-assessment.md`.
- Every outing carries `operational_status` (verified / partially_verified / unverified) and `verification_checks` with the exact issues and unknowns, from `tools/verify_outings.py`.
- Every record an enrichment pass looked at carries `investigations` (including passes that found nothing); `duplicate_of` marks duplicates instead of deleting them.

## Waves

- Wave 3: 2482 records added, 20 duplicates folded into existing records.
- Wave 4: 83 records added, 2 duplicates folded into existing records.

## Sources by type

- directory: 3101
- publication: 955
- review_platform: 661
- official_social: 346
- wiki: 303
- official_site: 179
- other: 105
- government: 90
- map_data: 74
- event_organiser: 6

## Known limits of this environment

- OpenStreetMap (Overpass) and Wikimedia Commons are blocked by this session's network settings; Overture was not reached. No map-data records yet.
- Google Maps is not scraped directly (Google's terms). Purday's own Bright Data/Apify harvester is the route; grids and keywords for 10 cities are in `engineering/harvest/` and have not been run.
- Web page fetches are capped at about 400 per hour across all workers, so most low-confidence records rest on one directory listing.
- No licensed images collected.
