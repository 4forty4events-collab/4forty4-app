# Data dictionary — Purday experience-intelligence package

Snapshot: 2026-12-31. Root: `/mnt/project-files/purday-experience-intelligence/`.
Companion docs: `engineering/integration-spec.md` (how the engine uses this), `engineering/implementation-backlog.md`.
Every mapping table here is also a constant in `tools/build_ingest.py`. If you change one, change the other.

## 1. Files

| Path | What it is | Key | Written by |
|---|---|---|---|
| `research-methodology.md` | Research rules, provenance statuses, confidence definitions | — | research |
| `schemas/place.schema.json` | JSON Schema (2020-12) for place records | — | research |
| `schemas/combination.schema.json` | JSON Schema for curated combinations | — | research |
| `schemas/event.schema.json` | JSON Schema for festivals and recurring nights | — | research |
| `places/algeria/{city}.json` | `{city, city_name, wilaya, generated, researcher_notes, records[]}`. 460 place records in 16 cities | `id` (`dz-…`) | research |
| `content/place-descriptions/{city}.json` | `{city, generated, records[{place_id, en, fr, ar, basis_source_ids}]}`. Each language has `{description, short_reason}`. 361 records: every medium/high place, no low ones | `place_id` | research |
| `content/collection-descriptions.json` | `{generated, records[{collection_id, en, fr, ar}]}`. Each language has `{title, intro}` for a curated collection | `collection_id` | central |
| `content/city-introductions.json` | `{generated, records[{city, en, fr, ar}]}`, each language `{title, intro, nightlife_intro}`. 16 cities. Not seeded yet: no table in 0001; candidate for a `city_content_i18n` table or app config | `city` | central (appeared at handover) |
| `combinations/cities/{city}.json` | `{city, generated, records[]}`. 68 curated multi-stop outings (the source of truth) | `id` (`combo-…`) | research |
| `combinations/{theme}.json` | Derived theme views (romantic, birthdays, friends, family, tourism, solo, lifestyle, evening) that copy city records. Same ids, so don't ingest them twice | `id` | `tools/build_derived.py` |
| `templates/occasions.json` | 41 occasion templates in 7 groups | `id` | central |
| `templates/experience-rules.json` | 19 global planning rules R01–R19 (hard/soft) | `id` | central |
| `templates/exclusions.json` | 8 context exclusions X01–X08 | `id` | central |
| `events/festivals.json` | 42 festival/fair records (event schema) | `id` (`ev-…`) | research |
| `events/organisers.json` | 26 organisers `{id, name, city, kind, links, sources, confidence}`. Not ingested yet | `id` (`org-…`) | research |
| `nightlife/venues.json` | Derived index of 62 evening venues. Full records live in `places/` under the same id | `id` | `build_derived.py` |
| `nightlife/recurring-events.json` | 17 recurring nights (DJ nights, live series), event schema | `id` (`ev-…`) | research |
| `nightlife/city-guides/{city}.md` | Human-readable nightlife guides (7 cities) | — | `build_derived.py` |
| `rankings/top-picks.json` | 34 ranked collections `{id, title, scope, criteria, evidence_strength, count, items[]}` | `id` | `build_derived.py` |
| `rankings/ranking-methodology.md` | Ranking method. **Missing from the package at handover**; `top-picks.json` points to it | — | central |
| `engineering/existing-catalogue/*.json` | Read-only snapshots of production `venues` used for de-duplication. 2,903 rows `{id, name, category, city}`, plus lat/lng/website/contact_instagram in `venues-outside-core-algiers.json` | `id` | snapshot |
| `engineering/research-agent-brief.md` | Brief the research streams followed | — | central |
| `tools/validate.py`, `tools/validate_all.py` | Schema + referential validation | — | central |
| `tools/build_derived.py` | Builds theme sets, nightlife index/guides, top picks | — | central |
| `tools/build_ingest.py` | Builds `engineering/ingest/*.ndjson` + `summary.json` | — | engineering |
| `tools/build_seed_sql.py` | Builds `engineering/ingest/seed_experience.sql` | — | engineering |
| `engineering/migrations/0001_experience_intelligence.sql` | PROPOSED migration (not applied) | — | engineering |
| `engineering/ingest/venues_updates.ndjson` | Enrichment patches for 130 existing venues | `venue_id` | build_ingest |
| `engineering/ingest/venues_inserts.ndjson` | New venue rows (high/medium, no duplicate suspicion) | `row.id` | build_ingest |
| `engineering/ingest/venues_review_queue.ndjson` | Records held for a human: low confidence, possibly closed, suspected duplicate, event-like | `research_id` | build_ingest |
| `engineering/ingest/venue_attributions.ndjson` | Provenance rows for `public.venue_attributions` | (venue_id, field, source_ref) | build_ingest |
| `engineering/ingest/events_candidates.ndjson` | Draft rows for `public.events` | `row.id` | build_ingest |
| `engineering/ingest/summary.json` | Counts, skips and data issues | — | build_ingest |
| `engineering/ingest/seed_experience.sql` | Idempotent seed for the new tables | — | build_seed_sql |

