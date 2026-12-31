# Implementation backlog: experience intelligence

Status: proposed, 2026-12-31. Priorities:
- **P0**: needed before any research data reaches production.
- **P1**: the first user-visible release.
- **P2**: follow-ups.

Counts come from `engineering/ingest/summary.json`. Semantics are in `engineering/integration-spec.md` (spec) and `engineering/data-dictionary.md` (dict).

---

## P0 — before any data lands

### P0-1 Review queue UI
- **Goal:** Let a curator resolve every record that should not auto-apply.
- **What it covers:**
  - 111 review-queue records: 87 low confidence, 23 suspected duplicates, 6 possibly closed, 4 event-like.
  - 26 category suggestions.
  - 108 coordinate suggestions.
  - 12 blocked updates.
  - 57 event drafts.
- **Files / areas:**
  - New internal admin screen; reads `staging.*` (loaded from `engineering/ingest/*.ndjson`).
  - Writes decisions back to `places/algeria/{city}.json`:
    - set `existing_venue_id` when a duplicate is confirmed;
    - raise `verification.confidence` with a new source;
    - move event-like records to `events/`.
  - Re-runs `tools/build_ingest.py`.
- **Acceptance criteria:**
  - Each item shows the name, city, reasons, duplicate suspects (with a map pin and the production row side by side), sources, `needs_verification` and the proposed row.
  - Actions: merge into an existing venue, approve insert, reject (with a reason), defer.
  - Decisions are stored as research-file changes, plus a decision log (who, when, why).
  - A rebuild after the decisions produces no duplicate ids and moves merged records into `venues_updates.ndjson`.
  - Category and coordinate suggestions can be accepted one by one. Nothing is applied in bulk without a confirmation step.

### P0-2 Ingest dry-run
- **Goal:** Know exactly what would change in `public.venues` before writing anything.
- **Files:**
  - New `tools/` or edge-function loader for the `staging` schema: `staging.venue_updates`, `staging.venue_inserts`, `staging.venue_attributions`, `staging.events_candidates` (one jsonb column per line).
  - Diff queries.
  - Reads `engineering/ingest/*.ndjson`.
- **Acceptance criteria:**
  - Runs on a Supabase branch.
  - Outputs per column:
    - the number of `fill_if_null` changes that would really write (production null) versus no-ops;
    - tag additions per venue;
    - moments keys added.
  - Lists every `snapshot: "set"` field that disagrees with production.
  - Re-checks the 219 inserts for duplicates against **all** production venues (name similarity plus 300 m), not only the snapshot, and moves any hit to review.
  - The report is saved as an artifact. A second run on unchanged input gives an identical report.

### P0-3 Apply migration 0001
- **Goal:** Create the experience tables.
- **File:** `engineering/migrations/0001_experience_intelligence.sql`.
- **Acceptance criteria:**
  - Applied first on a branch.
  - `get_advisors` shows no RLS or security warnings for the 8 new tables.
  - `anon` and `authenticated` can SELECT and cannot INSERT, UPDATE or DELETE (tested with both keys).
  - The FKs to `public.venues(id)` resolve.
  - The migration re-runs cleanly (`if not exists`, `drop policy if exists`).
  - Promoted to production only after sign-off. It is recorded in the project's migration history under its own name.

### P0-4 Upsert venues, attributions and seed
- **Goal:** Land the reviewed data.
- **Files:**
  - `engineering/ingest/venues_inserts.ndjson`
  - `venues_updates.ndjson`
  - `venue_attributions.ndjson`
  - `seed_experience.sql`
  - A new apply script, run as the service role.
- **Acceptance criteria:**
  - Follows the order in spec §2.1 step 6.
  - Inserts set `location` from lat/lng.
  - Updates follow the merge policies (spec §2.2), with a pre-image log per touched column.
  - Attributions are deduped on (venue_id, field, source_ref).
  - Final counts equal `summary.json`, adjusted by the review decisions.
  - Rollback, tested on the branch: deleting by `source = 'research:experience-intelligence'` and restoring the pre-images returns the original state.
  - The seed is re-run after the inserts. `combination_stops.venue_id` is null only for stops whose place is still in review.

---

## P1 — first release

