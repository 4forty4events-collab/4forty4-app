# Purday experience intelligence: Algeria

Research-to-engineering package for Purday's experience engine. Built 2026-12-31. Nothing here has been written to production.

## What's in it

| Area | Files | Contents |
|---|---|---|
| Places | `places/algeria/{city}.json` | 460 sourced records in 16 cities (Algiers, Oran, Constantine, Annaba, Béjaïa, Tizi Ouzou, Tipaza, Boumerdès, Sétif, Tlemcen, Ghardaïa, plus Jijel, Blida, Timimoun, Djanet, Biskra). 132 high, 229 medium, 99 low confidence. 130 matched to existing `venues` rows. |
| Nightlife | `nightlife/venues.json`, `nightlife/recurring-events.json`, `nightlife/city-guides/*.md` | 62 evening/nightlife venues, 17 recurring nights and seasonal programmes, per-city guides |
| Events | `events/festivals.json`, `events/organisers.json` | 42 festivals (33 active, 8 uncertain, 1 discontinued), 26 organisers |
| Combinations | `combinations/cities/{city}.json` (source), `combinations/{theme}.json` (derived) | 68 sequenced outings with timing, travel, budget basis, alternatives |
| Templates | `templates/occasions.json`, `experience-rules.json`, `exclusions.json` | 41 occasion templates as machine rules, 19 global planning rules, 8 context exclusions |
| Rankings | `rankings/top-picks.json`, `ranking-methodology.md` | 34 collections (16 themed, 16 per-city, weekend destinations, tonight rule) |
| Content | `content/*.json` | EN/FR/AR: 361 place descriptions, 68 combination descriptions, 34 collection intros, 16 city intros, outing titles for 41 templates, 36 explanation templates |
| Engineering | `engineering/` | data dictionary, integration spec, backlog, aesthetic framework, proposed migration, ingest NDJSON and seed SQL |
| Schemas and tools | `schemas/`, `tools/` | JSON Schemas; validators and build scripts |

## Status files

- `research-progress.md`: counts regenerated from the data.
- `gap-assessment.md`: where coverage is still thin and why.
- `engineering/coverage/`: Algiers commune matrix and nationwide quality metrics.
- `engineering/harvest/RUN-PLAN.md`: how to run Purday's discovery engine for the other cities.

The layout of `places/`, `combinations/`, `content/`, `rankings/`, `nightlife/` and `engineering/harvest/*.json` is stable: `tools/intelligence/package.mjs` on the collection branch reads it straight from this branch.

## Start here (for Claude Code)

1. `python3 -I tools/validate_all.py` must print `errors 0`.
2. Read `engineering/integration-spec.md`, then `engineering/data-dictionary.md`.
3. `engineering/ingest/summary.json` shows what would change. Review `venues_review_queue.ndjson` (111 rows: low confidence, suspected duplicates, possibly closed) before anything else.
4. `engineering/migrations/0001_experience_intelligence.sql` is a proposal, not applied. Apply to a Supabase branch first, then `engineering/ingest/seed_experience.sql`.
5. Work through `engineering/implementation-backlog.md` from P0.

Rebuild everything after editing source files:
```
python3 -I tools/build_derived.py && python3 -I tools/build_ingest.py && python3 -I tools/build_seed_sql.py && python3 -I tools/validate_all.py
```

## Rules the data follows

Every field carries provenance (`verified`, `official`, `secondary`, `estimate`, `inference`, `unknown`) with source URLs and a verification date. Unknown is null, never guessed. See `research-methodology.md`.