Run order: `python3 -I tools/validate_all.py`, then `python3 -I tools/build_ingest.py`, then `python3 -I tools/build_seed_sql.py`. All three are stdlib-only apart from `jsonschema`, which the validators use. They are deterministic.

## 2. Id conventions

| Thing | Pattern | Example | Notes |
|---|---|---|---|
| Place (research) | `dz-{city-slug}-{name-slug}` | `dz-algiers-sofitel-bar-oasis` | Stable. Never reuse an id for a different place |
| Combination | `combo-{city}-{slug}` | `combo-algiers-romantic-sunset-notre-dame-rooftop` | |
| Event / recurring night | `ev-{city}-{slug}` | `ev-oran-festival-international-rai` | |
| Organiser | `org-{slug}` | `org-ministry-culture-arts` | |
| Template | `{group}-{slug}` | `romantic-first-date` | group ∈ romantic, celebration, friends, family, solo, tourism, lifestyle |
| Rule / exclusion | `R01-…` … `R19-…` / `X01-…` … `X08-…` | `R03-hours` | |
| Collection | free slug | `best-sunset`, `top-picks-oran` | |
| Source inside a record | `s1`, `s2`, … | | Local to the record; `evidence.*.source_ids` refer to these |
| Existing venue | `existing_venue_id` = production `venues.id` (uuid) | | 130 records. Set on a clear name+city match |
| New venue uuid | `uuid5(uuid5(NAMESPACE_URL, 'purday-research'), research_id)` | namespace value `summary.json → uuid_namespace.value` | Deterministic. No collision with the 2,903 snapshot ids (checked) |
| New event uuid | same function over the `ev-…` id | | |

## 3. Place record (`schemas/place.schema.json`)

Required: `id, name, record_type, city, primary_category, location, sources, verification, evidence`. `additionalProperties: false`.

