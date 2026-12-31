# Growth: living record

Started 31 December 2026 (strategic reset). Newest state only; history is in git. **Sections 1 to 3 are live on purday.app since 31 December 2026.**

## 1. New cities

| City | Places ready | Can fill a day | Weak point |
|---|---|---|---|
| Oran | 16 (11 with photo) | yes | no opening hours |
| Constantine | 13 (11 with photo) | yes | no opening hours for sights |
| Béjaïa | 12 (8 with photo) | yes | one restaurant, on the coast road |
| Tizi Ouzou | 10 (10 with photo) | yes | no restaurant yet |
| Tipaza and Cherchell | 9 (7 with photo) | yes | one restaurant; the ruins were already listed |
| Boumerdès and Dellys | 8 (1 with photo) | yes | beaches mostly |
| Sétif and Djemila | 9 (6 with photo) | yes | one restaurant, no detail on it |
| Annaba | 11 (7 with photo) | yes | one restaurant |
| Tlemcen | 12 (7 with photo) | yes | no restaurant yet |
| Ghardaïa | 4 (2 with photo) | no | only four places: not offered as a city yet |
| **Total** | **104 (70 with photo)** | | |

Published. Ghardaïa's four places are listed but it is not offered as a city. Before this, the catalogue had 2 places in these ten areas outside the Algiers and Tipaza reach.

**How a city is added** (repeatable): a line in `tools/atlas/cities.mjs`, then `gather.mjs` (Wikidata, Wikivoyage, OpenStreetMap), `shortlist.mjs`, a hand pick, `details.mjs` (article text, photo licence), the places written in `places.mjs`, and `build.mjs`. The last step refuses duplicates, places too far out, facts without a source and photos without a free licence and author. No Google data is used.

**Left out on purpose:** Bey's Palace of Oran and the Casbah of Béjaïa (access unknown or under works), the tip of Cap Carbon (military zone), the Constantine cable car (stopped in 2018, no source says it runs again), three photos (a 1900s postcard, a watermark, a person at prayer).

**Honest gaps:** almost no opening hours or prices; descriptions are in English only; nobody from Purday has visited; restaurants need local knowledge.

## 2. Plans that know the occasion

**What was wrong:** an occasion only nudged categories by 20%; the planner filled the hours with up to seven nearby places; nothing said a mosque or a game room does not belong in a date; and 186 places had opening hours it could not read.

**What it does now** (`lib/occasion`): knows what each place offers and which source says so; each occasion has its own needs, exclusions and maximum number of stops; whole days are compared rather than single stops; the hour before sunset goes to a view; a stop is dropped rather than filled. Unknown settings, hours and prices are said on the plan.

The 10,000 DZD date, 31 December, 10:00, Algiers:

| | Plan |
|---|---|
| Live today | 10:00 El Khan coffee shop, 10:56 Al-Rahma Mosque, 11:58 Le Fidélia, 13:32 Bab Azzoun, 14:57 Bab El Oued beach, 16:03 Game_zone, 17:47 Golden Thé. No known price |
| New | 10:00 Botanical Garden Hamma, 12:00 Dolce Vita Coffee & Brunch Restaurant, 13:40 Les Ateliers Art-Galerie, 16:35 Church of Notre Dame d'Afrique, 18:45 Bent Bladi, Yulmaz. Known: 2800 DZD per person, 4 prices unknown |

Twelve plans per request, before and after (`node tools/occasions/compare.mjs before-2026-12-31 after-2026-12-31`). "Out of place" counts mosques, memorials, squares, game rooms, malls and fast food by name; the new rules exclude most of these on purpose, so this column checks the rules work and is not a measure of how much people like the plans:

