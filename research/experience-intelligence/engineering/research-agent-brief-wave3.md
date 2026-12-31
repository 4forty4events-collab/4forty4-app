# Wave 3 brief: high-yield sources

Read first: engineering/research-agent-brief.md (rules, record format, no invention), engineering/research-agent-brief-wave2.md (dedup, logging, validation), schemas/place.schema.json.

Wave 3 aims at volume from sources that list many real places per page: official lists, directory list pages, wilaya tourism pages, organisation member lists. Every record still needs its own source URL (the list page is fine) and honest confidence: a single list-page mention with no detail = low; an official list (ministry, wilaya) = medium for existence; official page + second source = high.

Target cities (slugs): algiers, oran, constantine, annaba, bejaia, tizi-ouzou, tipaza, boumerdes, setif, tlemcen, ghardaia. Put each record in its city's file even if it lies in the wider wilaya (set neighbourhood to the commune).

Dedup: skip anything already in places/algeria/{city}.json (compare names loosely, ignoring accents and words like restaurant/café/hôtel). Set existing_venue_id when a row in engineering/existing-catalogue/*.json clearly matches.

Output only: places/algeria/_incoming/{city}-wave3-{STREAM}.json (same document shape as wave 2, "wave":3) for each city you add records to; research-log/wave3-{STREAM}.jsonl (one line per search/fetch: {"stream","city","query_or_url","results_used","new_records","note"}). New ids must start dz-{city}- and must not collide with existing ids; add a short suffix if needed.
Validate each output with `python3 -I tools/validate_file.py <file>` until 0 errors. Write files whole via a python script, re-read ~10 s later.
WebFetch budget: at most 60 calls; prefer pages that list many places. WebSearch is fine to use more. Never call mcp__hearthbot__ or mcp__Supabase__ tools. Install nothing; sign in nowhere.

Return under 200 words: records per city, confidence split, sources used, what ran out.
