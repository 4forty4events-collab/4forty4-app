# Research progress

Regenerated from the data by `tools/progress_report.py` on 2026-12-31. Every number below is counted from the files, not estimated.

## Totals

- Place records: **3876** in 16 cities (198 high, 802 medium, 2876 low confidence).
- Linked to an existing Purday venue (enrichment, not duplicates): 504.
- With coordinates: 1295; with published hours: 220; with a sourced DZD price: 54.
- Records with EN/FR/AR descriptions: 778.
- Curated combinations: 146.
- Searches logged: 1357; district × category cells marked done: 252, marked thin after retries: 761.
- Ingest dry-run: 756 new rows, 504 enrichments of existing rows, 2616 held for review (low confidence, suspected duplicates of existing rows, possibly closed).

## By city (the 11 target cities first)

| City | Records | High/Med/Low | Nightlife | Dining | Cafés | Outdoors | Culture | Activities | Stays | Linked to DB | Districts searched | Searches | Combos |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Algiers | 1370 | 30/173/1167 | 44 | 917 | 192 | 78 | 63 | 49 | 27 | 394 | 39 | 184 | 17 |
| Oran | 618 | 34/89/495 | 27 | 334 | 94 | 55 | 49 | 39 | 20 | 30 | 22 | 150 | 17 |
| Constantine | 298 | 22/61/215 | 14 | 158 | 59 | 10 | 30 | 19 | 8 | 14 | 13 | 133 | 13 |
| Annaba | 216 | 18/34/164 | 3 | 114 | 7 | 33 | 17 | 24 | 18 | 14 | 12 | 132 | 13 |
| Béjaïa | 384 | 8/82/294 | 4 | 139 | 110 | 71 | 29 | 8 | 23 | 8 | 11 | 128 | 13 |
| Tizi Ouzou | 158 | 7/58/93 | 1 | 56 | 14 | 37 | 30 | 14 | 6 | 6 | 13 | 89 | 12 |
| Tipaza | 155 | 6/57/92 | 0 | 57 | 10 | 46 | 31 | 3 | 8 | 9 | 11 | 85 | 9 |
| Boumerdès | 140 | 1/68/71 | 1 | 54 | 12 | 47 | 13 | 7 | 6 | 9 | 11 | 64 | 8 |
| Sétif | 163 | 18/50/95 | 2 | 72 | 29 | 8 | 18 | 14 | 20 | 6 | 12 | 94 | 10 |
| Tlemcen | 176 | 18/72/86 | 5 | 62 | 20 | 25 | 41 | 9 | 14 | 10 | 13 | 125 | 12 |
| Ghardaïa | 130 | 13/28/89 | 0 | 46 | 17 | 19 | 20 | 4 | 24 | 3 | 11 | 95 | 10 |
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

## Waves

- Wave 3: 2482 records added, 20 duplicates folded into existing records.

## Sources by type

- directory: 2889
- publication: 922
- review_platform: 598
- wiki: 303
- official_social: 157
- official_site: 143
- other: 94
- government: 90
- map_data: 69
- event_organiser: 1

## Known limits of this environment

- OpenStreetMap (Overpass) and Wikimedia Commons are blocked by this session's network settings; Overture was not reached. No map-data records yet.
- Google Maps is not scraped directly (Google's terms). Purday's own Bright Data/Apify harvester is the route; grids and keywords for 10 cities are in `engineering/harvest/` and have not been run.
- Web page fetches are capped at about 400 per hour across all workers, so most low-confidence records rest on one directory listing.
- No licensed images collected.
