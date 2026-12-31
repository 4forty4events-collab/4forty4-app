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

## The whole country (`lib/national.mjs`, `config/national.json`)

Google Maps finds; Overture and OpenStreetMap say where to look, confirm what was found and add what Google did not return.

```
python national_seed.py 2026-12-16.0 data/national/overture-dz.jsonl   # every open-data place in Algeria (once per Overture release)
node run.mjs national seed        # sorts them into the 48 provinces
node run.mjs national plan        # circles where people go out (2.5 km) and over sights and coast (12 km); outing terms only
node run.mjs national cycle --minutes 120   # one round of everything below; run it again to continue
```

A round: old (60 days) and failed searches come back, new ones run breadth first (the busiest circle of every province before any
second one), each find is put in the province it stands in, checked, compared with the live catalogue, confirmed, the most promising
websites are read, and `data/national/coverage.json` and `data/national/review/` are rewritten. A lock keeps two rounds apart; a
stopped round loses nothing. **No round publishes anything**, and no schedule is registered.

Levels: `A` Google and an open record agree on name, kind and place · `lead` Google alone, kept but never published by itself ·
`near` a person decides (possible duplicate of ours, or two hotels on one spot) · `ours`, `twice`, `not_outing`, `closed`, `unlocated`.
Google's ratings order the work only; they are never shown or published.

Catalogue intelligence and the destination dataset (run one at a time; each pauses below
1,100 MB free memory and resumes above 1,600 MB):

```
node run.mjs visual / vision / covers / docs   # own-site images, local CLIP + OCR, catalogue covers, PDFs
node run.mjs covers --timeout 60000 --gap 1500 # retry covers slowly (Purday's own R2 originals are large)
node run.mjs retry                       # failed websites: one site per host first, max 3 attempts
node run.mjs retry-images                # transient image failures on healthy hosts, once only
node run.mjs rekind                      # re-derive photo / graphic from stored pixel stats after a rule change
node run.mjs relabel / offers            # rerun photo content labels; re-judge stored offers (expiry, minimum price)
node run.mjs audit                       # verification, proposals, offerings; applies data/review/decisions.json
node run.mjs packages                    # agency_packages: deduplicated travel packages with price basis
node run.mjs dataset                     # data/exports/<tier>.jsonl + all_places.csv + summary.json
node run.mjs readiness                   # data/reports/readiness-<date>.md
node run.mjs publish [--apply]           # PRODUCTION: insert publication-ready venues (approval needed)
```

`publish` writes SQL batches to data/import/<batch>/ and, with `--apply`, runs them through
`npx supabase db query --linked`. It is resumable (outcomes in log.jsonl; logged places are not
resent) and safe to rerun: one venue per google_place_id, never an update or delete, skips an
existing venue within 80 m with a similar name, categories through the database's
resolve_category(), agencies not published as venues. Each venue gets venue_attributions rows
(source, record id, licence per field). First batch 2026-12-23: 1,662 inserted, 6 skipped as
near duplicates, 0 failed; existing 1,374 venues unchanged (fingerprint checked before and after).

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

## Destination dataset

`node run.mjs dataset` puts every discovered place in exactly one tier: `publication_ready`,
`verified`, `partially_verified`, `needs_review`, `unlocated`, `outside_algiers`, `duplicate`,
`in_catalogue`. Each record carries the value from every source per field, the source a field
may be published from, verification status and confidence, blockers, offerings, packages and the
usage rights of each source.

* **Publication-ready** = verified by two or more sources, located, in Algiers, a destination
  kind, not a duplicate, not in the catalogue, and its name and position carried by Overture or
  OSM. The open-data record's name must share a distinctive word (commune and trade words do not
  count; numbered branches must match) and its category must be compatible. A café never borrows
  a mosque's position, and a wedding hall is not an outing.
* **Photographs never decide qualification.** `photo_availability` is a separate field:
  `own_site_photo` (on the place's own website; what it shows and the right to republish are
  unchecked), `other_visual` (logo, flyer, menu, small or shared image), `none`. No stock,
  AI-generated or other-establishment images fill gaps.
* **Reviewed decisions** live in `data/review/decisions.json` (local: they name real
  businesses). Each one overrides the automatic verdict for its subject (duplicate pairs,
  catalogue matches, catalogue categories, moved pins), and its proposal is stored with status
  `reviewed`, the reviewer and the date.
* Nothing here writes to production. Import needs approval, a loader that stores only open-data
  and first-party fields with their licences, and a person signing off each record.

## Algiers sweep 2 (complexes, activities, images, coverage)

```
node run.mjs sweep-init                 # 121 activity / food / stay / nightlife / hidden-gem / tour terms (FR, AR, EN) on a 7 km grid
node run.mjs complexes                  # parents (hotels, malls, sports complexes, beaches, parks, 5+ places within 60 m) -> 350 m tenant cells
node run.mjs discover --region algiers  # runs both, resumably, like the first grid
node run.mjs tenants                    # links every place within 150 m of a complex in place_parents (never merges them)
node run.mjs coverage [--gaps]          # commune x kind counts, recent saturation, thin pairs; --gaps queues 1.5 km gap searches
node run.mjs image-gaps                 # register of catalogue venues without a cover + Wikidata / Commons candidates with licence
node run.mjs publish --tier open+agencies --apply   # travel agencies as 'tourism' venues, description = current priced offers
node run.mjs publish --tier google                   # dry run: Google-listed places with real activity (see below)
```

