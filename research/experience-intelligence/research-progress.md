# Research progress

Regenerated from the data by `tools/progress_report.py` on 2026-12-31. Every number below is counted from the files, not estimated.

## Totals

- Place records: **1394** in 16 cities (181 high, 595 medium, 618 low confidence).
- Linked to an existing Purday venue (enrichment, not duplicates): 226.
- With coordinates: 843; with published hours: 219; with a sourced DZD price: 53.
- Records with EN/FR/AR descriptions: 361.
- Curated combinations: 146.
- Searches logged: 877; district × category cells marked done: 252, marked thin after retries: 761.
- Ingest dry-run: 561 new rows, 226 enrichments of existing rows, 607 held for review (low confidence, suspected duplicates of existing rows, possibly closed).

## By city (the 11 target cities first)

| City | Records | High/Med/Low | Nightlife | Dining | Cafés | Outdoors | Culture | Activities | Stays | Linked to DB | Districts searched | Searches | Combos |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Algiers | 202 | 22/104/76 | 40 | 71 | 28 | 18 | 29 | 15 | 1 | 122 | 39 | 83 | 17 |
| Oran | 197 | 28/75/94 | 26 | 73 | 33 | 25 | 29 | 10 | 1 | 27 | 22 | 88 | 17 |
| Constantine | 138 | 20/44/74 | 14 | 56 | 20 | 8 | 25 | 11 | 4 | 14 | 13 | 98 | 13 |
| Annaba | 91 | 18/22/51 | 3 | 20 | 4 | 29 | 11 | 8 | 16 | 14 | 12 | 111 | 13 |
| Béjaïa | 136 | 7/50/79 | 4 | 44 | 18 | 27 | 18 | 3 | 22 | 8 | 11 | 87 | 13 |
| Tizi Ouzou | 91 | 7/45/39 | 1 | 31 | 2 | 30 | 14 | 7 | 6 | 5 | 13 | 60 | 12 |
| Tipaza | 87 | 6/33/48 | 0 | 36 | 5 | 28 | 10 | 1 | 7 | 9 | 11 | 62 | 9 |
| Boumerdès | 77 | 1/53/23 | 1 | 30 | 5 | 28 | 8 | 1 | 4 | 7 | 11 | 36 | 8 |
| Sétif | 105 | 18/48/39 | 2 | 41 | 25 | 5 | 13 | 7 | 12 | 6 | 12 | 80 | 10 |
| Tlemcen | 113 | 18/64/31 | 5 | 33 | 13 | 22 | 25 | 3 | 12 | 10 | 13 | 103 | 12 |
| Ghardaïa | 89 | 13/27/49 | 0 | 25 | 6 | 14 | 19 | 3 | 22 | 3 | 11 | 69 | 10 |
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

## Sources by type

- directory: 809
- publication: 791
- review_platform: 534
- wiki: 223
- official_site: 102
- other: 91
- government: 31
- official_social: 5
- map_data: 2
- event_organiser: 1

## Known limits of this environment

- OpenStreetMap (Overpass) and Wikimedia Commons are blocked by this session's network settings; Overture was not reached. No map-data records yet.
- Google Maps is not scraped directly (Google's terms). Purday's own Bright Data/Apify harvester is the route; grids and keywords for 10 cities are in `engineering/harvest/` and have not been run.
- Web page fetches are capped at about 400 per hour across all workers, so most low-confidence records rest on one directory listing.
- No licensed images collected.
