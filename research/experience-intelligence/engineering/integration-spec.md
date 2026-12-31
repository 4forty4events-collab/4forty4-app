# Integration spec: experience intelligence in Purday

Status: handover draft, 2026-12-31. Nothing in this package has been applied to any database. The migration and seed are proposals, and the NDJSON files are staging inputs.
Read this file with `engineering/data-dictionary.md` (fields, enums, mappings) and `engineering/implementation-backlog.md` (tickets).

## 1. What the engine gets

| Layer | Source | Lands in |
|---|---|---|
| Venue facts (hours, description, website, moments, tags, price level) | `places/algeria/*.json`, `content/place-descriptions/*.json` | `public.venues` (fill-only enrichment and new rows) |
| Provenance per field | `evidence` + `sources` | `public.venue_attributions`, `research_records.payload` |
| Full research payload (aesthetic, atmosphere, suitable_for, time_of_day, season, entry rules, research-only moments) | places | `research_records` |
| Occasion templates, rules, exclusions | `templates/*.json` | `experience_templates`, `experience_rules` |
| Curated combinations | `combinations/cities/*.json` | `experience_combinations`, `combination_stops` |
| Ranked collections + copy | `rankings/top-picks.json`, `content/collection-descriptions.json` | `curated_collections`, `curated_collection_items` |
| EN/FR/AR place text | `content/place-descriptions/*.json` | `venue_content_i18n` |
| Festivals and recurring nights | `events/festivals.json`, `nightlife/recurring-events.json` | `public.events` (status `draft`) |

## 2. Ingestion: staging, then review, then upsert

### 2.1 Order

1. **Validate the package:** `python3 -I tools/validate_all.py` must report `errors 0`.
2. **Build:** run `python3 -I tools/build_ingest.py`, then `python3 -I tools/build_seed_sql.py`. Both are deterministic, so diff the outputs against the last run and review only what changed.
3. **Branch first.** Apply `engineering/migrations/0001_experience_intelligence.sql` on a Supabase branch or local stack. It creates only new tables.
4. **Staging.** Load each NDJSON file into a `staging` schema that the client roles can't read, for example `staging.venue_updates(line jsonb)` and `staging.venue_inserts(line jsonb)`. Then run read-only diff queries against `public.venues`:
   - How many `fill_if_null` fields would actually change? (production value is null)
   - Which fields would be no-ops? (production already has a value)
   - Which `snapshot: "set"` fields disagree with production?
5. **Review** (ticket P0-1). A human works through:
   - `venues_review_queue.ndjson`: 111 records. 87 are low confidence, 23 are suspected duplicates, 6 are possibly closed and 4 are event-like. One record can have several reasons.
   - every `suggest.*` entry in `venues_updates.ndjson`: 26 category disagreements and 108 approximate-pin coordinate suggestions.
   - the 12 updates with `auto_apply: false`.
   - the events candidates.

   Decisions are recorded in the research files, not in SQL:
   - **duplicate confirmed:** set `existing_venue_id` on the place record. It becomes an update on the next build.
   - **record verified:** raise `verification.confidence` with a source.
   - **not a place:** move the record to `events/`.

   Then rebuild. Because ids are deterministic, a rebuild never creates a second row.
6. **Upsert, in one transaction per batch, using the service role:**
   1. **Inserts:** `insert into public.venues (...) select ... from staging ... on conflict (id) do nothing`. Set `location = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography` when lat/lng are present, unless a trigger already does this. Rows keep `needs_review = true` and `source = 'research:experience-intelligence'`.
   2. **Updates** with `auto_apply = true`, using the merge policies in §2.2.
   3. **`venue_attributions`:** insert where no row with the same (venue_id, field, source_ref) exists. That table has no natural key in the snapshot, so dedupe in the query.
   4. **Seed:** run `engineering/ingest/seed_experience.sql`. It is idempotent, and its venue_id values are null-safe lookups. Run it after step 6.1 so new venues resolve; re-running it later fills any venue_id still null.
   5. **Events:** insert `events_candidates` rows as `status = 'draft'`. Never publish automatically (P1-11).
