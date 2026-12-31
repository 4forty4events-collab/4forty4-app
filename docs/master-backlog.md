# Purday master backlog

One list for the whole product. **Part 1** is everything still to do, each with its state,
what it waits for and how we will know it is finished. **Part 2** is the record of what was
delivered, item by item, with evidence; its numbers never change.

Nothing is called finished because code exists. The words mean:
**Open** not started · **In work** · **Built** code exists, not fully tested ·
**Tested** built and proved on this computer, not on purday.app · **Live** on purday.app and
checked there · **Owner** waits for something only the owner can do · **Approval** a production
change that needs a yes.

Production today: Cloudflare deployment `4506f637` (31 Dec 2026), rollback `55cd5350`. Branch `feature/experience-intelligence`;
`master` is behind it (`1f11d41`, 28 Dec).

**Milestone from 31 December: Purday works reliably for real people on real devices.** No new features until it is reached.
Order: `## Next` below. Proof: `docs/real-device-evidence.md`.

Standing limits: scheduled collection, automatic publishing and agency watching stay off; no paid
collection or service; no Google photo service; Import from Google not used until 56 is fixed; no
Tipaza or Boumerdès import; call settings untouched; Google-origin covers are swapped, never
removed together; no production database, data, function or web change without a new yes.

# Part 1: still to do

**Since 31 December, growth comes first: see `docs/growth-progress.md`.** Reliability continues beside it.

## Next: reliability, in this order

| Order | What | Why now | Needs |
|---|---|---|---|
| 1 | Two-phone session (58, 82, 108) | nothing about phones or calls is proved | two people, two phones, about 30 minutes |
| 2 | Repair what the session finds, only that | the point of the session | approval to publish |
| 3 | Events run down (87): 48 showing on 31 Dec, 19 on 7 January, 9 on 4 February | a visitor next week finds a thin list | list ready: 23 checked by hand in `events-checked-2026-12-31.md`, 12 of them over by 3 January; the owner's yes to publish |
| 4 | Faults on people's phones are invisible | a blank page would reach us only if somebody writes | built and tested, `fault-screens.md`; approval to publish the website, and one small migration for the counts |
| 5 | A regular, tested backup | a loss between two changes would not be recoverable from ours | fresh copy made and restored on 31 Dec; Supabase's free plan keeps none; photos have no second copy; the owner chooses the plan |
| 6 | Calls and messages do not reach a closed app (69) | the largest gap in calls once they connect | alerts for messages, outings and missed calls built and tested, `closed-app-alerts.md`; approval. Ringing on a closed phone: after 1 |
| 7 | One group used for a day by three people (83) | never used in production | sheet ready: `three-person-group-test.md`; three people |

Not before the milestone: 61, 62, 66, 68, 88, 89, new shelves or screens. 41, 50 and 55 go on only as single checked corrections.

## A. The owner's instructions of 28 December

These came as a short list. Only the list reached this project: any longer version written
elsewhere has not been seen, so the acceptance criteria below are my reading of it.

