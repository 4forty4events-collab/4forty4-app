# Ranking methodology

Collections in `rankings/top-picks.json` are computed by `tools/build_derived.py` from validated place records. Nothing is ranked by hand, and no rating or popularity figure is used, because the research found none that could be sourced reliably across cities.

## Eligibility (hard filters)
- `verification.confidence` is `high` or `medium`.
- `verification.operating_status` is not `possibly_closed`.
- The collection's own eligibility rule (category, moments, suitable_for, price level, city). Each collection states its rule in `criteria`.

## Score
`score = 0.35 × fit + 0.25 × aesthetic + 0.25 × confidence + 0.15 × evidence_depth`, each component in 0–1.

- **fit**: how well the place matches the collection's purpose (for example live music and late closing for nightlife; sunset and sea view for romance). Defined per collection in the script.
- **aesthetic**: mean of the three highest aesthetic sub-scores (0–3, see `engineering/aesthetic-framework.md`) divided by 3. When a record has no aesthetic scores, a fallback is derived from category priors plus moment flags (view, sea, rooftop, garden, sunset, historic, art), capped at 0.85 and labelled `derived_from_category_and_moments` in the item's components, so the UI and engineers can tell scored from derived.
- **confidence**: high 1.0, medium 0.7.
- **evidence_depth**: number of sources (capped at 4) × 0.7/4, plus 0.3 when an official, government or tourism-board source exists.

## Diversity
National collections take at most four places per city, so Algiers and Oran don't crowd out the rest of the country.

## Evidence strength label
Each collection carries `evidence_strength`:
- `solid`: 6+ items, 3+ high confidence.
- `moderate`: 4+ items.
- `thin`: fewer. Show these as a starting set, not a definitive list.

## Special collections
- `best-places-tonight` is computed at request time. The file holds only its candidate pool (places with published hours) and the rule.
- `best-weekend-destinations` ranks cities by how well Purday can plan a weekend there today (depth of high-confidence sights, hotels and dining recorded). It measures data readiness, not the city's merit, and should be read that way.

## Known limits
- Most aesthetic scores are derived, not observed, because no licensed photos were collected in this pass.
- Nightlife confidence is mostly medium or low; lists are honest about it in their copy.