7. **Verify.** Row counts must match `summary.json`. Spot-check 10 updated venues in the app. Check `get_advisors` for RLS warnings.
8. **Roll back** using `source = 'research:experience-intelligence'` and `last_curated_at = '2026-12-31T00:00:00Z'` for inserts. Updates are fill-only, so log the pre-image of every touched column (`staging.venue_update_log(venue_id, column, old, new)`) before applying.

### 2.2 Merge policy (existing venues)

| Field | Policy | SQL shape |
|---|---|---|
| name, category, city, address | **never** auto-written. Category arrives only as `suggest_only` | — |
| latitude/longitude | `fill_if_null_pair` only for `precision = exact`; approximate pins are `suggest_only` | `where latitude is null and longitude is null`, then recompute `location` |
| description | `fill_if_null` (EN text; FR/AR go to `venue_content_i18n`) | `description = coalesce(description, $v)` |
| hours | `fill_if_null`, as `{"text","days","late_close"}`. If production hours are Google-shaped, keep them and store research hours only in `research_records` | `hours = coalesce(hours, $v::jsonb)` |
| website, contact_instagram | `fill_if_null` (Instagram as a bare handle) | coalesce |
| price_level | `fill_if_null` | coalesce. Don't touch `price_estimated` on existing rows unless `price_level` was null |
| tags | `array_union`; nothing is removed | `tags = (select array_agg(distinct t order by t) from unnest(tags \|\| $v) t)`. Or keep the existing order and append the new tags |
| moments | `jsonb_flags_union_append_why`. Research `true` flags are OR-ed in; an existing `true` is never cleared; `why[]` is appended and deduped on (field, from) | `moments = coalesce(moments,'{}') \|\| $flags \|\| jsonb_build_object('why', coalesce(moments->'why','[]') \|\| $why_new)` |
| last_curated_at | set to the research date only when a field actually changed | — |

Records with `confidence = low` or `operating_status = possibly_closed` never auto-apply. Show them in the review UI.

### 2.3 New venues

Inserts go only to high/medium confidence records with no duplicate suspicion, which is 219 rows.
- `is_stub = true` when coordinates are missing, or when confidence is medium with fewer than 2 sources (112 rows). Stubs can be browsed and saved but are never auto-planned (§5).
- `needs_review = true` on all inserts. Clear it per venue after a spot check, or in bulk for `confidence = high and not is_stub`.

### 2.4 Things that block resolution

- **Combination stops held in review.** 14 combinations have a stop whose place sits in the review queue, mostly suspected duplicates. For example, Tiddis, the Royal Mausoleum, Kefrida and Beni Add caves look like existing rows. Until those are resolved, `combination_stops.venue_id` is null for those stops, and the app must hide those combinations (§9).
- **Collection items in review.** 27 of 353 collection items point to review-queue places. Show those items only when `venue_id` is not null.

## 3. Evaluating a template

A template (`experience_templates.payload`) is a constraint set. The planner fills its slots with candidates, where a candidate is a venue joined to its research record. Field paths in criteria (`verification.confidence`, `moments.dj`, `aesthetic.view`, `hours.late_close`, …) resolve against `research_records.payload` first, then fall back to the venue row:
- `moments.*` → `venues.moments`
- `price.level` → `venues.price_level`
- `hours.*` → `venues.hours`

A venue with no research record has:
- `verification.confidence = 'medium'` when `needs_review = false`, else `'low'`
- `operating_status = 'unknown'`
- every other research field null

### 3.1 Template fields

- **`required_elements[]`** is an ordered list of slots: `{role, categories_any, optional, moments_any?}`.
  - A candidate fits a slot when its `primary_category ∈ categories_any`. For venues without research, map `venues.category` back to `primary_category` using data-dictionary §10 and treat the result as a weak match (score × 0.7).
  - When `moments_any` is present, at least one listed flag must be true.
  - A non-optional slot must be filled or the plan fails. Optional slots are filled only if the plan still meets `max_stops`, the duration and the hard rules.
