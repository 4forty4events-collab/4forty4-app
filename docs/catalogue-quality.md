# What belongs in Discover

The question for every listing: *is this somewhere a person would go for its own sake?* The rule is code (`tools/discovery/lib/inclusion.mjs`, tests in `scripts/inclusion.test.mjs`), with 48 individual decisions kept beside it (`config/catalogue-reviewed.json`, not in git: the repository is public).

**Refreshed 26 Dec 2026: hide 186, recategorise 144, ask 125, correct 9 towns** (positions, doubles and landmarks in two languages added; see `release-discover-rc2.md`). To regenerate: `live-read.mjs`, `catalogue-audit.mjs`, `catalogue-quality.mjs`, then `tools/local-supabase/test-catalogue-sql.mjs`.

First result, on the 3,877 public Algerian listings read on 25 Dec 2026 (nothing applied yet):

| Decision | Count | What |
|---|---|---|
| Hide | 155 | 68 neighbourhood pitches, 34 reviewed one by one, 20 not a place, 13 organisations, 9 map points, 5 everyday shops, 3 rentals, 2 duplicates, 1 unsafe |
| Recategorise | 148 | 101 gyms from sports to wellness, 14 beaches, 9 agencies, 9 shops, 8 reviewed, 5 wellness, 2 restaurants |
| Ask a person | 110 | stays visible, `needs_review = true` (Manage > flagged) |
| Keep | 3,464 | includes 590 travel agencies, which are no longer *suggested* (below) |

Hiding sets `is_stub`; no row is deleted, and the reason is logged in `venue_attributions`. The SQL skips anything curated, claimed, or changed since it was read.

- Local files, not in git. Apply: `tools/discovery/release/catalogue-quality.sql`. Undo: `catalogue-quality.rollback.sql`.
- Regenerate: `node tools/discovery/scripts/catalogue-quality.mjs`.

**Travel agencies** sell trips; an office is nowhere to spend a day. `discover()` and `recommend_for_user()` leave them out unless someone filters by travel or searches a name. They are listed under Organisers instead.
