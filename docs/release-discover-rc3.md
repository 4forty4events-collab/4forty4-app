# Release candidate 3: one app, every plan

> **LIVE since 28 December 2026.** Commit `1f11d41`, web deployment `77ff78c8` (previous: `11ca12b7`), function `harvest-events` version 2, both migrations, five data files, all switches off. Backup taken just before: `purday-backups/2026-12-28-release-final`, outside the repository. Function deployments need `--use-api`; without it the command waits for a large Docker image.
> Checked on purday.app: 15 pages as a visitor (phone and desktop size, English, French, Arabic), two plans, two events, sign-in as far as Google, 11 new covers with credits, 12 kept Google covers; signed in as the owner, looking only: You, Messages, Calls, Outings, Feed, Agencies, Discover. Messaging rules ran in the live database in a cancelled transaction. 37 member tables are unchanged.
> **Not proved:** a real call in production. None of the five attempts of 26 December connected; they were before that day's fix, and nobody has called since. Real phones are untested.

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

## Photos: swap, never blank
**No photo is taken away.** The owner's rule since 24 December: covers from Google Maps are replaced one by one by properly sourced photos, never removed together. An earlier version of this release (`6d75e32`) hid them all; that is withdrawn: migration `20261228140000_photo_rights` and data file `rc3-photos` no longer exist in the release and must not be run. The migration alone would have done harm: its rule stripped Google photos whenever a place was saved, so the catalogue and places files would have blanked covers as they ran.
- **First batch, `rc3-covers.sql`: 11 landmarks** get a Wikimedia Commons photo as their cover, each compared by eye with the cover it replaces, with author, licence and source page shown on the place. One of them corrects an error: Djamaa el Kebir showed another mosque.
- The old address is kept in `venue_attributions` (`cover_replaced:2026-12-28`), the file stays in storage, galleries are not touched. Three landmarks were looked at and keep their cover, because the licensed photos are worse.
- After the release 989 public places still have a Google Maps cover (1,012 before: 11 replaced, 12 on places that are hidden as no destination). They stay on screen until something better is found. Their photographers are not recorded, because the old import did not keep the names; the rights are therefore still open.
- **The app:** RC3 showed no photos after dark, in Discover's "Tonight" and in evening plans. They are back. Commons photos are asked for at the size shown (about 80 KB on a card instead of 300 to 500).
- Next batches: `data/quality/cover-swaps-<n>.json`, compared by eye, then `cover-swaps.mjs <n>`. Each batch needs the owner's yes for production.
- `place-photo` (paid Google photos) stays switched off.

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
| `rc3-catalogue.sql` | the 125 queued places: 100 kept, 17 hidden (an armed-forces club, villages, a nursery, a road tunnel, five places nobody can locate...), 8 moved |
| `rc3-events.sql` | 6 live events: 3 prices, 2 free entries, 1 last day, as their pages state. The third library of the zellige fair is not included: its page does not say entry is free |
| `rc3-agencies.sql` | contacts for 191 known agencies from their own websites (57 Instagram, 99 Facebook, 88 phones, 110 e-mails); 36 agencies and clubs found by search, not public |
| `rc3-places.sql` | the source and date of the 39 menus; time-of-day facts for 5 places, each with its page |
| `rc3-covers.sql` (last) | 11 covers replaced, none removed, see above |

The 8 uncertain events of RC2 stay unpublished: three trips contradict themselves on price or return day, one festival names no venue, one concert gives two dates, one is a professional meeting, one race does not say how the public can attend, one shows trade rates only.

## Release order (each step needs the owner's approval)
1. Backup of all public tables, outside the repository.
2. Migrations `20261228100000_event_evidence`, `20261228120000_time_and_menus` (one at a time; never `db push`).
3. The five data files, in this order: catalogue, events, agencies, places, covers.
4. `supabase functions deploy harvest-events`.
5. Web. **The web must come after the migrations**: it asks for columns they add.
6. Check: Discover, Feed, `/excursions`, a plan, an event, sign-in, a message; both switches still off.