- **`preferred_categories`** add a soft bonus: +1 × the slot's fit weight.
- **`excluded_categories`** are a hard filter on every stop. Values that aren't valid categories are ignored and logged (for example `family` in friends-clubbing).
- **`max_stops`** is a hard cap (R04).
- **`ideal_duration_minutes`**: the plan's total length (dwell + travel + buffers) must fall within {min, max}. Outside the range is a soft penalty, and outside ×1.5 is rejected.
- **`budget.price_level_min/max`** is a soft fit per stop. A null price level is neutral, and the plan budget is shown as "from X" or "unknown" (R14).
- **`time_of_day.start_window`** is the allowed start range. `anchor` values such as `sunset-45min` or `sunrise or sunset-120min` are computed from the date and the anchor stop's coordinates (R08). If the anchor stop has no coordinates, use the city's centre coordinates and label the time approximate.
- **`weather`**: `sensitivity` scales the penalty for outdoor stops, and `rain_fallback` is shown and applied by swapping slots when R09 triggers.
- **`alternatives`** are the templates to try next when this one yields no plan.
- **`audience`**:
  - `alcohol: neutral` means bars are shown only if the template allows them; `alcohol: user_preference` follows the user's setting (R12).
  - `min_age` applies R13.
  - `suitable_for` is a soft fit.
- **Extras:**
  - `multi_day` and `weekend_days` mean a plan per day.
  - `needs_hotel` adds a `hotel` stay slot.
  - `trigger` gives an auto-suggest condition (rainy day).
  - `policy_note`, `safety_notes` and `design_notes` are surfaced to users or editors, never parsed.

### 3.2 `quality_criteria`

Each criterion is either field-based `{field, op, value, weight, hard?, applies_to?}` or rule-based `{rule, value?, weight, hard?}`.

- **Hard** (`hard: true`): failing removes the candidate (stop-level) or the plan (plan-level). Weight is still added to the score when passed.
- **Soft**: score contribution = weight × pass, where pass is 0 or 1. Rules that measure a distance give partial credit; see each rule.
- **`applies_to`**: `last_stop`, or a role name such as `meal`. The criterion is evaluated only on that stop. Otherwise it is evaluated on every stop, and the plan value is the share of stops that pass.
- **Null values**:
  - A soft criterion on a null value scores 0.
  - A hard criterion on a null value fails, with one exception. `price.level` on a `natural_site`, `district` or `heritage_site` with no `entry_requirements` counts as "unknown, allowed" and is labelled "price unconfirmed".

**Field operators:**

| op | Semantics |
|---|---|
| `>=`, `<=` | Numeric comparison. Null fails |
| `==` | Equality. For `moments.*` a missing key is `false`. Booleans compare strictly |
| `in` | Field value ∈ value list |
| `contains_any` | Array field (`atmosphere`, `suitable_for`, `secondary_categories`): intersection with value ≠ ∅. String field: case-insensitive substring match with any value |
| `not_contains` | String field (e.g. `entry_requirements`) contains none of the values (case-insensitive). Null passes |
| `not_null` | Value is not null and not an empty string or array |
| `is_null_or_walk_in` | `reservations` is null, or matches `/walk[- ]?in\|no (booking\|reservation)\|not required/i` |
| `surface_to_user` | Never filters or scores (weight 0). Copy the field onto the plan card when it is not null (entry rules, dress code) |

**Rules:**

| rule | Level | Semantics |
|---|---|---|
| `all_stops_open_during_slot` | plan, usually hard | For every stop, the interval [arrival, arrival + dwell] lies within a published opening interval for that weekday (R03). Hours come from the research `hours.text` parsed by the hours parser (P1-5), else from `venues.hours`. If hours are unknown, the stop is allowed only when `record_type ∈ {natural_site, district}`, `primary_category ∈ {viewpoint, waterfront}`, or the slot is optional, and it is labelled "hours unconfirmed". Intervals that cross midnight (e.g. 22:00–01:30) belong to the opening day |
| `open_now` | plan, hard | Same check with arrival = now + travel from the user, for the first stop. Later stops use their computed arrival |
| `max_leg_km` (value) | plan, soft | Each leg's road km = haversine × 1.35 (R05). Pass when every leg ≤ value. Partial credit = share of legs within value. Legs over 20 km also need role `activity` or `sunset` |
| `max_travel_minutes_from_user` (value) | plan, hard | Travel from the user's location to stop 1 ≤ value, estimated with R06 speeds. No user location means the rule is skipped and the plan is labelled |
| `end_before` (value `HH:MM`) | plan, hard | Plan end (last arrival + dwell) ≤ value, local time |
| `total_travel_minutes_max` (value) | plan, soft | Σ leg minutes ≤ value. Partial credit = min(1, value / Σ) |
| `aesthetic_score_min` (value) | stop, hard | Sum of the stop's non-null aesthetic sub-scores (7 dimensions, 0–21) ≥ value. Only 22 of 460 records reach 10, so lifestyle-aesthetic plans draw on a small pool. Product may prefer a plan-level average; flagged in the backlog |
| `prefer_transit_or_walk` | plan, soft | Share of legs that are walk (≤ 1.2 km), tram, metro, cable_car or train. Taxi legs score 0.3 |