| Field | Type | Meaning / allowed values |
|---|---|---|
| `id` | string `^dz-[a-z0-9-]+$` | see §2 |
| `name` | string | Display name, usually English or the common local form |
| `name_alt` | `{fr?, ar?}` | Alternative names |
| `record_type` | enum | `permanent_venue`, `natural_site`, `heritage_site`, `district`, `recurring_event`, `seasonal_venue` |
| `city` | slug | Canonical city slug (§9) |
| `wilaya` | string | Province display name |
| `neighbourhood` | string/null | Area or commune |
| `address` | string/null | Street address when sourced |
| `location` | `{lat, lng, precision, source_id}` | lat 18–38, lng −9–12. `precision`: `exact`, `approximate` (pin from address/area), `city_centre`, `unknown` (lat/lng null) |
| `primary_category` | enum (39) | `nightclub, lounge, rooftop, beach_club, bar, live_music, cabaret, restaurant, fine_dining, cafe, tea_room, patisserie, hotel, garden, viewpoint, waterfront, beach, museum, gallery, heritage, religious_site, market, souk, adventure, hiking, nature_park, theme_park, gaming, bowling, karting, escape_room, cinema, theatre, workshop, spa, shopping_mall, festival, district, other` |
| `secondary_categories` | string[] | Free vocabulary (cuisines, features). Informational only |
| `purday_category` | enum | Production `venues.category` value (§10) |
| `existing_venue_id` | uuid/null | Production `venues.id` when matched |
| `short_reason` | string ≤220 | One factual EN sentence on why it's worth going |
| `atmosphere` | string[] | Free vocabulary (historic, quiet, lively, elegant, party, …) |
| `music_entertainment` | string/null | What plays or happens, with status in brackets |
| `suitable_for` | enum[] | `couples, first_date, friends, groups, families, young_children, teenagers, seniors, solo, tourists, business, birthdays, photography, students` |
| `time_of_day` | enum[] | `morning, midday, afternoon, sunset, evening, late_night` |
| `season` | enum[] | `all_year, spring, summer, autumn, winter` |
| `indoor_outdoor` | enum | `indoor, outdoor, mixed, unknown` |
| `price` | `{level, min_dzd, max_dzd, note}` | level 0 free · 1 budget · 2 mid · 3 premium · 4 luxury (same scale as `venues.price_level`). DZD range when sourced |
| `hours` | `{text, opening_days, late_close}` | `text` is human text, often with a status suffix such as "(secondary)". `opening_days` ⊂ `mon…sun`. `late_close` = usually open past 23:00. All may be null |
| `reservations` | string/null | e.g. "recommended", "walk-in" |
| `entry_requirements` | string/null | Guide/permit/ID/age rules, effort (stairs, 4x4) |
| `dress_code` | string/null | |
| `alcohol` | enum | `serves, alcohol_free, unknown` (412 of 460 unknown) |
| `moments` | object of booleans | `view, sea, terrace, rooftop, garden, live_music, dj, dancing, historic, art, nature, kids, late_food, breakfast, walk, local_food, play, sunset, pool` (§12) |
| `aesthetic` | `{architecture, interior, view, landscape, lighting_evening, distinctiveness, photogenic, basis}` | Integers 0–3, or null when evidence can't support a score. 0 nothing notable · 1 pleasant · 2 clearly attractive · 3 a reason to go in itself. Missing on 91 records |
| `links` | `{website, instagram, facebook, tiktok, maps, booking}` | URLs or null (23 websites, 1 Instagram) |
| `images` | `[{url, page_url, source, rights, attribution, licence_url}]` | rights ∈ `cc0, cc-by, cc-by-sa, public_domain, official_gallery_permission_required, all_rights_reserved, unknown`. **No images were collected (0 records)** |
| `sources` | `[{id, url, title, type, accessed}]` ≥1 | type ∈ `official_site, official_social, government, tourism_board, publication, directory, review_platform, wiki, event_organiser, map_data, other`. `accessed` YYYY-MM-DD |
| `evidence` | `{field: {status, source_ids, note}}` | `existence` required. Other keys seen: location, category, atmosphere, suitable_for, season, time_of_day, price, hours, entry_requirements, alcohol, music_entertainment, aesthetic, dress_code, facilities, reservations, … (§5) |
| `verification` | `{last_verified, confidence, operating_status, needs_verification[]}` | confidence ∈ `high, medium, low`. operating_status ∈ `operating, seasonal, possibly_closed, unknown` |
| `notes` | string | Researcher notes |

Counts: 460 records (132 high, 229 medium, 99 low). 163 have no coordinates. 88 have hours text. 188 have a price level.

## 4. Combination record (`schemas/combination.schema.json`)

Required: `id, title, city, template_ids, suitable_for, stops, start_time, duration_minutes, budget, transport, hours_compatibility, why_it_works, confidence`.