### P1-5 Hours parser and opening-slot check
- **Goal:** Turn `hours.text` and `venues.hours` into weekly intervals.
- **Files:** new `planner/hours.ts` (or SQL function); tests from all 88 research hours strings.
- **Acceptance criteria:**
  - Parses:
    - day ranges: `Daily`, `Mon–Sat`, `Sat–Thu`, `Sun–Wed`;
    - closed days;
    - split shifts: `12:00–14:30 and 19:00–22:30`;
    - times past midnight: `22:00–01:30`;
    - `Open 24 hours`;
    - `from 12:00` (open-ended, flagged).
  - Strips status suffixes such as `(secondary)` and `(directory)`.
  - Anything it can't parse returns `unknown`, never a guess.
  - `open_during(venue, start, minutes)` returns open / closed / unknown.
  - At least 90% of the 88 strings parse. The rest are listed in the test output.

### P1-6 Planner v1
- **Goal:** Generate plans from templates (spec §3–§5) with curated combinations first.
- **Files:**
  - New planner service or RPC.
  - Reads `experience_templates`, `experience_rules`, `research_records`, `venues`, `experience_combinations`, `combination_stops`.
- **Acceptance criteria:**
  - Candidate retrieval uses `ST_DWithin` on `venues.location`.
  - Applies exclusions → hard rules → template filters → slot filling → sequencing → scoring, in that order.
  - Every operator and rule in spec §3.2 is implemented, with a unit test each.
  - Low-confidence venues, `is_stub` venues and venues still `needs_review` never appear in auto-plans.
  - Returns a primary plan plus up to 2 alternatives, with per-stop alternatives, the budget per R14, labels ("hours unconfirmed", "price unconfirmed") and notices (X08, entry requirements).
  - For each of the 41 templates in Algiers and Oran, the planner returns a valid plan or a documented reason why not.
  - p95 latency is under 800 ms for a city request.

### P1-7 Collections endpoint
- **Goal:** Serve curated collections and the dynamic "tonight" list.
- **Files:** new RPC or edge function `get_collections(city, lang)` and `get_collection(id, lang)`; reads `curated_collections` and `curated_collection_items`.
- **Acceptance criteria:**
  - Items with a null `venue_id` are filtered out. Items are ordered by rank.
  - Title and intro come from `i18n[lang]`, falling back to EN.
  - `best-places-tonight` is computed per request (spec §6) and includes tonight's approved events.
  - `best-weekend-destinations` returns city cards.
  - Ranking follows `rankings/ranking-methodology.md`. That file is **missing from the package**: obtain it before sign-off.
  - Cached for 15 minutes, except the tonight list.

### P1-8 i18n content
- **Goal:** Show FR/AR/EN descriptions and short reasons.
- **Files:**
  - `venue_content_i18n`, seeded with 1,083 rows for 361 places.
  - Venue page and card components.
- **Acceptance criteria:**
  - The UI picks text by app language, falling back to EN, then to `venues.description`.
  - Arabic renders RTL.
  - `short_reason` is used as the card subtitle.
  - Text that mentions opening hours is flagged for re-check whenever hours change (simple diff job). Several descriptions quote hours.
  - A native speaker spot-checks 20 FR and 20 AR texts before launch.

### P1-9 Provenance badges
- **Goal:** Show confidence and the source behind facts (spec §7).
- **Files:** venue page, plan card, combination detail; reads `venue_attributions` and `research_records`.
- **Acceptance criteria:**
  - Confidence badge: low → "Check before you go"; stub → "Details coming".
  - R18 wording: "around" for estimate, "likely" for inference, unknown fields hidden.
  - A "Sources" sheet lists the credit, domain and checked date per field.
  - Combination detail shows the hours-compatibility and budget-basis labels.
  - No figure appears that the data lacks.
  - Accessibility: badges have text labels.

### P1-10 Nightlife confidence gating
- **Goal:** Keep thin nightlife data out of recommendations.
- **Files:** planner config, collections endpoint, nightlife screens.
- **Acceptance criteria:**
  - Nightlife venues (primary_category nightclub, bar, lounge, cabaret, beach_club, live_music, rooftop) and recurring nights appear in auto-plans and "tonight" only when all of these hold:
    - confidence is high/medium;
    - `operating_status` is operating, or seasonal and in season;
    - `last_verified` is within 60 days.
  - Low-confidence ones are browse-only with "call ahead".
  - 12 of 17 recurring nights are low confidence, so they stay hidden until verified.
  - Respects R12 (alcohol preference) and R13 (18+).
  - An age or family-mode user never sees nightclub, bar or cabaret stops.