| # | Item | Status | Depends on | Finished when |
|---|---|---|---|---|
| 70 | Discover: "This evening" becomes "Around you"; Tonight stays | Live 30 Dec | nothing | between 17:00 and 21:00, and as "next" in the afternoon, the section reads Around you in EN, FR and AR; nearest first when the location is shared; says plainly when it is not; Tonight unchanged from 21:00; no second "Around you" on the page |
| 71 | Discover: "View all" on every shelf, and better category browsing | Live 30 Dec | nothing | every shelf of places has View all; it opens the same list in full, pages to the end, survives a refresh and a shared link; kinds can be switched, sorted and limited to open now; phone and desktop; three languages |
| 72 | Hidden gems without hotels | Live 30 Dec | nothing in the app; a database rule only if other apps read it | no hotel in Hidden gems on Discover, its View all, or the Feed, by stored category or by name; checked on the real catalogue |
| 73 | Feed: photo-led editorial event posts, each event with its own look | Live 30 Dec, tested: looks checked on real event screens (`eventlooks` suite) | openly licensed photos, since 0 of 61 live events has one | events in the Feed lead with a picture or a designed poster; a photo of a destination says it is one and names its author; different kinds look different; same event always looks the same; no invented fact |
| 74 | Outings: photo-led presentation | Live 30 Dec | 73 | organised outings and people's outings lead with the picture; facts readable without opening; no movement while loading |
| 75 | Finished events leave public discovery by themselves; organisers keep their history | Live 30 Dec, tested, with the boundary minute in the app and in the database (`expiry.mjs`) | nothing | one end rule for every public list, search, map, saved list and shelf, tested at the minute an event ends; page still opens and says it is over; organiser's page and organiser tools still list it |
| 76 | Experience intelligence: plain-language search, filters, recommendations, combinations | Live 30 Dec, tested: 123 of 123 collected wishes and 32 of 32 written ones recognised; prices and hours are the ceiling (`docs/catalogue-gaps.md`) | richer catalogue (50) sets the ceiling | a sentence in EN, FR or AR becomes filters the person can see and remove; results obey them; what cannot be known is said; "dinner then a view" gives a timed plan in that order; measured by 77 |
| 77 | Persistent scenario library, run against the real catalogue | Live 30 Dec, tested: `tools/scenarios` (measure.mjs, judge.mjs, gaps.mjs, all.sh), 155 wishes | nothing | library kept in the repository, grows without repeats, runs with one command, reports failures by cause, fixed ones stay fixed |
| 78 | ChatGPT-assisted research, 48 hours, in the owner's browser | **Stopped** by the owner, 28 Dec 21:42. Really received: 62 scenarios in 4 batches, plus 61 sentences and 24 rules before; about an evening, not a 48-hour study | ChatGPT's own limits and terms | what was asked and used is recorded; nothing private sent; nothing claimed that did not run. See the note under this table |
| 79 | Feed is slow to open (over 8 s seen) | Live 30 Dec (second visit 2.7-4.4 s live, 1.0-1.7 s new build served locally) | nothing | cause measured, before and after figures on the same machine, no block waits for another it does not need |
| 80 | Event times: 00:00 for events with no known hour, and events that began days ago listed as coming (was 59) | Live 30 Dec | nothing | no 00:00 where the hour is unknown; "Coming up" lists only what is still to come; every place that prints an event time tested |

Note on 78: OpenAI's terms forbid automated extraction, so the owner ended it. New scenarios come only from
answers the owner pastes, our own writing, or public sources. `tools/scenarios/research/log.jsonl` is the record.

## B. Known faults and unfinished requests

| # | Item | Status | Depends on | Finished when |
|---|---|---|---|---|
| 11, 20 | First visit still heavy (1.96 MB of script; about 15 catalogue calls) | Open, part live | 79 shares the cause | first words and last call measured again and lower |
| 15 | Unknown addresses open Discover without a word | Live 30 Dec | explicit addresses for screens that only have automatic ones | a wrong address says so and offers Discover; no working address breaks on refresh |
| 41 | Google Maps covers: replaced one at a time | Running: 24 done, 989 left | openly licensed or owners' photos | each swap looked at, credited, reversible; never hidden together |
| 50 | Few opening hours (735), menus (39) and prices (6) among about 3,100 places | Open: the planner's real limit | 8 hours from OpenStreetMap applied 30 Dec; 22 held (typed 2014-2022, no second source) |
| 55 | About 2,640 public places never had a photo | Open | as 41 | as 41 |
| 56 | Paid "Import from Google" copies Google photos without the photographer | **Fixed, function live** 29 Dec | `import-places` asks Google for no photo and stores none; deployed code compared with the repository. Still paid: not to be run without a decision |
| 57 | A Dar Mustapha Pacha gallery photo is titled Dar Hassan Pacha; some descriptions show "&amp;amp;" | Text live 30 Dec; photo move held (changes two galleries) | codes shown as characters; the photo moves to its own palace in `catalogue-fixes.sql` |
| 60 | Demonstration video (5 to 8 minutes), a short version, script, captions, thumbnail | **Done** 29 Dec: tour 5 min 14 s, short 38 s, captions, script, thumbnail in `dist-local/videos` (not in the repository). Made by `tools/demo-video`. Before publishing them: see the note under this table | the screens of section A settled | files delivered, showing only real screens |
| 61 | Compare the AI model with OpenAI and Gemini | Open | Owner: an OpenRouter key on this computer; costs a little | table of the same requests on each model, with cost |
| 62 | Live broadcasts | Open, plan only | a decision on cost | `docs/live-video-architecture.md` |
| 63 | Direct and group chat: reply, edit, photos, typing, online or last seen, sending an outing | Database and function live 29 Dec; web live 30 Dec | photos stay off until the two `VOICE_R2_*` keys are set |
| 64 | Tell people when an event they saved is cancelled, postponed or moved | Database live 29 Dec; web live 30 Dec | 19 checks; the live site already shows the notice with its title |
| 65 | Radar: similar places, and why each is suggested | Live 30 Dec | nothing | each reason is a stored fact |
| 66 | Maps still use public OpenStreetMap servers | Open | a tile provider: cost decision | `docs/infrastructure-backlog.md`, INFRA-1 |
| 68 | Admin tools are English only | Open, low | nothing | same words check as the visitors' screens |
| 69 | Nothing arrives while the site is closed (no web push) | Open | Owner: a real phone to prove it; Approval | a notice reaches a phone with the site closed |
| 81 | `trip_messages` gives more table rights than it needs (row rules refuse them already) | **Done**, database live 29 Dec | nothing | rights removed, chat suite passes |