### 3.3 Score

For each candidate plan:

```
plan_score = Σ_soft (weight × pass) / Σ_soft weight          // 0–1, hard criteria already enforced
           × 0.6
           + 0.2 × mean(stop_confidence)                      // high 1, medium 0.7 (low never in auto plans)
           + 0.1 × mean(stop_evidence_depth)                  // as build_derived.evidence_depth
           + 0.1 × mean(slot_fit)                             // preferred category, audience, budget fit
           − rule penalties (R05 long legs, R07 meal clash, R15 repeated category, R16 energy curve)
```

Keep the weights in config so product can tune them without a deploy.

## 4. Order for rules and exclusions

`experience_rules.apply_order` encodes this order. Exclusions are 10–17 and rules are 100–118.

1. **Context exclusions** (`templates/exclusions.json`), as candidate filters:
   - X01 family mode, X02 young children and seniors, X03 auto-plan confidence, X04 out of season, X05 Sahara summer, X06 Ramadan, X07 romantic noise.
   - The `when` conditions are evaluated against the request context: audience, mode, date, city, template group and Ramadan period.
   - X08 is a **notice**. It attaches its `notice_*` text to religious-site stops and never filters.
2. **Hard global rules** filter candidates:
   - R01 low confidence (applied to auto-plans only; browse lists show low-confidence venues with a badge)
   - R02 operating status and season
   - R12 alcohol preference, R13 age, R17 permits
   - R19 existing venue merge (every stop resolves to a `venues.id`)
3. **Template filters:** `excluded_categories`, then hard `quality_criteria` at stop level.
4. **Slot filling and sequencing** (§5). Then hard plan rules apply: R03 hours, R04 max stops, R08 sunset anchor, R10 Ramadan timing, plus template hard rules such as `all_stops_open_during_slot`, `end_before` and `open_now`.
5. **Scoring:** soft template criteria, then soft global rules as penalties (R05, R06 buffers, R07, R09 weather swaps, R11 Friday prayer, R14 budget display, R15 diversity, R16 energy curve).
6. **Display:** R18 provenance wording.

## 5. Planner algorithm (v1)

```
plan(request):
  # request: city or user_location, date, start_time | "now", template_id, audience, prefs
  #          (alcohol_preference, family_mode, age), mode = auto_plan
  T  = experience_templates[template_id]
  ctx = build_context(request)            # weekday, is_ramadan, sunset/sunrise at city centre, weather forecast

  # 1. Candidate retrieval (PostGIS)
  centre = request.user_location or city_centre(request.city)
  radius = 15 km urban, 60 km if T has an excursion slot (role activity/sunset) or city is Sahara
  C = SELECT v.*, rr.payload AS research
      FROM venues v LEFT JOIN research_records rr ON rr.venue_id = v.id
      WHERE v.market = 'DZ' AND v.location IS NOT NULL
        AND ST_DWithin(v.location, ST_MakePoint(lng, lat)::geography, radius_m)
        AND NOT v.is_stub
        AND v.category = ANY(production categories reachable from T.required_elements)   # data-dictionary §10
  C = apply_exclusions(C, ctx, T)                   # §4 step 1
  C = apply_hard_global_rules(C, ctx)               # §4 step 2
  C = [c for c in C if c.primary_category not in T.excluded_categories
                    and all(hard stop-level criteria pass)]

  # 2. Slot filling by role
  slots = T.required_elements
  for slot in slots:
      slot.pool = top_k(c for c in C if fits(c, slot), key = stop_score(c, slot, T), k = 8)
  if any(not slot.optional and not slot.pool for slot in slots): return try_alternatives(T)

  # 3. Sequencing (beam search, width 20)
  beams = [[]]
  for slot in slots (template order; sunset slot pinned to anchor time):
      new = []
      for b in beams:
          for c in slot.pool (+ skip if slot.optional):
              if c in b or violates R15 diversity: continue
              leg = estimate_travel(b.last, c, at = b.end_time)   # haversine×1.35; R06 speeds; +10 min buffer
              arrival = b.end_time + leg.minutes (or start_time for first stop / anchor time)
              if not open_during(c, arrival, slot.dwell): continue       # R03, hours parser
              new.append(b + stop(c, slot.role, arrival, slot.dwell, leg))
      beams = top(new, 20, key = partial_score)
  plans = [b for b in beams if len(b) <= T.max_stops and duration_ok(b, T) and hard_plan_rules_ok(b, T, ctx)]

  # 4. Scoring + alternatives
  plans.sort(key = plan_score, reverse = True)
  best = plans[0]
  for each stop in best: stop.alternatives = next 2 of slot.pool that keep the plan valid when swapped in
  attach(best, budget = R14(best), notices = X08 + surface_to_user fields + 'hours unconfirmed' labels,
         provenance = per-stop confidence + field statuses)
  return best, plans[1:3]                          # primary + up to two alternative plans

dwell defaults when the template gives none:
  meal 90, cafe/dessert 45, culture/museum 75, walk 45, viewpoint/sunset 45, nightlife 150, activity 120
```

