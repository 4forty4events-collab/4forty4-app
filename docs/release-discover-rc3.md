# Release candidate 3: one app, every plan

Branch `release/discover-rc3`. **Not deployed. Nothing here has been applied to production.** Files that
name businesses are in `tools/discovery/release/` on the owner's computer only (the repository is public).

## What changes for people
- **Outings you can join** (`/excursions`, the Outings tab, the Feed): trips by agencies and clubs, by date, with filters for when, how long, where, activity, difficulty, price and organiser. The page of an outing says what the organiser published and what they left out.
- **Who is who.** Organiser, listing site and booking service are three separate facts. A listing site is never shown as the organiser.
- **Feed** opens on what is happening: on now, this week, organised outings, then exclusives when there are any, then people.
- **Discover follows the clock** (Algiers time): morning, afternoon, evening, tonight, with what comes next. Night is its own list: places known as night places and open at that hour. A place without hours says so. A place merely open late is not promoted.
- **Planner** plans real hours: a day, a start, a length, a group, an occasion. Every stop has an arrival time, says if it is open then, and how its price is known. The hour asked for decides, never the hour now.
- **Guessed prices are gone.** About 510 places carried a price copied from their category in the July import. The rows are untouched; the app no longer shows them or adds them up.

## What changes for the owner
- **Agencies** (`/admin/agencies`): add one by its profile address, collect its latest posts, paste a post, see what each post became, watch or pause, hide, and a report.
- **Find events**: each find shows its problems in words, the original text, and asks for a reason before a doubtful one is published. Reasons are kept.
- **Drops** can lead to a real place or event.

## The event reader, on real pages
| Check | Result |
|---|---|
| 82 pages a person had already judged in RC2 | 51 published exactly right; 7 with a small difference where the page was right; 15 held rightly; 6 duplicates caught by the next step; 3 held that a person would publish; 0 wrong ones published |
| 521 sources read twice, hours apart | 360 readable, 325 unchanged the second time and skipped; 235 finds, 60 clean |
| Not readable | 130 did not answer, 12 ask not to be read (respected), 18 gave an error, 1 is a social page |

Posts are always reviewed by a person: they are one side's word. Films, trade fairs, academic meetings and trips abroad are kept apart.

## The planner, on the real catalogue
14 kinds of outing, 40 times each, 3,094 places: 2,177 stops. None closed on arrival, none over budget, no place, chain or dish twice, no overlapping times, no empty plan, no repeat over 8 reshuffles. 185 stops (8%) are at places without published hours, and the plan says so.
**Its real limit is data:** 735 places have hours, 39 have a menu, 6 have a listed price. So 97% of stops say "price not published". The planner then gives the usual price of a meal on the 39 menus. It never adds a fare.

## Photos: only what we may show
**People will notice this.** Purday was first filled with photographs from Google Maps, and nobody has given Purday the right to show them. The release takes all of them off display: covers of 1,089 places (1,012 public) and 2,236 photos in all, on 1,114 places. 69 of 3,690 public places keep a photo of their own, from their own website or openly licensed. The others show a block in the colour of their category with its name. No other picture is put in their place.
- **Nothing is lost.** The place, its Google reference and the photo files stay. Every photo's address is in a private register (`venue_photo_rights`) with the state of its rights.
- **It cannot come back by accident.** Whatever writes a place, a Google photo is left out unless the register says the right was granted, by whom and when.
- **Lists changed with it.** "Photos first" would have put a place across town before the one next door; Nearby is now by distance and Most loved by rating.
- The files themselves are still in storage: somebody who kept a direct address can open one. Deleting them is a separate decision, because it cannot be undone.
- `place-photo` (paid Google photos, with credit) stays switched off. The app asks once per visit, is refused, and stops.

## Collecting posts
| Way | State |
|---|---|
| Paste a post | works, free |
| Collect on request | uses the posts service Purday already has a key for. At most 3 agencies at a time and 40 collections a day. **It can cost money after the service's free allowance** |
| On a schedule | only through Meta's own API. Needs `IG_GRAPH_TOKEN` and `IG_BUSINESS_USER_ID` from the owner's Meta app. Until then nothing is read on a schedule |
| Facebook | pasted by hand |

No collection was run against real Instagram profiles in this work. The reader was tested on 34 real captions the owner had already received, and end to end with a stand-in service.