| Field | Type | Meaning |
|---|---|---|
| `id` | `^combo-[a-z0-9-]+$` | |
| `title` / `title_fr` / `title_ar` | string (EN ≤70) | |
| `city` | slug | |
| `template_ids` | string[] ≥1 | Ids from `templates/occasions.json`. All resolve |
| `suitable_for` | string[] | Same vocabulary as places |
| `memorable_because`, `why_it_works` | string | Copy for the UI |
| `start_time` | string | `HH:MM`, or a rule such as `sunset-75min` |
| `best_days` | `mon…sun`[]/null | |
| `season` | enum[] | as places |
| `duration_minutes` | int 30–1440 | |
| `stops[]` | 2–5 items | `{order, place_id, role, dwell_minutes ≥10, travel_to_next, alternatives[]}` |
| `stops[].role` | enum | `opener, main, meal, dessert, sunset, nightcap, nightlife, activity, walk, culture, rest` |
| `stops[].travel_to_next` | object/null | `{mode: walk/taxi/car/tram/metro/cable_car/ferry/train, minutes, km, basis: computed_haversine/map_estimate/sourced/inference}`. null on the last stop |
| `stops[].alternatives` | place ids | Substitutes for the stop |
| `budget` | `{per_person_min_dzd, per_person_max_dzd, basis, note}` | basis ∈ `sourced, sourced_estimate, inference, unknown` |
| `transport` | string | Human note. Says when distances are straight-line between approximate pins |
| `hours_compatibility.status` | enum | `checked_against_published_hours, partly_checked, unchecked` |
| `weather_note`, `alternatives_note` | string | |
| `confidence` | enum | high 8 · medium 46 · low 14 |
| `needs_verification` | string[] | |

68 unique combinations, 201 stops. All place ids resolve. After ingest, 54 resolve fully to venue rows; 14 have at least one stop held in the review queue (see `summary.json` and integration-spec §2.4).

## 5. Provenance statuses (`evidence.*.status`)

| Status | Meaning | UI wording (rule R18) | Counts as "sourced" for price/hours |
|---|---|---|---|
| `verified` | Two independent sources agree, or an official source checked on the verification date | plain statement | yes |
| `official` | Published by the venue, hotel or organiser (site or official social) | plain, "per the venue" | yes |
| `secondary` | Third-party publication, directory or review platform | plain, with source on tap | yes |
| `estimate` | A sourced range (e.g. price band from reviews) | "around …" | `price_estimated = true` |
| `inference` | Researcher judgement from evidence | "likely …" | `price_estimated = true` |
| `unknown` | Not found | not shown | no |

A field with no evidence entry counts as unsourced. If a price level has no `evidence.price` entry, ingestion sets `price_estimated = true`.

Confidence, per `research-methodology.md`:
- `high`: an official source plus a second source, recent.
- `medium`: one reliable source, or recent secondary sources only.
- `low`: thin, old or conflicting evidence.

## 6. Event record (`schemas/event.schema.json`)

| Field | Type | Meaning |
|---|---|---|
| `id` | `^ev-[a-z0-9-]+$` | |
| `name`, `name_alt{fr,ar}` | | |
| `kind` | enum | `music_festival, film_festival, cultural_festival, religious_festival, food_festival, arts_festival, theatre_festival, fair, sports_event, themed_night, dj_night, live_music_series, market, other` |
| `recurrence` | `{pattern, typical_period, last_known_edition, next_known_dates}` | pattern ∈ `annual, biennial, monthly, weekly, seasonal, irregular, unknown`. Period and dates are free text |
| `city` | slug | Includes `national`, `batna`, `sidi-bel-abbes`, `bechar`, which have no place file |
| `venue_place_id` | place id/null | 17 set, all resolve |
| `venue_name`, `description`, `audience[]`, `price_note`, `organiser` | | `audience` is free text |
| `links` | object of URLs | Keys seen: filmfreeway, official_domain, official |
| `sources[]` | `{id, url, title, type, accessed}` | `type` is free here, e.g. state_press, press, official, blog, travel_guide |
| `evidence` | as places | |
| `verification` | `{last_verified, confidence, status, needs_verification}` | status ∈ `active, uncertain, discontinued` |

