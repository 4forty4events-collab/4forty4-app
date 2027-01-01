# Research progress

Regenerated from the data by `tools/progress_report.py` on 2027-01-01. Every number below is counted from the files, not estimated.

## Totals

- Place records: **4119** in 16 cities (216 high, 1041 medium, 2862 low confidence).
- Linked to an existing Purday venue (enrichment, not duplicates): 537.
- With coordinates: 1583; with published hours: 313; with a sourced DZD price: 105.
- Records with EN/FR/AR descriptions: 778.
- Curated combinations: 146.
- Searches logged: 1457; district × category cells marked done: 254, marked thin after retries: 766.
- Ingest dry-run: 959 new rows, 537 enrichments of existing rows, 2623 held for review (low confidence, suspected duplicates of existing rows, possibly closed).

## By city (the 11 target cities first)

| City | Records | High/Med/Low | Nightlife | Dining | Cafés | Outdoors | Culture | Activities | Stays | Linked to DB | Districts searched | Searches | Combos |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Algiers | 1494 | 40/263/1191 | 52 | 987 | 201 | 87 | 73 | 63 | 31 | 427 | 39 | 219 | 17 |
| Oran | 631 | 39/125/467 | 32 | 337 | 94 | 59 | 49 | 39 | 21 | 30 | 22 | 175 | 17 |
| Constantine | 305 | 23/80/202 | 14 | 159 | 59 | 12 | 32 | 19 | 10 | 14 | 13 | 133 | 13 |
| Annaba | 226 | 18/45/163 | 5 | 115 | 7 | 36 | 19 | 25 | 19 | 14 | 12 | 132 | 13 |
| Béjaïa | 395 | 9/113/273 | 5 | 143 | 110 | 73 | 33 | 8 | 23 | 8 | 11 | 128 | 13 |
| Tizi Ouzou | 163 | 7/59/97 | 2 | 56 | 14 | 38 | 33 | 14 | 6 | 6 | 13 | 89 | 12 |
| Tipaza | 164 | 6/61/97 | 0 | 61 | 12 | 49 | 31 | 3 | 8 | 9 | 11 | 90 | 9 |
| Boumerdès | 159 | 1/87/71 | 1 | 66 | 15 | 50 | 14 | 7 | 6 | 9 | 11 | 70 | 8 |
| Sétif | 166 | 19/49/98 | 4 | 72 | 29 | 9 | 18 | 14 | 20 | 6 | 12 | 94 | 10 |
| Tlemcen | 202 | 18/74/110 | 8 | 78 | 25 | 26 | 41 | 10 | 14 | 10 | 13 | 138 | 12 |
| Ghardaïa | 146 | 13/55/78 | 0 | 47 | 18 | 19 | 32 | 4 | 26 | 3 | 11 | 111 | 10 |
| Biskra | 10 | 4/5/1 | 0 | 0 | 0 | 5 | 2 | 0 | 3 | 0 | — | — | 2 |
| Blida | 13 | 3/7/3 | 0 | 1 | 0 | 7 | 3 | 0 | 2 | 0 | — | — | 3 |
| Djanet | 13 | 6/2/5 | 0 | 0 | 0 | 6 | 5 | 0 | 2 | 0 | — | — | 2 |
| Jijel | 18 | 3/11/4 | 0 | 0 | 0 | 13 | 2 | 1 | 2 | 1 | — | — | 3 |
| Timimoun | 14 | 7/5/2 | 0 | 0 | 0 | 3 | 7 | 0 | 4 | 0 | — | — | 2 |

## Category cells still thin after retries (district × category group, from the research logs)

- **Algiers:** day_trips (30), aesthetic (25), culture (24), nightlife (23), activities (20), cafes (19), dining (12), ? (5)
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
- Wave 4: 83 records added, 2 duplicates folded into existing records.
- Wave 5: 138 records added, 1 duplicates folded into existing records.
- Wave 5: 22 records added, 2 duplicates folded into existing records.
- Wave 5: 22 records added, 2 duplicates folded into existing records.

## Sources by type

- directory: 3109
- publication: 992
- review_platform: 815
- official_social: 358
- wiki: 311
- official_site: 179
- other: 105
- government: 91
- map_data: 74
- event_organiser: 6

## Known limits of this environment

- OpenStreetMap (Overpass) and Wikimedia Commons are blocked by this session's network settings; Overture was not reached. No map-data records yet.
- Google Maps is not scraped directly (Google's terms). Purday's own Bright Data/Apify harvester is the route; grids and keywords for 10 cities are in `engineering/harvest/` and have not been run.
- Web page fetches are capped at about 400 per hour across all workers, so most low-confidence records rest on one directory listing.
- No licensed images collected.