### P1-11 Events linking
- **Goal:** Land festival and recurring-night drafts and connect them to venues.
- **Files:** `engineering/ingest/events_candidates.ndjson` (57 drafts, 14 already linked to a venue), `public.events`, admin review in P0-1.
- **Acceptance criteria:**
  - Inserted with `status = 'draft'`. Nothing is published without a curator setting dates, because no research event has a confirmed `start_time`.
  - `venue_id` is linked where resolved; drafts flagged `venue_in_review_queue` are re-linked after P0-1.
  - Production `events.category` values are confirmed (the mapping is provisional).
  - City display names are added for Batna, Sidi Bel Abbès and Béchar, or the events are excluded.
  - National events with a null city appear under a "Nationwide" filter.
  - Events show on the venue page and in the tonight list once published.

### P1-12 Re-verification jobs
- **Goal:** Keep data fresh (spec §8).
- **Files:** scheduled job (pg_cron or an edge function); a `re_verification_queue` view over `research_records`; curator screen (extends P0-1).
- **Acceptance criteria:**
  - Cadence: nightlife every 60 days, restaurants and cafés every 120, heritage and nature every 365, the rest every 180. Seasonal venues on 1 June; festivals 60 days before their typical period.
  - Overdue records drop one confidence step for auto-planning, without deleting anything.
  - A failed check sets `operating_status = possibly_closed`.
  - A successful check updates `research_records.last_verified` and `venues.last_curated_at`.
  - The queue view is sorted by user-facing exposure: in collections or combinations first.

---

## P2 — follow-ups

### P2-13 Image licensing via the existing `google_photo_config`
- **Goal:** Give the 219 new venues and the enriched ones images without breaking licences.
- **Files:**
  - The existing `google_photo_config` pipeline (confirm its table or config shape; it isn't in this package).
  - `venues.cover_image_url` and `image_urls`.
  - `venue_attributions` with `field = 'image'`.
- **Acceptance criteria:**
  - Images come only through the existing Google photo pipeline, with its attribution and terms, or from Wikimedia Commons with the licence and author recorded.
  - Every image row has `licence`, `credit` and `source_ref`.
  - `official_gallery_permission_required` images are never shown without written permission.
  - Research collected 0 images, so nothing is copied from the research files.

### P2-14 Ramadan mode
- **Goal:** Plans that fit Ramadan (R10, X06).
- **Files:** planner context, a Ramadan calendar config (dates per year from an authoritative source), templates' `time_of_day` overrides.
- **Acceptance criteria:**
  - During Ramadan:
    - daytime food stops are removed unless the venue documents daytime service;
    - the evening opens at iftar (computed sunset), with ftour → sahra;
    - nightclubs, bars, cabarets and beach clubs are excluded;
    - meal windows shift later (R07).
  - Ramadan concerts and evenings (e.g. the opera's Ramadan evenings event) are boosted.
  - The mode switches on and off automatically by date, with a manual override for QA.

### P2-15 Moments vocabulary decision
- **Goal:** Decide whether to add `dj`, `dancing`, `sunset` and `pool` to `venues.moments`.
- **Files:** `tools/build_ingest.py` (`ALLOW_NEW_MOMENT_KEYS`), app moment chips.
- **Acceptance criteria:** Once product decides, either the keys and chip labels are added (EN/FR/AR) and the flag is flipped, or the planner reads them only from `research_records`. The decision is recorded in the data dictionary.

### P2-16 Contact and price fields
- **Goal:** Map the remaining research facts.
- **Covers:** reservation phone and WhatsApp numbers in `reservations` → `contact_phone`/`contact_whatsapp`; `price.min_dzd`/`max_dzd` (58/51 records) → `price_per_person`/`price_max` once `price_type` semantics are known.
- **Files:** `tools/build_ingest.py`, the dictionary.
- **Acceptance criteria:**
  - Fill-only.
  - Phone numbers are normalised to E.164 and taken only from official or directory sources, with an attribution row.
  - The price fields carry `price_estimated`.

### P2-17 Data fixes in the package
- **Goal:** Close the data issues found at handover.
- **Files:** `templates/occasions.json`, `rankings/ranking-methodology.md`, the review decisions from P0-1.
- **Acceptance criteria:**
  - `friends-clubbing.excluded_categories` no longer contains `family`.
  - `rankings/ranking-methodology.md` exists.
  - The 23 duplicate suspects are resolved.
  - The 89 inserts without coordinates get pins (OSM/Wikidata) or stay stubs.
  - `validate_all.py` and `build_ingest.py` report 0 data issues.

### P2-18 Planner v2: routing and weather
- **Goal:** Real travel times and live weather swaps.
- **Acceptance criteria:**
  - A routing API replaces haversine × 1.35, with the combination `travel` basis updated to `map_estimate`.
  - A weather forecast drives R09 rain fallbacks and the summer heat shift.
  - The aesthetic rule's semantics (per stop vs plan average) are revisited with product.