59 events (42 festivals + 17 nights). 2 are discontinued and skipped by ingest.

## 7. Templates, rules, exclusions

`templates/occasions.json → templates[]`:

| Field | Meaning |
|---|---|
| `id`, `group`, `title{en,fr,ar}`, `intent` | |
| `required_elements[]` | `{role, categories_any[] (primary_category values), optional, moments_any[]?}`. Slots the planner fills |
| `preferred_categories[]` / `excluded_categories[]` | primary_category values. Data issue: `friends-clubbing` excludes `family`, which is not a category, so the planner ignores it |
| `max_stops` | hard cap (R04) |
| `ideal_duration_minutes` | `{min, max}` |
| `budget` | `{price_level_min, price_level_max, note}` |
| `time_of_day` | `{start_window: [from, to], anchor?}`. Values are `HH:MM` or sun-relative (`sunset-60min`) |
| `weather` | `{sensitivity, rain_fallback}` |
| `alternatives[]` | template ids to offer when this one can't be filled |
| `quality_criteria[]` | `{field, op, value, weight, hard?, applies_to?}` or `{rule, value?, weight, hard?}`. Ops and rules are defined in integration-spec §3 |
| `audience` | `{alcohol: neutral/user_preference/…, min_age?, suitable_for[]?}` |
| extras | `safety_notes`, `design_notes`, `multi_day`, `weekend_days`, `timing_rule`, `trigger`, `policy_note`, `needs_hotel` |

`experience-rules.json → rules[]`: `{id, kind: hard/soft, rule (prose), fields[]}`.
`exclusions.json → exclusions[]`: `{id, when{audience_any | mode | always | city_in+months | period | template_group | primary_category}, exclude_primary_categories[], exclude_if[{field, equals | contains_any, and_primary_category_in?, and?}], reason}`. X08 uses `action: attach_notice` with `notice_en/fr/ar`.

## 8. Rankings (`rankings/top-picks.json`)

`collections[]`: `{id, title, scope (city slug | national | per_city_dynamic), criteria, evidence_strength (solid | moderate), count, items[]}`.
Item for a place: `{place_id, score 0–1, rank, reason, components{fit, aesthetic, aesthetic_basis (scored | derived_from_category_and_moments), confidence, evidence_depth}}`.
Exceptions:
- `best-weekend-destinations` ranks cities: `{city, score, high_confidence_sights, hotels_recorded, dining_recorded, anchor_place_ids[]}`.
- `best-places-tonight` has no items, only `candidate_place_ids[]`, and is computed at request time.

## 9. City slug → production `venues.city` / `events.city`

| Slug | Display value written | Already used in production? |
|---|---|---|
| algiers | Algiers | yes |
| oran | Oran | yes |
| constantine | Constantine | yes |
| annaba | Annaba | yes |
| bejaia | Béjaïa | yes |
| tizi-ouzou | Tizi Ouzou | yes |
| tipaza | Tipaza | yes |
| boumerdes | Boumerdès | yes |
| setif | Sétif | yes |
| tlemcen | Tlemcen | yes |
| ghardaia | Ghardaïa | yes |
| blida | Blida | new value: confirm |
| jijel | Jijel | new value: confirm |
| biskra | Biskra | new value: confirm |
| djanet | Djanet | new value: confirm |
| timimoun | Timimoun | new value: confirm |
| batna | Batna | events only, new value |
| sidi-bel-abbes | Sidi Bel Abbès | events only, new value |
| bechar | Béchar | events only, new value |
| national | null | national events: city left null |