Note on 60, 30 December: a second set with cleared photos only is in `dist-local/videos/cleared`, with its photo credits. It has no Google photo and is the one to publish, after the release.

Note on 60: the videos show the version on the branch, not what is on purday.app today, and some place photos
come from Google Maps (item 41), so their rights are open. Publish after the release, once the owner accepts that.
The voice is Windows' own; the script has the times for a person to record over it. Accounts on screen are invented.

Found while filming, fixed on the branch 29 Dec: Reply and Edit put the cursor in the message box; "this afternoon"
is shown as "Afternoon", not as an hour nobody said; an outing still loading no longer says "No stops yet".

## C. Built and live, never proved in real use

| # | Item | Status | Depends on | Finished when |
|---|---|---|---|---|
| 58 | Calls: no production call has ever connected (5 attempts, before the fix) | Owner | two people, two devices | one call of each kind connects; `calls.connected_at` is filled |
| 82 | Real phones: iPhone, a modest Android, mobile networks. Browser phone sizes do not count | Owner | phones | list in `docs/calls-and-voice-handover.md` and the release notes done on each |
| 83 | Group conversations: 0 exist in production | Owner | three real people | one group used for a day |
| 23 | Voice notes: live but hidden | Owner | two `VOICE_R2_*` keys on the server | one note sent and heard on two phones |
| 84 | Device notifications: 0 devices registered | Owner | native build, FCM and APNs | one notice received |
| 85 | Exclusives: the shelf is live and empty | Owner | a real offer from a real place | one published and claimed |
| 86 | Store payment details: real rows are shown to buyers | Owner | nothing | the owner confirms the accounts are theirs |

## D. Supply and accounts only the owner can open