Tenants are separate businesses: a restaurant inside a hotel is its own place with its own Google
id, linked to the parent, never merged into it. A place linked to a complex is a lead until its
own listing confirms it (its own Google id, name and category).

Agencies: published with category `tourism` (the junk rule in `resolve_category` would hide them),
and a description built only from `agency_packages` rows that are current and priced: destination,
price, what the price covers, the site it was read on and the check date. No package, no
description.

Google tier (dry run by default; publishing it needs the owner's go): destination, located, a
distinctive name, 5+ reviews or a phone and a review, not wholesale, deduplicated within 80 m.
Only facts from the public listing are published (name, position, category, address, phone,
website), attributed `google_maps` per field. No ratings, reviews or photos.

Images: a Google listing photo or a business's own-site photo is *found*, not *cleared*: neither is
republished without the owner's permission. Only Commons/Wikidata files whose licence allows it
(CC0, PD, CC BY, CC BY-SA, with the author credited) and whose title names the venue within 250 m
(600 m outdoors) are candidates, and each is looked at before use.

## Benchmarks (measured 2026-12-22, Algiers)

| Approach | Result |
|---|---|
| gosom fast mode, depth 10, 2.5 km | up to ~190 unique per search in ~15 s; dense areas stop well below that (see splitting) |
| gosom full (browser) mode, same 20 agencies | ~40 s scraping + a one-off ~1.2 GB browser download. Same phone/website/hours fill as fast mode. Adds only 5 review texts, the rating histogram and Google thumbnails (all Google content, not publishable). No descriptions, prices, emails or photo galleries. **Not used.** |
| Facebook / Instagram pages | Facebook answers anonymous requests with HTTP 400; Instagram serves an empty app shell. Kept as links. |
| Other GitHub scrapers | omkarcloud: closed desktop app with a monthly quota. Mahanaicoach kit: AGPL, Python, its own claims only. userisaziz: Electron app built on anti-detection browser fingerprinting (not used on principle). jinef-john: HTTP-only, needs an unvetted TLS-impersonation package. None adds data gosom lacks; their grid / resume / email features are covered here. |
| Overture Maps 2026-12-16.0 | 27,715 places in Algiers in ~2.5 min; open licences per record (mostly CDLA-Permissive) |
| OpenStreetMap (Overpass) | 3,311 named places in Algiers; public servers are often overloaded, tiles are cached and retried |
| Arabic OCR 2x upscale (2026-12-23, 25 images) | mean confidence 0.901 -> 0.908, +3 lines, -25 characters: not adopted |
| Photo vs graphic (2026-12-23) | 16 of 27 catalogue covers called graphics were black-and-white, hazy or night photographs; rule now uses flat area plus palette concentration |

## Instagram image intelligence (any region)

`ig-sites` (catalogue venues' own homepages) → `ig-discover` → `ig-media` → `ig-report`.

- Accounts come only from places that publish them: the business's own website (enrichment and
  `ig-sites`), OpenStreetMap `contact:instagram`, Overture socials, the catalogue's contact field,
  and Google listings (a lead, never proof). Classes: `official_unverified` (own site links it and
  the handle carries the name), `likely_official`, `unconfirmed`, `chain_account`, `unrelated`.
  The platform's blue tick is never claimed: it can only be read through the API.
- No scraping. Media is read only through Meta's Instagram Graph API Business Discovery endpoint,
  which needs `IG_GRAPH_TOKEN` and `IG_BUSINESS_USER_ID` (an Instagram professional account linked
  to a Meta app with `instagram_basic` / `instagram_manage_insights` or the business-discovery
  permission). Without them `ig-media` fetches nothing and says so.
- Stages stay separate in `ig_media`: discovered → evaluated → rights_cleared → approved →
  published. `publishable()` requires an approved image, identity ≥ 0.65 and `ig_permissions`
  = `granted`; the suitability score (visual, category rubric, identity, resolution, recency)
  only ranks. `scripts/image_review.py` measures images and builds contact sheets for a person.
- `ig-report` writes `data/review/instagram-queue.html` and `instagram-permission-requests.csv`
  (FR/EN drafts for venues without a cover; never sent by the tool).

## Keeping it running: the supervisor

Windows Task Scheduler starts it at sign-in ("Purday collection", this user only, mains power, never wakes the computer) and
looks every 10 minutes whether it still runs. `collection.cmd` (double-click for a menu, or `.\\collection.cmd status | pause |
resume | disable | enable | install | remove`) controls it; a pause survives a restart. By hand: `node supervise.mjs` (or double-click `collection.cmd`) keeps the national collection going by itself: one collector,
restarted if it dies (after 1 minute, then less often), stopped below 300 MB free and started again at 600 MB; results placed,
checked, merged and counted every 45 minutes beside it when 1,300 MB are free, otherwise in its place for a few minutes.
Create `data/STOP` to stop everything. Where it is: `data/national/status.md`; what is covered, by province and kind:
`data/national/assessment.md`; history: `data/national/progress.jsonl` and `data/logs/supervisor.log`.
An empty queue is not the end: thin provinces and kinds are asked again with every word, then websites are read. It publishes nothing.
