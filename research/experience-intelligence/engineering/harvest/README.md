# Harvest grids for Purday's existing Google Maps harvester

One file per city in the shape `harvest-algiers` already uses (`grid` = named centroids, `keyword_set` = keyword + Purday category). Keywords are French-first with Arabic where natural, matching the harvest spec. Arabic keywords are written as \u escapes in the source script so the deploy can keep the ASCII rule.

None of this has been run. A run spends Bright Data or Apify credits and writes straight to the live `venues` table, so it is the owner's decision. Suggested order, weakest coverage first: Ghardaïa, Tizi Ouzou, Boumerdès, Sétif, Tipaza, Béjaïa, Tlemcen, Annaba, Constantine, Oran.

Centroids are approximate. After a run, `research/experience-intelligence/tools/build_ingest.py` matching (name + city) links harvested rows to research records through `existing_venue_id`.