| # | Item | Status | Depends on |
|---|---|---|---|
| 87 | Event supply: 61 now, 24 last beyond 3 January. Collection is off, so the list runs down | Owner | a yes to read organisers' pages again and publish what is checked |
| 33 | "Timedouine Outdoor" has no date | Owner | its real date |
| 34, 51 | Instagram reading | Owner | a Meta app: `IG_GRAPH_TOKEN`, `IG_BUSINESS_USER_ID` |
| 42 | DZ Event's free official feed | Owner | an account there |
| 88 | Tipaza, Boumerdès | On hold | an explicit go |
| 89 | iPhone and Android apps | Not started for release | store accounts, 82 |
| 90 | Wishes with typing slips, everyday words or exceptions were not understood | Live 30 Dec | unseen wishes understood: 73% before, 83% after on a new set; 38 of 38 unit suites |
| 91 | "Near the metro" could not be checked | Live 30 Dec | 19 metro and 37 tram stops from OpenStreetMap; buses and cable cars still unknown, and said |
| 92 | "For 2 hours" was read as two people | Fixed, live 30 Dec | unit test |
| 93 | Outings: on a very slow connection late pictures pushed the list 300 px | Fixed, live 30 Dec | `steady.mjs`, a fifth order with answers after 5 and 7 seconds |
| 94 | Map page: chosen distance white on lime; category names in lower case | Fixed, live 30 Dec | the audit now also runs with location on |
| 95 | 559 addresses showed the map's grid code; 21 places the town "Algiers Metro" | Live 30 Dec; 21 towns corrected in the data | `streetAddress`, `townOf` |
| 96 | A place that is gone gave one bare line | Fixed, live 30 Dec | says so, offers search; a failed load offers to try again |
| 97 | Guests' searches asked for people and were refused (401) | Fixed, live 30 Dec | `preview.mjs` |
| 98 | Feed: the author's link sat inside the card's button (screen readers reach only one of them) | Fixed, live 30 Dec | found by the accessibility check on real posts; now two controls side by side |
| 99 | A place photo that failed to load left a blank square in plans, outings, maps, collections and the place picker | Fixed, live 30 Dec | every photo refused: each stop shows its category colour |
| 100 | Anyone could move another person's Radar position and send them notices | Fixed in production 30 Dec | `radar-rights.mjs` 16 of 16; refused with the public key on the live database |
| 101 | The database answered questions the app never lets anyone ask: a private Passport, who restricted whom, who edits an outing | Passport, restrictions and `can_edit_trip` closed in production 30 Dec | `20261230090000`; checked on the live database as guest, other person, restricted person, author and server |
| 104 | Who is on an outing, and in what role, could be learnt by people who are not on it | Closed in production 30 Dec | `20261230100000` and `20261230110000`; five routes, two of them found while checking; `sql/live-private-rights.sql` 55 of 55 on the live database |
| 105 | A signed-in person could learn from an error message whether two others have written to each other, or blocked each other (needs both ids) | Closed in production 31 Dec | `20261230120000`; `contact-post-rights.mjs`: fails without it, passes with it; see `docs/security.md` |
| 106 | A published post carries the id of the outing it was written from, private ones included: two posts with the same id show people were there together | Closed in production 31 Dec | `20261230130000`; the link moves to `post_outings`, readable by the author and the people on the outing; no app change |
| 107 | `are_friends` was said to answer guests about any two people | Closed, was wrong: guests are refused on the live database | asked with the public key 31 Dec: 401; see `docs/security.md` |
| 108 | A genuine call between two phones has never been proved | Owner: two people, two phones, 10 minutes | `docs/two-phone-call-test.md`, checked with `sql/call-check.sql` |
| 102 | 328 places use OpenStreetMap data without its credit; hours did not say where they came from | Live 30 Dec | credit and source under the hours, three languages |
| 103 | French and Arabic words started downloading after the app; one dropped download left the visit in English; a guest could not choose a language | Live 30 Dec | `language.mjs` 15 of 15; French 0.8 s after the app instead of 1.8 s on a slowed line |

# Part 2: record of what was delivered

## Evidence base (25 Dec 2026)

- Signed-out route sweep of purday.app, 28 routes × 390 px and 1440 px, headless Chrome
  (`scratchpad/drv/sweep.mjs`): every route renders; no console exceptions on real routes;
  no horizontal page overflow at either width; every tall page scrolls to its bottom.
- Two-account messaging acceptance in production (A on purday.app, B on the deployment URL):
  all checks passed, see `memory/overnight_run_2026_12_25.md`.
- Catalogue: 3,929 venues, 11 events (0 upcoming, latest July 2026), 0 organizers, 4 auth users.

## P0 — breaks trust or blocks a new user