Curated combinations come before generated plans. When a request matches a curated combination's `template_ids`, city and season, and all its stops resolve and pass today's hours, weather and Ramadan checks, return the curated combination first, with its own `why_it_works` copy. Generated plans fill in when it doesn't.

Travel estimate (v1):
- `minutes = road_km / speed × 60 + 10`. Speeds: taxi 20 km/h at peak (17:00–19:30) in Algiers, Oran and Constantine, 30 km/h otherwise; walking 4.5 km/h.
- Walking is preferred under 1.2 km.
- Use the combination's sourced travel mode where one exists (cable car, tram).
- Later: a routing API, for which the backlog has no ticket yet.

## 6. Collections

- **Ranking:** follow `rankings/ranking-methodology.md` (referenced by `top-picks.json`; **missing from the package at handover, so ask the central team for it**). The score shape already in the data is:
  - `score = fit × w1 + aesthetic × w2 + confidence × w3 + evidence_depth × w4`, with components stored per item (`curated_collection_items.components`).
  - Reproduce it with `tools/build_derived.py`, which is the reference implementation.
- **Static collections:** served from `curated_collections` + items, filtered to `venue_id is not null`, ordered by `rank`. Title and intro come from `curated_collections.i18n[lang]`, falling back to `title`.
- **`best-places-tonight`** (`scope = per_city_dynamic`) is computed per request from `payload.candidate_place_ids`:
  - Keep places open between now + 30 min and now + 3 h in the user's city.
  - `fit = 0.6 + 0.2 × late_close + 0.2 × (live_music or dj)`, with the same score formula.
  - Add tonight's events.
- **`best-weekend-destinations`:** items are cities, so render them as destination cards linked to the city's `top-picks-{city}` collection.
- **Re-rank** whenever research is rebuilt. Ranks are deterministic for the same input.

## 7. Provenance and confidence in the UI

- **Confidence badge per venue:**
  - high: no badge, or a subtle "verified" tick.
  - medium: none.
  - low: "Check before you go", shown in browse only and never in auto-plans.
  - `is_stub`: "Details coming".
  - `needs_review = true` venues are visible only to staff until reviewed (product decision; the default proposed here).
- **Field wording** (R18):
  - verified, official, secondary: plain statements.
  - estimate: "around …".
  - inference: "likely …".
  - unknown: hidden.
  - Hours with a "(secondary)" suffix display without the suffix, but tapping "i" shows "Hours from {credit}, checked {date}".
- **Source sheet:** tapping "Sources" lists `venue_attributions` for the venue, grouped by field. Each entry shows the credit and domain and links to `source_ref`. Show the licence line for images.
- **Combinations:**
  - Show `hours_compatibility.status`. When it isn't `checked_against_published_hours`, show "Opening hours partly confirmed".
  - Show `budget.basis`: unknown → "Budget unknown"; inference → "Rough budget".
- **Travel:** label straight-line estimates as "≈ 14 min by taxi".
- Never show a figure the data doesn't have (R14).

## 8. Refresh and re-verification

