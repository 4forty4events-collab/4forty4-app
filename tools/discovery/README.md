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
