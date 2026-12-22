# Purday destination discovery engine

Finds places across a region (Algiers first), enriches them from the businesses' own public
websites, cross-checks them against Overture Maps and OpenStreetMap, and compares them with
the production catalogue. **It never writes to production.** Everything lives in
`data/discovery.sqlite` (git-ignored).

## Run

```
node run.mjs init algiers                 # boundary (geoBoundaries), 56 communes, 2.5 km hex grid, keyword jobs
node run.mjs discover --minutes 120       # works through the queue; resumable; stop with data/STOP
node run.mjs validate                     # coordinate checks
node run.mjs catalog && node run.mjs match
node run.mjs overture algiers             # 27k Overture places, linked to discoveries
node run.mjs osm algiers                  # OpenStreetMap (public Overpass; rerun if busy)
node run.mjs enrich --limit 200 [--agencies]
node run.mjs report algiers               # data/reports/algiers-latest.md
node run.mjs auto --minutes 240           # all of the above in order
powershell -File schedule.ps1             # nightly task (not registered by default)
```

## How discovery works

* **Grid:** overlapping circles of 2.5 km over the province polygon. Each (circle, search term)
  is one job: the gosom/google-maps-scraper binary (MIT) in fast mode, depth 10.
* **Splitting:** Google returns far fewer than 200 results per search in dense areas (measured:
  a 2.5 km "restaurant" search returned 143 and missed 61% of what four smaller searches found).
  Any search returning 60+ results is re-run as four smaller circles, down to ~800 m.
* **Terms:** `config/keywords.json`, 78 terms in 12 categories, French / Arabic / English,
  priorities 1-3 (all priority-1 terms run everywhere before priority 2).

## Data rules

* Every fact has a `sources` row: source, reference, retrieval time, usage rights.
* Google Maps content is **discovery-only**: used to find and verify places, not publishable on
  its own. A place is a publication candidate only with an independent source (official
  website, Overture, OSM) or the business's own claim.
* Missing information stays missing. Prices come only from text on the business's own pages,
  with the page address kept.
* Coordinates: `placeholder_point` (several unrelated listings on one point with no street
  address: Google's stand-in for "somewhere in this town"), `search_centre`, `outside_region`
  and `missing` are never treated as real locations.
* Social pages (Facebook / Instagram) are kept as links; their content needs a login and is not
  scraped.

## Benchmarks (measured 2026-12-22, Algiers)

| Approach | Result |
|---|---|
| gosom fast mode, depth 10, 2.5 km | up to ~190 unique per search in ~15 s; dense areas stop well below that (see splitting) |
| gosom full (browser) mode, same 20 agencies | ~40 s scraping + a one-off ~1.2 GB browser download. Same phone/website/hours fill as fast mode. Adds only 5 review texts, the rating histogram and Google thumbnails (all Google content, not publishable). No descriptions, prices, emails or photo galleries. **Not used.** |
| Facebook / Instagram pages | Facebook answers anonymous requests with HTTP 400; Instagram serves an empty app shell. Kept as links. |
| Other GitHub scrapers | omkarcloud: closed desktop app with a monthly quota. Mahanaicoach kit: AGPL, Python, its own claims only. userisaziz: Electron app built on anti-detection browser fingerprinting (not used on principle). jinef-john: HTTP-only, needs an unvetted TLS-impersonation package. None adds data gosom lacks; their grid / resume / email features are covered here. |
| Overture Maps 2026-12-16.0 | 27,715 places in Algiers in ~2.5 min; open licences per record (mostly CDLA-Permissive) |
| OpenStreetMap (Overpass) | 3,311 named places in Algiers; public servers are often overloaded, tiles are cached and retried |