| Class | Determined by | Re-verify every | Job |
|---|---|---|---|
| Nightlife | primary_category ∈ nightclub, bar, lounge, cabaret, beach_club, live_music, rooftop; or purday_category nightlife; and all recurring nights | **60 days** | nightly job selects `research_records` where `last_verified < now() − interval '60 days'` |
| Restaurants and cafés | restaurant, fine_dining, cafe, tea_room, patisserie; and hotel dining | **120 days** | same |
| Heritage and nature | heritage, religious_site, museum, viewpoint, natural_site, district | **365 days** | same |
| Everything else | — | 180 days | same |
| Seasonal venues | operating_status seasonal | before each season opens (1 June) | calendar job |
| Festivals | annual events | 60 days before `typical_period` | calendar job |

Records that become overdue are not deleted:
- They drop one confidence step for auto-planning (high → medium, medium → excluded).
- They appear in a re-verification queue (P1-12).
- When a fresh check fails, set `operating_status = possibly_closed` → R02 excludes them.

`venues.last_curated_at` and `research_records.last_verified` are updated on each confirmed check.

## 9. Surfacing in the app

- **Home and Explore:** collection rails. Pick per city (`top-picks-{city}`, `best-nightlife-{city}`) and national rails (`best-sunset`, `best-romantic`, `best-affordable`, `best-family`). Tonight rail: `best-places-tonight` plus draft-approved events.
- **Plan a moment:** the occasion picker lists the 7 template groups → templates (title in the user's language). The result shows the curated combination first, or a generated plan, plus up to 2 alternatives. Each stop has a swap button that uses the stop's `alternatives`.
- **Combination detail:**
  - Title in `title_{lang}`, `memorable_because`, `why_it_works`, the stops on a map, travel legs, budget with basis, weather note, needs-verification note (staff only).
  - Save or start a trip; every stop is a `venues` row (R19), so saves and reviews attach normally.
- **Venue page:** description from `venue_content_i18n[lang]`, falling back to `venues.description`. Short reason as subtitle. Moments chips. Provenance sheet. "Part of: {combinations}" links.
- **Hide combinations** with any stop where `venue_id is null`, combinations with confidence `low`, and combinations whose season excludes today.
- **Modes:**
  - Family mode applies X01 and X02.
  - Ramadan mode (P2-14) applies R10 and X06, shifts start windows to iftar, and adds sahra slots.
  - The alcohol preference applies R12.

## 10. What is not done

- **Nothing has been applied or run against a database.** The migration, seed and upsert SQL are untested on Postgres. They were checked only statically: balanced quotes and parentheses, and every jsonb literal parses.
- **De-duplication was checked only against the 2,903-row snapshot** in `engineering/existing-catalogue/`, not against all 4,113 production rows. The Algiers dining and leisure snapshots have no coordinates, so only name matching ran there.
- **The current production values of description, hours, moments, tags and price_level are unknown** to the build. That is why the updates are fill-only and the staging diff in §2.1 step 4 is mandatory.
- **No hours parser exists yet.** `hours.text` is free text, often with status suffixes, split shifts and times past midnight.
- **The production format of `venues.hours`, `contact_instagram`, `events.category` and `tags` order** was not visible. These choices are proposals: hours as `{"text","days","late_close"}`, Instagram as a bare handle, events category in the venue vocabulary.
- **No images.** Research collected no licensed images, so `cover_image_url` and `image_urls` stay null for inserts. Image sourcing is P2-13.
- **Research-only moments** (`dj`, `dancing`, `sunset`, `pool`) are not written to `venues.moments`. Product must decide whether to add them as keys.
- **The reservations field holds phone numbers** for a few venues. These are not mapped to `contact_phone` or `contact_whatsapp` because the request didn't cover it.
- **Price DZD ranges** (`min_dzd`/`max_dzd`, 58 records) are not mapped to `price_per_person`/`price_max`, because `price_type` semantics are unknown.
- **Events have no confirmed start times.** All are drafts with `start_time` null. Organisers (`events/organisers.json`) are not ingested.
- **`rankings/ranking-methodology.md` is missing.** `friends-clubbing` lists `family` as an excluded category, which is invalid.
- **`aesthetic_score_min` semantics** (per stop vs plan average) and the score weights in §3.3 need product sign-off.
- **No routing API.** Travel times are haversine estimates.