| # | Item | Status | Evidence / note |
|---|---|---|---|
| 1 | Bad or stale place link showed the raw database error ("Cannot coerce the result to a single JSON object") | **Live** (25 to 28 Dec) | now "Listing not found." (EN/FR/AR); network failures get a translated retry message |
| 2 | Signed-out Notifications showed "You're all caught up" + "Mark all as read" (reads as an empty account) | **Live** (25 to 28 Dec) | sign-in prompt, same pattern as Messages |
| 3 | New conversation took 15–30 s to reach an open inbox | Done (prod) `57d3cd9` | Realtime inbox, measured 1.0–1.5 s |
| 4 | Events page empty: 0 upcoming events | **Live** 26 Dec, see 35 | see P1-9; honest empty state stays until real events are verified |

## P1 — essential, poorly integrated, or missing

| # | Item | Status | Evidence / note |
|---|---|---|---|
| 5 | No unread indicator for messages anywhere outside the inbox | **Live** (25 to 28 Dec) | live badge on desktop menu, Discover and Feed headers; mutes respected, blocks by RLS |
| 6 | Phones could reach Messages only from the Feed header | **Live** (25 to 28 Dec) | Messages icon beside the bell on Discover |
| 7 | "Request sent… waiting" banner stayed after the request was accepted | **Live** (25 to 28 Dec) | clears once the thread has messages |
| 8 | Thread missed my own messages written elsewhere (accepted request, other device) until the 30 s poll | **Live** (25 to 28 Dec) | thread also listens to INSERT where sender = me |
| 9 | Event ingestion pipeline | **Live** (25 to 28 Dec) | Parser + ingester + new refresh tool (`events-refresh.mjs`: sold_out/cancelled/postponed/verified from the source page, 'gone' reported, SQL for review). Ingester now holds dates whose page text contradicts the structured time (Nboujiw: text 23:00 vs 22:00/20:30), already-started and sold-out dates. Trips no longer show a distance to the organiser's office; destination only when the source states it (fixes past Oued Bibi / Tizeghbane trips too). Event-status migration adds `sold_out`. 33 event unit tests; isolated 12 + 11 checks. Review: `docs/rc2-migration-review.md` §2–3 |
| 10 | Group conversations outside outings | **Live** (25 to 28 Dec) | Critical NULL-role hole fixed; unsend clears previews; ownership can't be orphaned (trigger for every departure incl. account deletion; creator deletion no longer deletes the group; owner-only 'Make owner'). 76 isolated checks pass (99 total). Local Supabase stack ready in `tools/local-supabase/` (schema-only dump, group migration only, 6 synthetic accounts, 14-row matrix) — needs WSL2 + Docker Desktop installed by an administrator. Review: §1, §4 |
| 11 | First visit is slow: main script 2.25 MB uncompressed (~600 KB compressed), Discover paints at ~6 s here | Partly done, live | FR/AR catalogs (16% of the entry) now load on demand: entry 2.26→1.96 MB, gzip 597→534 KB; English visitors fetch no catalog chunk (verified). Next: react-dom/RNW are fixed cost; start-up fan-out of ~15 discover calls remains. 29 Dec: first download 648 KB live, 673 KB on the preview (+4%, the new features). 31 Dec: Cloudflare compresses in passing and badly (main script 615 KB); packed fully before the deploy it is 483 KB (`scripts/web/pack-scripts.mjs`, run by `scan:web`). First words after 690 KB instead of 839 KB. Live 31 Dec as `4506f637` (rollback `55cd5350`). A browser without Brotli (before about 2017) gets the files unpacked: 2.18 MB instead of 607 KB for the main script. Tried and dropped: loading the place page separately saves only 4% and can show a spinner |
| 12 | Store product image 404 (an Unsplash URL in admin-entered product data) | No change needed | card already shows its gradient + wordmark behind a failed image; the URL is the owner's product data |
| 13 | Being added to an outing: notification exists (trip_invite) | Done (prod, Dec 15) | — |
| 18 | White-screen crash: realtime topic reused while the old channel was still closing ('cannot add postgres_changes callbacks after subscribe()') | **Live** (25 to 28 Dec) | reproduced on preview via fast in-app navigation (Radar → Tonight); not reproduced by normal clicks on production. `lib/realtime/topic.js` gives every subscriber its own topic (Tonight, DM thread, outing). Replay: 12 screens, 0 errors |
| 19 | Bottom sheets stretched edge to edge on desktop | **Live** (25 to 28 Dec) | centred 600 px column, backdrop still covers the screen (country picker, saved-place menu checked at 1366) |
| 20 | Discover start-up requests | Partly done, live | profile loaded once per user (was twice, plus hourly token refresh); active-travelers fallback only when suggestions are empty. Signed-in Discover: 29 → 28 requests for A (cold graph, fallback still needed), more for accounts with suggestions. Remaining: 7 discover calls are on-screen shelves (lower ones already lazy) |
| 21 | Outing chat silently capped at the newest 50 messages | **Live** (25 to 28 Dec) | "Load earlier messages" widens by 50; realtime cache key unchanged. Largest real outing chat has 18 messages, so the button's press is not yet exercised on real data |
| 22 | Place review summary averaged only the first 20 reviews | **Live** (25 to 28 Dec) | uses trigger-kept totals when there are more; "Show more reviews" pages by 20 (production has 1 published review) |