| request | stops | out of place (12 plans) | travel minutes | plans with a known price | different plans |
|---|---|---|---|---|---|
| date-31dec-10000 | 7.0 -> 5.0 | 14 -> 0 | 92.8 -> 76.5 | 1 -> 9 | 12 -> 12 |
| date-afternoon | 5.9 -> 4.0 | 13 -> 0 | 78.4 -> 60.9 | 8 -> 8 | 12 -> 10 |
| first-date | 2.0 -> 2.0 | 7 -> 0 | 16.2 -> 14.3 | 0 -> 0 | 11 -> 7 |
| date-evening | 2.9 -> 2.0 | 4 -> 0 | 36.3 -> 10.8 | 4 -> 4 | 12 -> 10 |
| birthday-friends | 2.8 -> 2.0 | 2 -> 0 | 42.1 -> 15.8 | 2 -> 9 | 12 -> 6 |
| family-saturday | 6.0 -> 3.0 | 13 -> 0 | 65.3 -> 34.8 | 1 -> 4 | 12 -> 12 |
| friends | 5.8 -> 4.0 | 10 -> 0 | 76.8 -> 65.9 | 7 -> 9 | 12 -> 11 |
| solo | 4.0 -> 3.0 | 11 -> 0 | 42.7 -> 28.8 | 2 -> 6 | 12 -> 11 |
| visitors | 5.6 -> 4.0 | 16 -> 1 | 58.9 -> 54.0 | 0 -> 3 | 12 -> 12 |
| chill-afternoon | 2.0 -> 2.0 | 2 -> 0 | 15.9 -> 18.2 | 5 -> 0 | 12 -> 10 |
| adventure | 6.0 -> 3.0 | 26 -> 0 | 71.4 -> 52.7 | 3 -> 8 | 12 -> 12 |

The new column includes the sourced facts for 13 Algiers landmarks, not yet published. No real person has judged these plans yet.

**Still weak:** first dates and birthdays draw on few places; after-dinner options are nearly absent because evening hours are unknown; most restaurants say nothing about their setting, and the plan says so.

## 3. In the app

City shelf on Discover, a page per city, "Plan a day here", a city choice and "First date" in the planner, each stop's part in the day, opening hours in two halves shown and understood. English, French, Arabic.

## 4. Reliability, in parallel

Events of 31 December are live (23 of 23). Waiting: the two-phone call test (owner sets the time), then the three-person test; crash screens and closed-app alerts are built and tested, not live; backups, Maps key and storage keys are the owner's.

## 5. Release of 31 December 2026

| | |
|---|---|
| Website | `49b5a099` (commit f84db62, branch `release/growth`). Rollback: `4506f637` |
| Migration | `20261231150000_place_traits`, applied and recorded. One function; no row changed; facts without a source still refused |
| Data | 104 places, 486 source records, 70 photos with licence and author, facts for 13 Algiers landmarks. Rollback: `tools/atlas/release/2026-12-31/rollback.sql` hides the places (deletes nothing) and puts the 13 back |
| Everything else | every other field of the 3,973 earlier places, all 16,801 earlier source records, and 18 tables checked (events, outings, messages, profiles, saves, calls, settings...) have the same fingerprint before and after |
| Checked before | locations looked up again on OpenStreetMap: 104 of 104 in the right wilaya; no duplicate in the live catalogue; 70 licences read again at Wikimedia: none changed |
| Tests before | 39 of 39 unit suites; browser: cities 21, journeys 31; publish and rollback rehearsed locally |
| Tests after, on purday.app | city pages and city plans 18, Discover in three languages, events, search, credits, Back and main pages 17, Algiers occasion plans 6 |

**Found and corrected on the way:** photo and OpenStreetMap credits were stored under names the app does not read; Boumerdès took in Algiers suburbs and lost Dellys; "enough to fill a day" said more than we know; with nobody chosen, a day in another city had one stop (first website deploy `c7c180d8`, corrected by `49b5a099`).

**Photos** are kept with the website (`public/photos`, credits in `CREDITS.txt`), not in the R2 bucket: the token here cannot write to it. Every later deploy must keep that folder. Rolling the website back to `4506f637` removes them; the places then show their category colour.

**Known issues:** a plan took 8 to 27 seconds on a slow line, because the whole catalogue is loaded first; one of 18 city checks failed once for that reason and passed four times when repeated. Sétif gives one stop. In Algiers, a plan with nobody chosen still uses the old planner. Crash screens and closed-app alerts are not in this release (`feature/reliability`).
