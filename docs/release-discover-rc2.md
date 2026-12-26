# Discover release candidate 2

Branch `feature/discover-rc2`. **Released 26 December 2026.** Files that name businesses are in
`tools/discovery/release/`, on the owner's computer only (the repository is public).

## Why Discover had no upcoming events
Production held 11 events: 10 typed by hand from flyers in June 2026, without a source, all long over (two of them entered twice), and one
without a date. Discover hides finished events, correctly. Nothing was bringing new ones: the event finder had been written but never
deployed, its list of organisers was empty, and nothing ran on a schedule.

## What was done in production, 26 December 2026
| # | Operation | Result | Undo |
|---|---|---|---|
| 0 | Copy of all 84 public tables, restored in a throwaway database | no mismatch | outside the repository, `purday-backups/2026-12-26-before-discover-rc2` |
| 1 | Migration `20261227100000_event_watch` | applied and recorded, both switches off | `supabase/rollbacks/20261227100000_event_watch.rollback.sql` |
| 2 | Function `harvest-events`, first deployment | refuses strangers (401) | delete the function |
| 3 | `release/organisers.sql` | 897 organisers, 592 public | `release/organisers.rollback.sql` |
| 4 | `release/events-verified.sql` | 82 events, unpublished | `release/events-final.rollback.sql` |
| 5 | `release/events-final-check.sql` | 61 passed (24 corrected), 21 held | same |
| 6 | Web `5767f2b9`, then `8f537ef6` and `11ca12b7` with two fixes | live | `107ae7eb` |
| 7 | `release/events-publish-final.sql` | 61 published | `release/events-final.rollback.sql` |
| 8 | `release/catalogue-quality.sql` | 186 hidden, 144 recategorised, 9 towns, 125 queued; 3,691 public | `release/catalogue-quality.rollback.sql` |
| 9 | `release/covers.sql` | 12 off, 2 replaced | `release/covers.rollback.sql` |

Use `events-final.rollback.sql`, not `events-verified.rollback.sql`: three departure dates were corrected. The undo of 5, 7, 8 and 9 was run
on production inside a transaction that always aborts, and gave back the earlier counts (3,877 places, 1,156 covers, 11 events).
The four curated or claimed listings were byte-identical before and after.

## What reading every source page showed
The automatic check (title and date visible on the page) was not enough: 45 of 82 needed a correction or had to be held.
Before either switch goes on, the reader has to handle these:
- a range whose first date has no year (`21 Jan → 28 Jan 2027`) was read as starting on the return date;
- a departure's own price and return date, not the page's headline ("from") price or the number of days;
- the hall named in the text when it differs from the listing's address block;
- the same show in a hall's programme and on its own page, and the same trip listed twice by one agency;
- two dates, hours or prices that disagree on one page: hold it;
- agency trade rates, and professional conferences.
A later scan will offer the corrected events again as "updated" or new: compare with `events-final.md` before accepting.

## The discovery leftovers, one decision per record
`catalogue-audit.mjs`, rules in `lib/leftovers.mjs`. The numbers in the brief were for the Algiers run of 23 December; the store has grown since.

| Group | In the brief | Now | Result |
|---|---|---|---|
| Possible matches | 102 | 243 | 229 different places, 13 the same, 1 for a person |
| Likely duplicate pairs | 251 | 306 | 148 different places, 118 the same, 40 for a person |
| Placeholder points | 1,666 | 2,276 | 1,387 cannot be located, 708 not for Purday, 172 have an address only, 9 located by an independent source |
| Neighbouring wilayas | 1,501 | 4,064 | 1,924 Boumerdès, 1,317 Blida, 821 Tipaza, 2 unknown |
| Search-centre points | 14 | 221 | 166 real (the address's own plus code agrees, or we had searched at the known pin), 6 wrong, 2 for a person, 47 unproven |
| Hidden records | 36 | 36 | 8 only name a past event's location, 5 have a public double, 16 not for Purday, 7 for a person |

None of the unpublished candidates is imported. The effect on the 3,877 public listings: hide 186, recategorise 144, ask a person 125,
correct the town of 9. Seven of the doubles are landmarks listed once in Arabic and once in French or English, found by reading every pair of
sights within 60 m. Curated and claimed listings are never touched, nothing is deleted, and each reason is stored.

## Photographs
1,144 of 3,877 listings have a cover: 1,092 stored files that came from Google Maps, 44 shown from the business's own site, 8 from Wikimedia
Commons. The covers were already labelled by the local vision pass, so only 64 needed a look: 59 were
looked at, 5 would not download here. Twelve mislead and are taken off, two are replaced by the place's own photograph. Not decided: the right to keep using the Google Maps photographs
(owner), and 477 well-known places without a cover, 130 of which have photographs on their own site that need permission.

## Agencies and their offers
Of 695 packages previously called current, 12 print a departure still to come (4 in Algeria). The others: 366 trips without a date, 110 hotel
rates, 85 Omra or Hajj, 78 hire cars, 15 past, 13 plane tickets, 14 unreadable, 2 stale. For 337 of all 786, several prices share one title,
so the price cannot be trusted. None of this is shown as something to join. What is used: where an agency's own site sells trips to, on its
Organisers entry and under "Trips around Algeria".
Of 3,169 agencies, 362 have a site that could be read; 1,901 are known by a phone number only and 607 by nothing but a map point. 90 sites are
gone or failing: today's scan tried them again, 10 are worth one more try (`agency-retry.json`), and three failures end it.

## Discover
- "Coming up" by date, and Events by town.
- Filters by kind of day out: Today, Outdoors, Culture, Fun, Food, Nightlife, Most loved. "Tonight" used to list everything until Sunday.
- Shelves for places in the open, culture and history, games and sport. "Recently added" is gone: new in the database is no reason to go.
- "Trips around Algeria". It stays away until the organisers are loaded.

## Found and fixed during the release
- Events: under "All" only the first rows could be reached; the windowed list stopped on the web. Covered by `events-many`.
- Holiday programmes were labelled "Place": a rule against job adverts matched "vacances". Events keep their reviewed category.

## Tests
`npm test` (28 suites). On the local stack: `test-catalogue-sql.mjs` (all 3,877 listings, apply and exact undo), `test-events-release.mjs`,
and the browser suites (`audit` and `journeys` must not run together: one deletes the other's event). The migration's undo and re-apply were run locally.