## P2 — quality, accessibility, polish

| # | Item | Status | Evidence / note |
|---|---|---|---|
| 14 | Touch targets under 24 px (hitSlop is ignored on web) | **Live** (25 to 28 Dec) | shared `TAP` 32 px minimum; re-sweep: 0 small targets on Saved, Search, Plan, Share, Feed at 390/1440 (only Leaflet's own attribution links remain) |
| 15 | Unknown paths silently land on Discover | Deferred | a `*` route would also catch screens on automatic paths (e.g. `/DmThread?…`) and break their reload; needs explicit paths first |
| 16 | `markThreadRead` fires twice on open | **Live** (25 to 28 Dec) | fires only when an incoming message is unread |
| 17 | Messages inbox refresh relies on a 15 s poll as the fallback | Keep | deliberate safety net |

## Platform tracks

| Track | Status | Note |
|---|---|---|
| Calls | Released 26 Dec, **on**: direct, group and outing, sound and video | 1:1, group and outing calls work browser to browser on a local LiveKit server. LiveKit secrets set 26 Dec; token rules tightened (26 checks); off by default. TURN, mobile networks and native apps untested. Live streaming not started (`docs/live-video-architecture.md`) |
| Push to devices | Blocked | server pipeline live; needs a device build + FCM/APNs verification |
| Real-phone testing | Blocked | emulation only so far; list kept in the completion report |
| trip_messages TRUNCATE/UPDATE grants | Needs approval | RLS refuses updates already; revoke is hygiene |

## Product mission, 25-26 Dec (all local; release order in `docs/release-rc3.md`)

| # | Item | Status | Evidence / note |
|---|---|---|---|
| 23 | Voice notes: direct, group, outing | Released but hidden; **Blocked** (owner): the server has the bucket name, not the two `VOICE_R2_*` keys | 39 + 16 checks; not tried on a real phone or the real bucket |
| 24 | A published event could not be found | **Live** (25 to 28 Dec) | publishing stored no end, Events required one. 24 checks |
| 25 | Exclusives have a home on Events; claim takes one real place | **Live** (25 to 28 Dec) | journeys suite, live drop. Waiting-list text no longer promises an SMS nothing sends |
| 26 | Catalogue rule: 155 hidden, 148 reclassified, 110 flagged of 3,877 | **Live** 26 Dec, replaced by 37 | apply, reapply and exact undo tested on 303 synthetic rows with the same ids |
| 27 | Organiser directory and event finding | **Live** 26 and 28 Dec | 35 checks; 18 real organisers scanned, 67 finds, local only |
| 28 | Event to outing in one tap; outings page leads to Events | **Live** (25 to 28 Dec) | dates carried over, including multi-day trips |
| 29 | First visit follows the device language (FR/AR) | **Live** (25 to 28 Dec) | was always English |
| 30 | Back did nothing on a page opened from a link | **Live** (25 to 28 Dec) | `lib/leave.js`, all screens |
| 31 | Blank block on events without a photo; prices without separators; organiser form showed raw category codes; 137 unlabelled button roles; chat box read as AI-only | **Live** (25 to 28 Dec) | audit 161 of 161 |
| 32 | Realtime stops for everyone if a policy function is closed to signed-out visitors | Guarded | found when my own grant change caused it; `policies.mjs` now fails on it |
| 33 | "Timedouine Outdoor" in production has no date | **Blocked** (owner) | needs the real date |
| 34 | Instagram reading | **Blocked** (owner) | needs the owner's Meta app; public pages are used meanwhile |

## Discover platform, 26 Dec (branch `feature/discover-rc2`; details in `docs/release-discover-rc2.md`)

| # | Item | Status | Evidence / note |
|---|---|---|---|
| 35 | Zero upcoming events | **Live** 26 Dec: 61 published, 21 held | cause found; 366 sources read, 82 events verified twice and ready; scheduled reading, off by default |
| 36 | Discovery leftovers classified, one reason per record | Done (local) | 7,146 records in `data/quality/audit/` |
| 37 | Catalogue decisions refreshed: hide 186, recategorise 144, ask 125, fix 9 towns | **Live** 26 Dec (replaces 26) | apply and exact undo rehearsed on all 3,877 |
| 38 | Misleading covers: 12 off, 2 replaced | **Live** 26 Dec | looked at one by one |
| 39 | Agency offers: 12 of 695 "current" ones print a future departure | Done (local) | rules in `lib/offers.mjs` |
| 40 | Discover by kind of day out; trips around Algeria | **Live** 26 Dec | EN, FR, AR |
| 41 | Covers from Google Maps: replace one by one, never remove together (owner, 24 and 28 Dec) | **Running**: 24 replaced, 989 public ones left | rights still open; swaps with `cover-swaps.mjs` |
| 42 | DZ Event has a free official API | **Blocked** (owner) | needs the owner's account; its pages are read meanwhile |
| 43 | Covers are stored at full size (one is 4.1 MB) | **No change needed** | delivered as AVIF at the size shown: 16 KB on cards, 45 KB on pages (24 of 24 measured) |
| 44 | Event reader: ranges without a year, per-departure price and return, hall in the text, repeats, contradictions | **Live** 28 Dec (RC3) | 82 judged pages: nothing wrong published, 3 held too strictly |
| 45 | "Listed on" names the agency, though the page is a listing site's | **Live** 28 Dec (RC3) | organiser, listing and booking are separate |
| 46 | An event hall is matched only by exact name | **Live** 28 Dec (RC3) | by name without accents or punctuation, in the same town |
| 47 | 125 listings queued; 8 uncertain events | **Live** 28 Dec (RC3); the 8 events stay unpublished | 100 kept, 17 hidden, 8 moved; the 8 events stay unpublished |
| 48 | Planner saw only the first 1,000 of 3,094 places | **Live** 28 Dec (RC3) | the area counts had the same limit |
| 49 | About 510 invented category prices shown as "≈" | **Live** 28 Dec (RC3) | hidden in the app, rows kept |
| 50 | Few hours (735), menus (39) and prices (6) | Open: the planner's real limit | needs owners, menus read from own sites, or people's reports |
| 51 | Instagram on a schedule | **Blocked** (owner) | Meta app: `IG_GRAPH_TOKEN`, `IG_BUSINESS_USER_ID` |
| 52 | Outings page moved while loading (292 to 665 px), so taps missed | **Live** 28 Dec (RC3) | fills in from the top; `steady.mjs`, four orders of slow answers |
| 53 | A missing import builds without a word and crashes its screen | Guarded | `scripts/undefined-names.test.mjs` |
| 54 | Paid admin actions started on one tap | **Live** 28 Dec (RC3) | asks first, names the service |
| 55 | About 2,640 public places never had a photo | Open | needs owners' own photos or openly licensed ones |
| 56 | Paid "Import from Google" still copies Google photos into storage, without the photographer | Open (switch or change it before it is used again) | asks before it runs, since RC3 |
| 57 | A gallery photo of Dar Mustapha Pacha is titled as Dar Hassan Pacha; some descriptions show "&amp;amp;" | Open | seen on 28 Dec |
| 58 | No call in production has ever been recorded as connected (5 attempts, 26 Dec, before the fix) | Open: needs one real call between two people | `calls.connected_at` |
| 59 | Feed sidebar "Coming up" shows 00:00 and events that began days ago | Now 80 | seen live 28 Dec |

## Requests found undelivered on 28 Dec (current state in Part 1)

Found by reading every request since 14 December against the code and production. Items already numbered above are not repeated.

| # | Item | Status | Note |
|---|---|---|---|
| 60 | Demonstration video (5 to 8 minutes) and short version, with script, captions, thumbnail | **Done** 29 Dec | see Part 1 |
| 61 | Compare the AI model with OpenAI and Gemini | **Not run** | `scripts/ai-model-eval.mjs` is ready; needs an OpenRouter key locally and costs a little |
| 62 | Live broadcasts | **Not built** | plan only, `docs/live-video-architecture.md` |
| 63 | Direct and group chat: reply, edit, photos, typing, online or last seen, sending an outing | Tested locally, see Part 1 | text, places, events, voice, unsend, read receipts and mute exist. Replies and reactions exist in outing chats only |
| 64 | Tell people when an event they saved is cancelled, postponed or moved | **Not built** | statuses are shown; no such notice exists |
| 65 | Similar places and reasons in Radar | **Not built** | asked 24 and 25 Dec |
| 66 | Map tiles and Around here still use public OpenStreetMap services | Open | INFRA-1, before real traffic |
| 67 | `master` was 126 commits behind production | **Done** 28 Dec | fast-forwarded to `1f11d41`, the released commit; no deployment started |
| 68 | Admin tools are English only | Open | visitors' screens are translated |
| 69 | Nothing rings and no notice arrives while the site is closed (no web push) | **Not built** | no device is registered in `push_tokens` |

## Release candidates

- **RC1 (preview, verified):** items 1, 2, 5–8, 11 (partial), 14, 16. Commits `0ac3d4b`, `a28c4ac`, `2df6450`, `1fea851` on `design/foundation`; previews prelaunch + prelaunch-b. No database change.
  - Two-account check on preview: B sends → A's Messages badge "1 unread" in 1.3 s on Discover, also on the Feed header; opening the thread cleared it and B saw "Seen"; unsend emptied A's thread live; DB back to 0 DMs / 0 requests / 0 message notifications, 85 trip messages.
  - Signed-out: `/notifications` and `/messages` show sign-in prompts; `/p/venue/<missing>` and `/p/venue/not-a-uuid` show "Listing not found."; 0 console errors.
  - French chosen → page renders in French from the separate chunk; reset to English.
- **RC2 (preview, in progress):** RC1 plus items 9, 10 (hidden), 18–22. Commits `d8f48b4`, `0b7c9c3`, `2fae458`, `8cf419f`, `a4a3e79`, `83c6286`, `87e902b`. Release blockers: (1) group end-to-end + Realtime on the local stack — needs WSL2 + Docker Desktop installed by an administrator; (2) Nboujiw times unconfirmed (0 rows to publish); (3) production approvals per `docs/rc2-migration-review.md` §6. Commits since `70803bf` are not deployed anywhere — no preview deploys until the integrated RC2.
  - Signed-in acceptance (A on prelaunch, B on prelaunch-b): Profile numbers match the database for both; B's Outings list, an outing's Itinerary/Decide/Money tabs, Radar, Tonight, Right now, Blueprints, Calendar, Settings, Search, Enquiries, Store, Safety all render with 0 failed requests and 0 errors; A's empty Outings and Saved show honest empty states; A saved a place → stored as favourite → moved to Wishlist → removed, database back to 0.
  - Not tested: Radar scan (needs a location permission prompt), creating an outing, groups end to end (migration), real phones.
  - **25 Dec, evening:** blocker (1) cleared. Group conversations pass all 14 rows on the local stack (39 + 43 + 9 + 7 checks); three migration defects found and fixed. See `docs/rc2-migration-review.md` §4.
