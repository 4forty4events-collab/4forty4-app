# Wave 3 content brief: EN/FR/AR copy for new records

No web access needed; use only facts in the records. Do not call mcp__hearthbot__ or mcp__Supabase__ tools; install nothing.

ROOT = /mnt/project-files/purday-experience-intelligence

For each of your cities:
1. Load places/algeria/{city}.json and content/place-descriptions/{city}.json. For every record with verification.confidence "high" or "medium" whose id has no description yet, add one entry to content/place-descriptions/{city}.json (append to "records"; keep existing entries untouched):
   {"place_id", "en":{"description","short_reason"}, "fr":{...}, "ar":{...}, "basis_source_ids":[...]}
   - description 30–70 words (EN), short_reason ≤ 200 chars. Use only what the record states (category, neighbourhood, atmosphere, moments, hours, price, notes, short_reason, music). If facts are thin, keep it short and say what is known; never pad with generic praise. If hours/prices are unknown don't mention them.
   - For low-confidence-adjacent facts (evidence status inference/estimate) use soft wording ("listed as", "reported").
2. For every combination in combinations/cities/{city}.json whose id is not in content/combination-descriptions.json, write an entry to content/combination-descriptions-wave3/{city}.json: {"generated":"2026-12-31","records":[{"combination_id","en":{"title","description"},"fr":{...},"ar":{...}}]}. Title ≤ 60 chars, description 40–80 words from the combination's own fields and its stops' facts.

Style: specific, factual, calm. Banned: amazing, wonderful, stunning, must-visit, must-see, hidden paradise, nestled, vibrant, tapestry, gem, breathtaking, unforgettable, delve, bustling, iconic, "look no further", exclamation marks. Vary openings. Natural French; Modern Standard Arabic. Keep proper names in their usual form.

Check: files parse; every place_id/combination_id exists; en/fr/ar present; banned-word grep clean. Write whole files with a python script, re-read 10 s later.
Return under 120 words: counts written per city, records skipped and why.
