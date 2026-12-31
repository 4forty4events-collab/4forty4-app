# Research-gap assessment (2026-12-31)

Written before any further research, as asked: where the 3,876 records fall short, why, and what is left to find. Numbers are counted from the files and from Purday's database (read-only). Lines marked *estimate* or *knowledge* are not counted.

## 1. The headline: the dataset is a fraction of what exists

- **Algiers benchmark.** Purday's own discovery engine (`tools/discovery`, run 2026-12-22) measured **27,715 Overture Maps places** and **3,311 named OpenStreetMap places** in the wilaya of Algiers alone. Purday's live database holds 3,885 venues in the Algiers area. This research holds 1,370 Algiers records, of which 394 are rows Purday already has. So research plus database cover roughly 4,800 distinct Algiers places against an open-data universe of ~27,700, and that universe itself misses businesses that exist only on Google or social media.
- *Estimate:* if 30–40% of Overture's Algiers places are outing-relevant (food, drink, leisure, culture, stays, outdoors), Algiers alone has 8,000–11,000 candidate places. The other ten cities are smaller but not small: Oran, Constantine, Annaba, Sétif and Béjaïa each plausibly hold several thousand candidates.
- **Other cities.** Purday's database holds only 32 venues in the Oran area, 17 around Constantine and 14 around Annaba. This research raised those to 618, 298 and 216 records, but against a likely universe in the thousands each. No open-data benchmark exists yet outside Algiers, because the engine has only been initialised for Algiers.

## 2. How intensive was the search, per city?

| City | Communes in wilaya (*knowledge*) | Grid areas searched | Distinct neighbourhood values in records | Searches + fetches logged | Distinct queries | Lang FR / EN / AR | Records | Low confidence | No coordinates |
|---|---|---|---|---|---|---|---|---|---|
| Algiers | 57 | 39 | 153 | 184 | 121 | 32 / 47 / 4 | 1,370 | 1,167 (85%) | 1020 |
| Oran | 26 | 22 | 86 | 150 | 122 | 63 / 24 / 1 | 618 | 495 (80%) | 399 |
| Constantine | 12 | 13 | 62 | 133 | 119 | 31 / 64 / 3 | 298 | 215 (72%) | 233 |
| Annaba | 12 | 12 | 66 | 132 | 119 | 53 / 50 / 8 | 216 | 164 (76%) | 164 |
| Béjaïa | 52 | 11 | 85 | 128 | 101 | 59 / 25 / 3 | 384 | 294 (77%) | 286 |
| Tizi Ouzou | 67 | 13 | 43 | 89 | 78 | 41 / 18 / 1 | 158 | 93 (59%) | 73 |
| Tipaza | 28 | 11 | 25 | 85 | 75 | 35 / 26 / 1 | 155 | 92 (59%) | 76 |
| Boumerdès | 32 | 11 | 20 | 64 | 49 | 15 / 20 / 1 | 140 | 71 (51%) | 43 |
| Sétif | 60 | 12 | 44 | 94 | 87 | 34 / 10 / 3 | 163 | 95 (58%) | 99 |
| Tlemcen | 53 | 13 | 47 | 125 | 111 | 62 / 37 / 4 | 176 | 86 (49%) | 136 |
| Ghardaïa | 13 before the 2019 split | 11 | 40 | 95 | 82 | 37 / 29 / 3 | 130 | 89 (68%) | 35 |

Language counts cover wave 2 searches that recorded a language; wave 3 searches did not record one.

What this shows:
- **Search volume was small.** 1,279 logged searches and fetches across 11 cities: about 116 per city. Purday's engine runs one job per (2.5 km circle × search term), 78 terms in three languages, splitting dense circles down to ~800 m. For Algiers alone that is thousands of jobs.
- **Communes were barely covered outside the city cores.** The grids named 11–13 areas per city, while Béjaïa, Tizi Ouzou, Sétif and Tlemcen each have 52–67 communes. Most communes were never searched by name.
- **Arabic was almost unused.** 33 of 862 language-tagged searches (4%) were in Arabic. Many Algerian businesses list or post only in Arabic or Darja, so this is a real blind spot.
- **The search tool itself is a ceiling.** The web search available here is US-based and often returns titles without snippets. Local French and Arabic results surface poorly, and several directories (Restaurant Guru, Trip.com) refused or failed page reads. Page reads are capped at about 400 an hour for all workers combined.

## 3. Venues found but not recorded

- Logged: 20 duplicates folded at the wave 3 merge; 365 places skipped by the two dining streams because they were already in the city files; 2 Oran venues demoted after newer listings said they had closed.
- Reported but not itemised by workers: closed or unconfirmed venues left out (Hilton outlets, Oxygen Island, Sofitel Thalassa "opening soon", Sheraton outlets marked closed), about 25 catalogue rows with no source found, Evendo "nightclub" listings with no reviews, and Trip.com entries whose addresses sat in another wilaya.
- Gap: exclusions were not logged one by one, so the true number of places seen and rejected is unknown. From now on every exclusion is logged with its reason.

