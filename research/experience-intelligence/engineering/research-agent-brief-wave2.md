# Wave 2 brief: systematic district × category sweep

Read first: engineering/research-agent-brief.md (rules, formats, no-invention), research-methodology.md, schemas/place.schema.json, schemas/combination.schema.json, and engineering/harvest/{city}-grid.json (district list; Algiers districts are in supabase harvest-algiers list given in your prompt).

## Goal
Find every place in your city that someone would genuinely want to go to, across all categories below, district by district. Not a sample. Real records only.

## Method (do all of it, and log every search)
For EACH district of your city, and for EACH category group, run searches (WebSearch, mode "standard") in French AND English, and Arabic where natural. Examples: "meilleur café {district} {city}", "rooftop {city}", "lounge chicha {city}", "boîte de nuit {city}", "restaurant vue mer {city}", "salon de thé {city}", "pâtisserie {city}", "brunch {city}", "karting {city}", "escape game {city}", "bowling {city}", "plage {city}", "مطعم {city بالعربية}", "مقهى ...". Try alternate names and spellings (Bejaia/Béjaïa/Bgayet, Tizi/Tizi-Ouzou, Setif/Sétif, Annaba/Bône, Ghardaia/Ghardaïa/M'zab).
Category groups: (1) nightlife & evening: nightclub/discothèque, lounge, shisha lounge, rooftop, beach club, piano/live music, DJ venues, karaoke, hotel bars, late cafés and tea rooms; (2) dining: restaurants, traditional Algerian, fine dining, romantic, international (Italian, Asian, Turkish, Lebanese, sushi), seafood/waterfront, brunch; (3) cafés, specialty coffee, pâtisseries, glaciers, dessert cafés; (4) aesthetic places: beautiful interiors, terraces, viewpoints, gardens, beaches, waterfront, photogenic spots, hotels/resorts with notable restaurants or pools; (5) culture & tourism: monuments, museums, galleries, theatres, cinemas, markets/souks, crafts, workshops; (6) activities: karting, bowling, escape rooms, laser/paintball, gaming/VR, amusement & water parks, pools, horse riding, hiking, diving, jet ski, cable cars; (7) day trips and seasonal experiences near the city.
If a category returns little, try 2–3 other wordings and a district-level search before concluding it is genuinely thin; note the conclusion in your log.

Sources: search-result snippets from directories (Tripadvisor, Restaurant Guru, Petit Futé, Evendo, Google-derived listings that show in search), press, official sites and official social pages. WebFetch is limited (shared budget ~400/hour across all agents): use at most 35 WebFetch calls, on official pages that settle hours, prices or existence. A snippet is a valid secondary source: record its URL and set source title to the result title + " (search result)".

## De-duplicate
Before adding a record, check (a) your city's existing file places/algeria/{city}.json (don't duplicate; you may not edit it), (b) engineering/existing-catalogue/*.json (set existing_venue_id on a clear match). Inside your own file, merge same-place hits into one record with several sources.

## Output (only these files)
- places/algeria/_incoming/{city}-wave2.json: {"city":..., "city_name":..., "wilaya":..., "generated":"2026-12-31", "wave":2, "records":[...]}. New ids must not collide with ids in places/algeria/*.json. Every record needs at least one source URL; low confidence is acceptable for single-snippet finds, but never invent. Fill neighbourhood when known. Fill short_reason (factual EN). Use the existing moments keys.
- combinations/cities/_incoming/{city}-wave2.json: 5–10 NEW combinations grounded in real places (ids from your new file or the existing city file), with sequence, durations, haversine km where both have coordinates, budget basis, hours compatibility and alternatives. Cover: sunset→dinner→rooftop/lounge; romantic afternoon→scenic→dinner; birthday activity→dinner→entertainment; friends restaurant→club/lounge; tourist culture→local food→scenic; beach→waterfront dining→evening; family day. Only use stops with medium/high confidence.
- research-log/{city}.jsonl: one JSON line per search: {"district","category_group","lang","query","results_used":n,"new_records":n,"note"}; plus one line per category group per district with {"district","category_group","status":"done"|"thin","note"}.
Write files whole (python script), re-read them ~10 s later. Validate: `python3 -I tools/validate_file.py places/algeria/_incoming/{city}-wave2.json` must show 0 errors; validate combinations with jsonschema against schemas/combination.schema.json (and check every place_id exists in your new file or places/algeria/{city}.json).

## Return (under 250 words)
New records (by category group and confidence), existing_venue_id matches, districts covered, searches run, categories found genuinely thin, combinations added, validator lines.
