# Purday master backlog

One prioritised list for the whole product. Updated as work lands; nothing here is claimed
beyond the evidence column. Status: **Done (prod)** live on purday.app · **Done (preview)**
merged on `design/foundation`, on prelaunch previews, awaiting a release candidate ·
**Open** · **Blocked** (needs owner action, credentials or money) · **Needs approval**
(production migration or data change).

Production today: Cloudflare deployment `77ff78c8` = `release/discover-rc3` @ `1f11d41` (28 Dec 2026).
Rollback: `11ca12b7` (= RC2).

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
| 11 | First visit is slow: main script 2.25 MB uncompressed (~600 KB compressed), Discover paints at ~6 s here | Partly done, live | FR/AR catalogs (16% of the entry) now load on demand: entry 2.26→1.96 MB, gzip 597→534 KB; English visitors fetch no catalog chunk (verified). Next: react-dom/RNW are fixed cost; start-up fan-out of ~15 discover calls remains |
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
| 59 | Feed sidebar "Coming up" shows 00:00 and events that began days ago | Open | seen live 28 Dec |

## Asked for and still not delivered (whole history reconciled 28 Dec)

Found by reading every request since 14 December against the code and production. Items already numbered above are not repeated.

| # | Item | Status | Note |
|---|---|---|---|
| 60 | Demonstration video (5 to 8 minutes) and short version, with script, captions, thumbnail | **Not started** | asked 25 Dec, twice; to be made once the app is stable |
| 61 | Compare the AI model with OpenAI and Gemini | **Not run** | `scripts/ai-model-eval.mjs` is ready; needs an OpenRouter key locally and costs a little |
| 62 | Live broadcasts | **Not built** | plan only, `docs/live-video-architecture.md` |
| 63 | Direct and group chat: reply, edit, photos, typing, online or last seen, sending an outing | **Not built** | text, places, events, voice, unsend, read receipts and mute exist. Replies and reactions exist in outing chats only |
| 64 | Tell people when an event they saved is cancelled, postponed or moved | **Not built** | statuses are shown; no such notice exists |
| 65 | Similar places and reasons in Radar | **Not built** | asked 24 and 25 Dec |
| 66 | Map tiles and Around here still use public OpenStreetMap services | Open | INFRA-1, before real traffic |
| 67 | `master` is 126 commits behind production | Open | fast-forward possible; owner's go |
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