## Data files, tested on a copy of production by applying them twice and undoing them
| File | What it does |
|---|---|
| `rc3-photos.sql` (first) | every Google Maps photo without a granted right goes off display, see above |
| `rc3-catalogue.sql` | the 125 queued places: 100 kept, 17 hidden (an armed-forces club, villages, a nursery, a road tunnel, five places nobody can locate...), 8 moved |
| `rc3-events.sql` | 6 live events: 3 prices, 2 free entries, 1 last day, as their pages state. The third library of the zellige fair is not included: its page does not say entry is free |
| `rc3-agencies.sql` | contacts for 191 known agencies from their own websites (57 Instagram, 99 Facebook, 88 phones, 110 e-mails); 36 agencies and clubs found by search, not public |
| `rc3-places.sql` | the source and date of the 39 menus; time-of-day facts for 5 places, each with its page |

The 8 uncertain events of RC2 stay unpublished: three trips contradict themselves on price or return day, one festival names no venue, one concert gives two dates, one is a professional meeting, one race does not say how the public can attend, one shows trade rates only.

## Release order (each step needs the owner's approval)
1. Backup of all public tables, outside the repository.
2. Migrations `20261228100000_event_evidence`, `20261228120000_time_and_menus`, `20261228140000_photo_rights` (one at a time; never `db push`).
3. The five data files, in this order: photos, catalogue, events, agencies, places.
4. `supabase functions deploy harvest-events`.
5. Web. **The web must come after the migrations**: it asks for columns they add.
6. Check: Discover, Feed, `/excursions`, a plan, an event, sign-in, a message; both switches still off.

## Going back, newest first
1. Web: the deployment live today (`11ca12b7`). Tested on the RC3 database: old client 12 of 12, messaging 9 of 9.
2. Function: deploy it again from `1dd13b9`. That code is identical to what runs in production, and a copy downloaded from production is in the backup. On the RC3 database it reads, finds and is reviewed as before; its automatic publishing (switched off) publishes nothing.
3. Data, each file's `rollback.sql`: places, agencies, events, catalogue, photos. Undoing the photos shows the Google Maps photos again, so leave that one out unless that is what you want.
4. Migrations, each file's rollback: `20261228140000`, `20261228120000`, `20261228100000`. Export `venue_photo_rights`, `event_decisions` and `agency_posts` first.

**Rehearsed** with `tools/local-supabase/rehearse-release.py` on production's own structure (3,072 definitions, no difference) and its own 31,073 rows, in a throwaway database without a network: after the whole way forward and back, all 85 tables and all 3,033 definitions and permissions are exactly as they were, and the release can go on again. The rehearsal found and fixed three faults in the undo files: notes left behind, 36 agencies left behind, two galleries lost.
**Older steps:** `rehearse-older-undo.py` walks back the 13 migrations and the data files released since 25 December on the same copy. All 3,929 places return to the backup taken before RC2, and nobody's own content is lost. It replaces five older tests that assumed databases which no longer exist. What an old undo leaves different on purpose is listed in the script with its reason.

## Money
Every admin action that uses a paid service (agency posts, Inbox, Seed venues, Import from Google, Enrich, Grid harvester) now asks first. It names the service, says each run can be charged, and starts nothing until the person agrees. No price is quoted, because Purday does not know today's price or what is left of an allowance. Scheduled reading, automatic publishing and agency watching are off.

## Tests, 28 December
Unit suites 35 of 35. Every browser and server suite passes on this build: messaging, groups, joining, calls (sound, video, recovery), voice, events, agencies, outings, Feed, Discover, planner, exclusives, every page in three languages, typing and touch on phone sizes, 161 screen checks. The secret scan of the production build is clean. `check-planner.mjs` on the whole catalogue: no invented price, nothing known to be closed, nothing over budget.
Four checks were wrong and were corrected, not loosened: one took 1,300 DZD from a real menu for a guessed 300, one read the page while the loading screen faded, one did not wait for the inbox, one had real events that have since ended. One check (a night place without hours) failed once and then passed in every later run; the cause was not found.
Speed on this machine, short of memory that day: Discover settles in 3.1 to 5.4 s, other main pages in 1.1 to 2.4 s. The Discover query itself is not slower than before.

## Not tested
Real phones; collecting from real Instagram profiles; Meta's API; production with this version.

## Tipaza and Boumerdès: prepared, not started
Production has one place in each. The catalogue store already holds 821 records in Tipaza and 1,924 in Boumerdès, found while covering Algiers, none imported.
1. Owner's go for one wilaya, with a spending limit of zero.
2. Classify the stored records with `lib/inclusion.mjs`; nothing new is fetched.
3. Keep only places confirmed by an independent source (their own site, OpenStreetMap, an official list). Google is a lead, never the source.
4. A person checks 50 at random. Fewer than 48 right: fix the rule and start again.
5. Add as hidden, review, then make public in groups, each with its undo.