## Going back, newest first
1. Web: the deployment live today (`11ca12b7`). Tested on the RC3 database: old client 12 of 12, messaging 9 of 9.
2. Function: deploy it again from `1dd13b9`. That code is identical to what runs in production, and a copy downloaded from production is in the backup. On the RC3 database it reads, finds and is reviewed as before; its automatic publishing (switched off) publishes nothing.
3. Data, each file's `rollback.sql`: covers, places, agencies, events, catalogue.
4. Migrations, each file's rollback: `20261228120000`, `20261228100000`. Export `event_decisions` and `agency_posts` first.

**Rehearsed** with `tools/local-supabase/rehearse-release.py` on production's own structure (3,072 definitions, no difference) and its own 31,073 rows, in a throwaway database without a network: after the whole way forward and back, all 85 tables and all 3,033 definitions and permissions are exactly as they were, and the release can go on again. The rehearsal found and fixed faults in the undo files: notes and 36 agencies left behind. It also checks that 1,144 covers go in and 1,144 come out, that no gallery changes, and that saving a place keeps its photo.
**Older steps:** `rehearse-older-undo.py` walks back the 13 migrations and the data files released since 25 December on the same copy. All 3,929 places return to the backup taken before RC2, and nobody's own content is lost. It replaces five older tests that assumed databases which no longer exist. What an old undo leaves different on purpose is listed in the script with its reason.

## Money
Every admin action that uses a paid service (agency posts, Inbox, Seed venues, Import from Google, Enrich, Grid harvester) now asks first. It names the service, says each run can be charged, and starts nothing until the person agrees. No price is quoted, because Purday does not know today's price or what is left of an allowance. Scheduled reading, automatic publishing and agency watching are off.

## Tests, 28 December
Unit suites 35 of 35. Every browser and server suite passes on this build: messaging, groups, joining, calls (sound, video, recovery), voice, events, agencies, outings, Feed, Discover, planner, exclusives, every page in three languages, typing and touch on phone sizes, 161 screen checks. The secret scan of the production build is clean. `check-planner.mjs` on the whole catalogue: no invented price, nothing known to be closed, nothing over budget.
Four checks were wrong and were corrected, not loosened: one took 1,300 DZD from a real menu for a guessed 300, one read the page while the loading screen faded, one did not wait for the inbox, one had real events that have since ended. One check (a night place without hours) failed once and then passed in every later run; the cause was not found.
Speed on this machine, short of memory that day: Discover settles in 3.1 to 5.4 s, other main pages in 1.1 to 2.4 s. The Discover query itself is not slower than before.

**After the photo revision** (same day) these ran again on the new build and pass: 35 unit suites, the release rehearsal on a fresh production backup, planner coverage, every page in three languages, 158 screen checks, Outings, events, agencies, planner, exclusives, messaging, call rules, touch, landscape and languages. New: `photos.mjs`, with the real catalogue. At the same depth Discover shows 58 photos by day and 49 at 22:20; the live site showed 51 to 52. All 11 new covers load with their credit. The sound, video and voice suites were not run again: nothing they use changed. The page suite failed once while the computer was slow (ten pages still loading) and passed when run alone. Commons photos usually arrive in about a second, but some took 5 to 17 while many were loading; a card then shows its category colour until the photo comes.

## Not tested
Real phones; collecting from real Instagram profiles; Meta's API; a live call between two people.

## Tipaza and Boumerdès: prepared, not started
Production has one place in each. The catalogue store already holds 821 records in Tipaza and 1,924 in Boumerdès, found while covering Algiers, none imported.
1. Owner's go for one wilaya, with a spending limit of zero.
2. Classify the stored records with `lib/inclusion.mjs`; nothing new is fetched.
3. Keep only places confirmed by an independent source (their own site, OpenStreetMap, an official list). Google is a lead, never the source.
4. A person checks 50 at random. Fewer than 48 right: fix the rule and start again.
5. Add as hidden, review, then make public in groups, each with its undo.