Note: existing production rows often carry a commune or district as `city` (Staouéli, Dellys, Cherchell, Bounoura, Sidi M'Hamed, Alger Centre, …). Inserts use the wilaya-level display name above. Updates never change `city`. A future `commune` column, or mapping `neighbourhood` to a sub-district, is a product decision.

## 10. Category mapping

Production `venues.category` = research `purday_category`. Research assigns it per record, so one `primary_category` can map to several production categories. Observed pairs, with counts across all 460 records:

| primary_category | → production category (count) |
|---|---|
| nightclub, beach_club, cabaret | nightlife (11 / 4 / 1) |
| bar | nightlife 13, cafe 1 |
| lounge | nightlife 12, restaurant 2, cafe 1 |
| rooftop | nightlife 4, cafe 2, restaurant 1 |
| live_music | culture 5, nightlife 3, entertainment 1 |
| restaurant, fine_dining | restaurant (65 / 7) |
| cafe, tea_room, patisserie | cafe (10 / 1 / 3) |
| hotel | hotel 34 |
| spa | wellness 5 |
| garden | outdoor 11, travel 1 |
| viewpoint | outdoor 17, tourism 12, culture 3 |
| waterfront | tourism 8, outdoor 6 |
| beach, hiking | outdoor (27 / 10) |
| nature_park | outdoor 19, tourism 1 |
| adventure | outdoor 5, sports 3, tourism 3, entertainment 1 |
| heritage | culture 42, tourism 15, outdoor 2 |
| religious_site | culture 11, tourism 9 |
| museum, gallery, festival | culture (19 / 1 / 3) |
| theatre | culture 6, entertainment 1 |
| district | culture 4, outdoor 2, tourism 2, cafe 1, nightlife 1 |
| theme_park, gaming, bowling, karting, escape_room, cinema | entertainment |
| market, souk, shopping_mall, workshop | shopping |
| other | culture 1, entertainment 1 |

For existing rows the category is **never** changed automatically. 26 records disagree with the snapshot (e.g. heritage forts are `tourism` in production and `culture` in research). They appear as `suggest.category` with `merge_policy: suggest_only`.

Events `category` (provisional; uses the venue vocabulary because the production events vocabulary wasn't in the snapshot, so confirm before applying):
- music_festival → entertainment
- film, cultural, religious, food, arts and theatre festivals → culture
- fair, market → shopping
- sports_event → sports
- themed_night, dj_night, live_music_series → nightlife
- other → other

## 11. Tag mapping (research → production `tags[]`)

Every output tag is in the production vocabulary (`group, activity, sightseeing, food, dining, adventure, outdoor, nature, historic, culture, casual, chill, relax, cafe, fun, stay, comfort, shopping, drinks, party, nightlife, social, intense, art, sport, restaurant, family, thrill, wellness, escape-room`). The script asserts this. A venue gets the union of the tags from its primary_category, its true moments, `suitable_for`, `atmosphere` and `alcohol`, sorted. Existing rows get an `array_union` (nothing is removed).

| Source value | Tags |
|---|---|
| **primary_category** nightclub | nightlife, party, social |
| lounge | nightlife, chill, social |
| rooftop | chill, social, sightseeing |
| beach_club | nightlife, party, outdoor, social |
| bar | nightlife, drinks, social |
| live_music | nightlife, fun, social |
| cabaret | nightlife, party, dining |
| restaurant | food, dining, restaurant |
| fine_dining | food, dining, restaurant, comfort |
| cafe | cafe, chill, casual |
| tea_room | cafe, chill, relax |
| patisserie | cafe, food, casual |
| hotel | stay, comfort |
| garden | nature, outdoor, relax |
| viewpoint | sightseeing, outdoor |
| waterfront | sightseeing, outdoor, chill |
| beach | outdoor, nature, relax |
| museum | culture, sightseeing |
| gallery | art, culture |
| heritage, religious_site | historic, culture, sightseeing |
| market | shopping, food |
| souk | shopping, culture |
| adventure | adventure, activity, outdoor, thrill |
| hiking | adventure, activity, outdoor, nature |
| nature_park | nature, outdoor |
| theme_park | fun, family, thrill, activity |
| gaming | fun, activity, group |
| bowling | fun, activity, group, sport |
| karting | thrill, activity, sport, fun |
| escape_room | escape-room, activity, group, fun |
| cinema | fun, casual |
| theatre | culture, art |
| workshop | activity, art |
| spa | wellness, relax |
| shopping_mall | shopping |
| festival | fun, culture, social |
| district | sightseeing, culture |
| other | — |
| **moments** historic / nature / art | historic / nature / art |
| local_food, breakfast, late_food | food |
| kids | family |
| garden | nature |
| terrace, rooftop | chill |
| live_music | fun |
| dj | party, nightlife |
| dancing | party |
| walk, sea | outdoor |
| play | fun, activity |
| view, sunset | sightseeing |
| pool | relax |
| **suitable_for** families, young_children | family |
| friends | social |
| groups | group |
| birthdays | group, fun |
| teenagers | fun |
| tourists, photography | sightseeing |
| students | casual |
| couples, first_date, solo, seniors, business | — |
| **atmosphere** quiet, calm, silent | relax |
| relaxed | chill |
| lively | social |
| festive | fun, social |
| party | party |
| casual | casual |
| elegant | comfort |
| wild | adventure |
| **alcohol** serves | drinks |

`intense` is not produced: no research field supports it.

Event tags, by `kind`:
- music_festival → fun, social, culture
- film_festival → culture, art
- cultural_festival → culture, fun
- religious_festival → culture
- food_festival → food, fun
- arts_festival, theatre_festival → art, culture
- fair → shopping, culture
- sports_event → sport
- themed_night → nightlife, social, fun
- dj_night → nightlife, party, social
- live_music_series → nightlife, social, fun
- market → shopping

An event whose audience mentions families also gets `family`.

## 12. Moments mapping (research → `venues.moments`)

Research flags that already exist as production keys are written as `true`: historic, sea, nature, view, art, local_food, garden, terrace, breakfast, live_music, walk, kids, rooftop, play, late_food.

Each written flag gets a `why` entry `{"on": verification.last_verified, "from": sources[0].url, "field": flag}`. "from" is the record's first source as specified, not necessarily the source for that flag. The exact per-field source is in `venue_attributions` and `research_records.payload.evidence`.

The research-only flags `dj`, `dancing`, `sunset` and `pool` are **held back** (`ALLOW_NEW_MOMENT_KEYS = False` in `build_ingest.py`). They still feed tags, stay in `research_records.payload` for the planner, and are listed in `held_moment_flags` / insert `flags`.

The production keys `notable`, `kind` and `setting` have no research equivalent and are never written. `false` flags are never written; only one exists in the data.

## 13. Ingest outputs (`engineering/ingest/`)

All NDJSON lines are UTF-8 objects with sorted keys.

**venues_updates.ndjson** — one line per record with `existing_venue_id`:
`{venue_id, research_id, confidence, operating_status, last_verified, auto_apply, auto_apply_blockers[], held_moment_flags[], fields{col: {value, merge_policy, snapshot}}, suggest{col: {value, production_snapshot, merge_policy:"suggest_only"}}, merge_policy_legend}`

- Field columns: `description` (EN description), `hours` (`{"text","days","late_close"}`, only when research has text or days), `website`, `contact_instagram` (bare handle, no @, from `links.instagram`), `moments`, `tags`, `price_level` (only when research level is not null; carries `price_estimated`), `coordinates` (only for `precision = exact`, `fill_if_null_pair`).
- `snapshot`: `null` / `set` / `not_in_snapshot`, from the de-dup snapshot. `not_in_snapshot` means production must be checked at apply time.
- `auto_apply` is false for low confidence or possibly closed (12 rows).
- `suggest.coordinates` holds approximate or city-centre pins.

Merge policies:
- `fill_if_null`: `col = coalesce(col, value)`
- `array_union`: existing tags ∪ value, existing order kept
- `jsonb_flags_union_append_why`: true flags OR-ed in, existing true never cleared, `why[]` appended and de-duplicated on (field, from)
- `fill_if_null_pair`: lat/lng only when both are null, then recompute `location`
- `suggest_only`: never auto-applied

**venues_inserts.ndjson** — `{research_id, venue_id, confidence, operating_status, record_type, last_verified, needs_verification[], flags[], row{…}}`. `row` maps 1:1 to `public.venues` columns:

`id, name, description, category, address, city, latitude, longitude, market='DZ', tags, is_stub, price_level, hours, website, contact_instagram, moments, source='research:experience-intelligence', price_estimated, duration_days=1, is_featured=false, community_review_count=0, needs_review=true, last_curated_at='2026-12-31T00:00:00Z'`

- `is_stub` = no coordinates, or (medium confidence and fewer than 2 sources).
- `location` (geography) is not in the payload; compute `ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography` at upsert unless a trigger already does.
- `flags`: `no_coordinates`, `coordinates_approximate|city_centre`, `no_address`, `no_description`, `no_hours`, `city_display_name_new_to_production`, `held_moment_flags:…`.

**venues_review_queue.ndjson** — same shape as inserts plus `review_reasons[]`, `duplicate_suspects[{venue_id, name, city, why}]` and `source_urls[]`. Reasons:
- `confidence_low`
- `possibly_closed`
- `record_type_recurring_event_may_belong_in_events`
- `possible_duplicate_of_existing_venue` (same normalised name as a snapshot row; or within 50 m sharing a distinctive word; or within 300 m with name similarity ≥ 0.7)

**venue_attributions.ndjson** — `{venue_id, field, source, source_ref, licence, retrieved_at, credit, research_id}`. Mapping:
- `field`: the evidence key, renamed to the column it backs where one exists (price → price_level, links → website). Description basis sources → `description`. Sources cited by no evidence → `general`. Images → `image`.
- `source`: the source type.
- `source_ref`: the URL.
- `licence`: null except for images, which carry `rights`.
- `retrieved_at`: `accessed` + `T00:00:00Z`.
- `credit`: the source title.

`research_id` is an extra staging column. Rows exist only for venues in updates or inserts.

**events_candidates.ndjson** — `{research_id, source_file, confidence, verification_status, flags[], recurrence{}, venue_place_id, venue_name, needs_verification[], row{id, title, description, category, start_time:null, end_time:null, city, market:'DZ', tags, source_url, source_name, status:'draft', last_verified_at, venue_id, booking_url}}`.
- `source_url` is the most authoritative source (official → programme → state press → press → guide → blog).
- `venue_id` resolves through the place's existing_venue_id or uuid5, and is null when the place is in the review queue (`flags: venue_in_review_queue`).
- No research event has a confirmed start time, so `start_time` is always null. Dates in `recurrence.next_known_dates` are text for a reviewer.

**summary.json** — inputs, per-file counts and breakdowns, `skipped[]` (with reason) and `data_issues[]`.

## 14. New tables (proposed, `0001_experience_intelligence.sql`)

| Table | Key | Main columns |
|---|---|---|
| `experience_templates` | id | template_group, title_en, payload, version |
| `experience_rules` | id | source (experience-rules / exclusions), kind (hard / soft / exclusion / notice), apply_order, payload, version |
| `research_records` | research_id | venue_id → venues, record_type, city_slug, payload, confidence, last_verified |
| `experience_combinations` | id | city, city_display, title, template_ids[], themes[], payload, confidence, version |
| `combination_stops` | (combination_id, ord) | research_id → research_records, venue_id → venues (nullable), role, dwell_minutes, travel, alternatives[] |
| `curated_collections` | id | title, scope, criteria, evidence_strength, i18n, payload, version |
| `curated_collection_items` | (collection_id, rank) | research_id, venue_id, city, score, components, reason, payload |
| `venue_content_i18n` | (research_id, lang) | venue_id (unique with lang when not null), description, short_reason, basis_source_ids[] |

Every new table has RLS enabled, a public SELECT policy for `anon` and `authenticated`, and no write policies. The service role writes.
