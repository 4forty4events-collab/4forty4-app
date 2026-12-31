# Aesthetic classification framework

Purday treats atmosphere as a ranking signal. Each place can carry seven sub-scores in `aesthetic` (0–3), plus a free-text `basis` saying what evidence the score rests on.

| Dimension | What it measures | 1 | 2 | 3 |
|---|---|---|---|---|
| architecture | The building or site itself | Pleasant, ordinary | Clearly attractive or historic | Landmark architecture (Ketchaoua, Sidi M'Cid bridge, M'zab ksour) |
| interior | Design of indoor spaces | Tidy, neutral | Considered design people photograph | Distinctive interiors that are a reason to go |
| view | What you see from the place | Partial or street view | Open sea, city or valley view | Panoramic view (Santa Cruz, Cap Carbon, Lalla Setti) |
| landscape | Gardens, terrain, natural setting | Some greenery | Designed garden or natural setting | Exceptional landscape (Jardin d'Essai, Taza, Tassili) |
| lighting_evening | How the place reads after dark | Lit, functional | Atmospheric lighting | Night setting that defines the visit (bridges lit over the gorge) |
| distinctiveness | How different it is from alternatives | Common type | Unusual in its city | Unique in Algeria |
| photogenic | Likelihood of being photographed and shared | Occasional | Frequently photographed | A known photo spot |

`null` means the evidence does not allow a score. Scores only come from what sources describe or show: official galleries, publication descriptions, Wikimedia Commons coverage. Never score from a venue's marketing adjectives alone.

## Using it in ranking
- `aesthetic_score` = mean of the top three non-null sub-scores ÷ 3 (0–1).
- Fallback when all are null: category prior (viewpoint and rooftop 0.6; heritage, waterfront, garden, beach, nature_park, religious_site 0.5; fine_dining and district 0.4; museum, hotel and lounge 0.3; others 0.2) + 0.15 per flag among view, sea, rooftop, garden, sunset, historic, art; capped at 0.85 and marked as derived.
- Template rule `aesthetic_score_min` (used by `lifestyle-aesthetic`) is the sum of the seven sub-scores (max 21); 10 means "clearly attractive on several dimensions".
- Evening templates weight `lighting_evening`; sunset templates weight `view`; dates weight `interior` and `view`.

## Images and rights
Image links go in `images[]` with `rights`, `attribution` and `licence_url`. Allowed for display without asking: `cc0`, `public_domain`, `cc-by`, `cc-by-sa` (with attribution). `official_gallery_permission_required` and `all_rights_reserved` are links for curators only. This pass collected none: the research network blocked Wikimedia Commons, and the web budget ran out. Purday already has a Google Places photo setup (`google_photo_config`), which is the practical route for venue photos within that provider's terms.
