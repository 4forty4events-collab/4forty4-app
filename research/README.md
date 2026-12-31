# Shared research

Where research becomes product. Anyone researching (a second Claude session, a background researcher, a person) writes **findings**; whoever implements reads only what passed the check. This repository is public: facts and links only, never personal details, keys, or copied text.

    findings/<researcher>-<topic>.jsonl    one finding per line, only ever added to, each researcher in their own files
    node research/check.mjs                refuses what is not proven, a double, or not allowed; writes reviewed/ready.json and reviewed/refused.json
    node research/build.mjs                from ready.json: a review page, test data for the planner, and the SQL (never run without the owner's yes)

## A finding

Common: `{"kind", "id" (short, unique), "city", "by", "on": "2026-12-31", "sources": [{"url", "says"}], "confidence": "high|medium", "note"}`. `says` is what the page states **in your own words**, short.

| kind | also needs |
|---|---|
| `hours` | `venue` (catalogue id), `name`, `hours`: `{"Monday": "9 AM–5 PM", ... "Friday": "Closed"}`, all seven days, or `"Open 24 hours"` |
| `venue` | `name`, `category` (restaurant, cafe, nightlife, culture, tourism, outdoor, entertainment, wellness, shopping), `lat`, `lng`, `position` (URL of the OpenStreetMap object or official page the point comes from), `why` (one plain sentence: why somebody would cross town for it), `traits` (below, each stated by a source); optional `address`, `phone`, `website`, `hours`, `osm` |
| `trait` | `venue`, `name`, `traits` for a place we already have |
| `photo` | `venue`, `name`, `file` (page of the file), `image` (direct URL), `licence`, `author` |
| `combination` | `stops`: 2 to 5 kinds or named places in order, `for` (date, friends, family, solo, birthday, visitors), `when`, `why`, `avoid` |
| `pick` | `list` (what the list is, e.g. "sunset in Oran"), `venue` or `name`, `why` |
| `template` | `occasion`, `title`, `shape`: `[{"role", "kind", "from", "to", "mins"}]`, `why`, `avoid` |

Traits: view, sea, garden, nature, historic, art, show, play, make, kids, walk, notable, local_food, rooftop, live_music, terrace, dessert.

## Rules

1. **Proven or left out.** Every fact has a page that states it, opened and read. Venues: the place's own site or page, an official body, OpenStreetMap, Wikipedia/Wikidata, or an editorial guide. Google Maps, TripAdvisor and other listing sites may lead you to a place; they are never the source, and nothing is copied from them. No ratings, no review counts, no prices without the place's own page.
2. **Quality first.** Ten places worth crossing town for beat a hundred listings. Say why. A chain fast-food branch or an office is not a finding.
3. **Still there.** Evidence from the last two years that it is open, or `confidence: "medium"` and say so.
4. Hours in summer only, or during Ramadan only, are not weekly hours: put them in `note`.
5. Photos: CC0, CC BY, CC BY-SA or public domain, or written permission. Nothing else.
6. Respect each site's rules: no logins, no getting past blocks, no bulk copying. **Nothing is asked of ChatGPT**; its 62 scenarios and 24 rules of 28 December 2026 stay as they are in `tools/scenarios/research/`.
7. Nobody writes to production from here.