## 4. Weak categories and never-searched areas

Low-confidence records: 2,876. Of these, 2,621 rest on a single source, 2,280 have no coordinates and 1,028 have no neighbourhood.

| City | Thinnest categories in the data |
|---|---|
| Algiers | Bowling, trampoline, VR and jet ski: none confirmed. Karaoke and shisha lounges rest on single listings. Bologhine, Raïs Hamidou, Bab Ezzouar and Dar El Beïda gave nothing new. |
| Oran | Karting, bowling, escape rooms, jet ski and horse riding: none confirmed. 26 evening venues, but 11 nightclub-type venues in Aïn El Turk have no hours or season. |
| Constantine | 14 evening venues, 11 of them directory names only. No cinema open, no bowling or karting. |
| Annaba | 3 evening venues, 7 cafés. No named glacier or café on the Cours or the corniche. |
| Béjaïa | 4 evening venues, all low confidence. About ten Saket strip clubs reported but unnamed. No diving or paragliding operator named. |
| Tizi Ouzou | 1 evening venue. No pâtisseries, cinema, bowling or karting. Draâ Ben Khedda, Oued Aïssi and Larbaâ Nath Irathen gave nothing. |
| Tipaza / Boumerdès | No nightlife, no beach clubs, no water activities confirmed. Hadjout and Khemis El Khechna gave nothing. |
| Sétif | 2 evening venues. Cité 1014, Maâbouda, Aïn Arnat, Aïn Oulmene, Bougaâ and Hammam Guergour gave almost nothing. |
| Tlemcen | 5 evening venues. No rooftop, karting, bowling or cinema. Remchi, Chetouane and Aïn Fezza gave almost nothing. |
| Ghardaïa | No evening venues in any source. No salon de thé, pool or cinema. El Atteuf, Melika and Daya gave nothing. |

Never researched by name: roughly 40 of Béjaïa's 52 communes, 54 of Tizi Ouzou's 67, 48 of Sétif's 60, 40 of Tlemcen's 53, 21 of Boumerdès' 32, 17 of Tipaza's 28 and 18 of Algiers' 57 (counted against the grid areas searched; *knowledge* counts of communes).

## 5. Discovery methods not exploited

1. **Purday's own discovery engine** (`tools/discovery`) already does the multi-layer strategy you described: a Google Maps grid (the open-source gosom scraper), Overture Maps, OpenStreetMap, business websites, menus, Instagram links, cross-source matching and de-duplication. It is configured only for Algiers, Tipaza and Blida, and has only been run for Algiers (1,662 venues published on 2026-12-23). It runs on your computer and keeps its data locally. This research has not been fed into it.
2. **The older Bright Data harvester** (`harvest-algiers`) is switched off. Of its 8,704 queued Algiers sectors, 185 finished (2%), 19 failed and 8,484 are pending, with the last activity on 2026-07-13.
3. **Overture and OpenStreetMap** are blocked by this session's network settings, so none of this research used them. They work from your computer, where the engine already uses them.
4. **Arabic and Darja searches**, commune-by-commune searches and Instagram/Facebook discovery were used lightly or not at all.
5. **Enrichment.** Low-confidence records were never revisited: confidence was assigned once, at collection.

No other collection was running while this research ran: the last venue was written to Purday's database at 15:03 UTC on 2026-12-31, the harvester is disabled, and no Claude Code session was visible from here. Another branch, `feature/experience-intelligence`, holds separate scenario-research tooling, which this work does not touch.

## 6. The 146 outings

- They were built from whatever each city's researchers found, not from the best places in the city. Only 9 have hours checked against published hours, and only 33 have a sourced budget.
- Evening outings with a nightlife stop exist in Algiers (7), Oran (8), Annaba (6), Constantine (4), Sétif (2) and Tlemcen (2). There are none in Béjaïa, Tizi Ouzou, Tipaza, Boumerdès or Ghardaïa.
- Coastal cities lack beach → waterfront dinner → evening outings with confirmed evening venues.
- They should be rebuilt once the venue base is deeper and better verified, ranking candidates per role (sunset spot, dinner, nightcap) instead of taking the first that fits.

## 7. How much more can realistically be found

| Method | What it can add | Constraint |
|---|---|---|
| Engine: Overture + OSM steps for 9 more cities | *Estimate:* tens of thousands of raw places, several thousand outing-relevant ones, with open licences | Runs on your computer; this session's network blocks those hosts |
| Engine: Google grid step for 9 more cities | The largest single source of discoveries; Google content is discovery-only in the engine's own rules | Runs on your computer; Google's terms forbid scraping Maps, so running it is your decision |
| Bright Data harvester (existing queue) | Up to 8,484 more Algiers sectors | Spends Bright Data credits; writes straight to the live table today |
| Web research from here (enrichment) | Raises confidence on existing records, adds hours, websites, social links, coordinates where named | ~400 page reads an hour; US-based search |
