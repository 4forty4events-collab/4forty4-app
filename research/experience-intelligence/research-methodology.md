# Research methodology

This file is the working brief every research stream followed. It is also the rulebook for anyone adding records later.

## What Purday already has (read-only snapshot, 2026-12-31)

Purday's Supabase project (`4forty4-algeria`) holds 4,113 `venues` rows. About 3,800 sit in Algiers districts (Algiers, Alger Centre, Sidi M'Hamed, El Madania). Every other city is thin: Oran 35, Constantine 16, Annaba 14, Tlemcen 12, Béjaïa 10, Tipaza 7, Sétif 6, Boumerdès 4–5, Ghardaïa 3, Tizi Ouzou 3. Only 33 rows nationwide have `category = nightlife`. Few rows outside Algiers have hours. So research effort went first to the non-Algiers cities and to nightlife everywhere.

Snapshots used for de-duplication live in `engineering/existing-catalogue/`. When a research record matches an existing row, `existing_venue_id` holds that row's `id`, so ingestion enriches instead of duplicating.

## Record rules

1. **Never invent.** No hours, prices, ratings, popularity figures, dress codes or events without a source. Unknown is a valid answer: set the field to null and list it in `verification.needs_verification`.
2. **Every claim has provenance.** `evidence` maps a field name to a status and the `source_ids` behind it. Statuses:
   - `verified`: confirmed by two independent sources, or an official source checked on the verification date.
   - `official`: published by the venue, hotel or organiser itself (site or official social account).
   - `secondary`: third-party publication, directory or review platform.
   - `estimate`: a sourced range, such as a price band drawn from several reviews.
   - `inference`: researcher judgement from the evidence (for example "suits couples" from a quiet terrace and a set dinner menu).
   - `unknown`: not found.
3. **Existence first.** A venue is only recorded if at least one source shows it exists. Nightclubs are not assumed from a city's reputation. If the newest evidence is old (roughly pre-2023) or there are closure reports, set `operating_status` to `possibly_closed` and confidence to `low`.
4. **Alcohol.** Licensed bars and clubs in Algeria are mostly inside hotels or specific licensed venues. Record `alcohol` only from evidence; otherwise `unknown`. Alcohol-free lounges, tea rooms and shisha-free cafés are valued alternatives, not lesser records.
5. **Permanent vs one-off.** Venues go in `places/`; recurring nights and festivals go in `events/` and `nightlife/recurring-events.json`. One-off past events are not recorded except as evidence that a venue is active.
6. **Images.** Link only. Prefer Wikimedia Commons with the licence and author recorded. Official galleries are linked with `official_gallery_permission_required`. Nothing is copied into Purday without a licence.
7. **Coordinates.** Use OpenStreetMap, Wikipedia/Wikidata or an official map link. `precision` says how good they are. Never move a pin to look precise.
8. **Confidence.** `high`: official source plus a second source, recent. `medium`: one reliable source, or recent secondary sources only. `low`: thin, old or conflicting evidence.

## Sources used, in order of preference

Official venue/hotel websites and official social accounts; Algerian government and wilaya tourism pages; ONT (Office National du Tourisme); reputable publications (Lonely Planet, Bradt, national press such as El Watan, TSA, Algérie360, APS); Wikipedia/Wikidata/Wikimedia Commons; OpenStreetMap; review platforms (TripAdvisor, Google listings as shown in search) as secondary evidence only.

## How the work was split

Six research streams ran in parallel: Algiers; Oran and Tlemcen; Constantine, Annaba and Sétif; Béjaïa, Tizi Ouzou, Boumerdès and Tipaza; Ghardaïa and further destinations (Jijel, Blida/Chréa, Timimoun, Djanet); and a nationwide stream for festivals and recurring nights. Each city stream also wrote that city's combinations and EN/FR/AR descriptions, because the person who researched the venues knows the geography. Templates, ranking rules, the aesthetic framework and engineering docs were written centrally, then top picks were computed from the validated data.

## Validation

`python3 -I tools/validate.py` checks every place record against `schemas/place.schema.json`, catches duplicate ids and evidence that cites a missing source. `tools/validate_all.py` adds combinations, events, templates and content. Nothing is handed to engineering unless both pass.
