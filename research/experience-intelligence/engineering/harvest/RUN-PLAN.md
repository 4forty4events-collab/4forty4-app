# Run plan: discovery for the other 9 cities

Nothing here has been run. This plan uses Purday's own discovery engine (`tools/discovery`), which already did the multi-layer sweep for Algiers. The research branch adds what it needs for the other cities:

- `config/regions.json`: Oran, Constantine, Annaba, Béjaïa, Tizi Ouzou, Boumerdès, Sétif, Tlemcen and Ghardaïa, next to the existing Algiers, Tipaza and Blida.
- `init` now matches the province name ignoring accents, so "Béjaïa" finds geoBoundaries' "Bejaia".
- `node run.mjs research <region> <city.json>` links this research's records to the engine's discoveries and writes the ones the grid never found to `data/reports/research-unmatched-<region>.json`, as leads for gap searches. It publishes nothing.

Everything runs on your computer and writes to the engine's local database (`data/discovery.sqlite`). Production is touched only by `publish --apply`, which already asks for approval.

## Step A: open data only (no Google, no provider cost)

```
node run.mjs init oran
node run.mjs overture oran
node run.mjs osm oran
node run.mjs research oran ../../research/experience-intelligence/places/algeria/oran.json
node run.mjs report oran
```

Repeat for each city. `init` only builds the boundary, communes and grid; it scrapes nothing. For Algiers, Overture gave 27,715 places in about 2.5 minutes and OSM 3,311 named places.

## Step B: the Google grid (`discover`)

This is the engine's primary discovery step: the open-source gosom scraper over 2.5–3 km circles, 78 terms in French, Arabic and English, with dense circles split down to ~800 m. Google's terms of service forbid scraping Maps, so running it is your decision. The engine's own rules treat Google content as discovery-only: a place is publishable only with an independent source.

There is no provider cost; it uses your computer's time and connection. *Estimate*, from the Algiers benchmark of about 15 s per search and approximate wilaya areas. Rural circles usually return faster, so real times should be lower.

| City | Circles | Priority-1 terms (13) | All 78 terms |
|---|---|---|---|
| Oran | ~130 | ~1,700 searches, ~7 h | ~10,200, ~42 h |
| Constantine | ~135 | ~1,750, ~7 h | ~10,500, ~44 h |
| Annaba | ~89 | ~1,150, ~5 h | ~6,900, ~29 h |
| Béjaïa | ~140 | ~1,800, ~8 h | ~10,900, ~45 h |
| Tizi Ouzou | ~127 | ~1,650, ~7 h | ~9,900, ~41 h |
| Boumerdès | ~62 | ~810, ~3 h | ~4,900, ~20 h |
| Sétif | ~278 | ~3,600, ~15 h | ~21,700, ~90 h |
| Tlemcen | ~388 | ~5,000, ~21 h | ~30,200, ~126 h |
| Ghardaïa | Restrict to the M'zab valley (the wilaya is mostly desert) | | |

The engine runs every priority-1 term everywhere before priority 2, so stopping early still gives an even first layer.

## Step C: the older Bright Data harvester (not recommended)

`harvest-algiers` has 8,484 pending Algiers sectors and is switched off. It writes straight to the live `venues` table, and Algiers is now covered better by the engine. At Bright Data's pay-as-you-go rate of $1.50 per 1,000 records (their Web Scraper API pricing page, read 2026-12-31; 5,000 free records a month), 100,000 records would cost about $150. The record count per sector isn't known in advance, so treat any total as an estimate.

## After the runs

1. `node run.mjs dataset` sorts every place into tiers (publication_ready, verified, needs_review, duplicate, in_catalogue...).
2. Copy `data/exports/*.jsonl` and `data/reports/research-unmatched-*.json` somewhere this research can read (the project folder, or a commit on the research branch). The research side then enriches the matches, chases the unmatched leads and rebuilds the outings from the stronger set.
3. Publishing stays `publish` (dry run) then `publish --apply` with your approval.
