# Release: experience intelligence

**Live on purday.app since 30 December 2026, 12:01 Algiers time.** Application code `e418a5d` (later commits touch only tests and documents), deployment `6100ae1f`, main script `index-e093f207…`. Before it: RC3, deployment `77ff78c8`.

## Where each part stands, 30 December

| Part | State |
|---|---|
| Web app | **Live**, the same files that were tested on the preview |
| Migrations `20261229090000`, `20261229100000`, `20261229110000` | **Live** since 29 December |
| Functions `chat-photo`, `import-places` | **Live** since 29 December. Photos stay off until the `VOICE_R2_*` keys are set. `import-places` is paid: not to be run without a decision |
| 25 catalogue corrections | **Applied**: 21 towns, 2 kinds, 2 doubles hidden (nothing deleted; no saved place, outing, message or other row referred to either) |
| Opening hours from OpenStreetMap | **8 of 30 applied**: typed since 2023, or confirmed elsewhere. 22 held: typed between 2014 and 2022 and confirmed nowhere; one of them is contradicted by another listing |
| The Dar Hassan Pacha photo move | **Not applied**: it changes two galleries and was not among the 25 |

Before and after were compared row by row: 33 places changed, 8 credits added, nothing else.

## To undo

- **Web:** promote deployment `77ff78c8` again. RC3 works on the new database.
- **Data:** `undo.sql` in the backup folder `2026-12-30-before-data` (rehearsed on a copy of production: every row back as it was).

## To undo the rest

- Database: `supabase/rollbacks/20261229110000…`, then `…100000…`, then `…090000…`, newest first. The chat one removes replies, photos and outing cards sent since.
- Functions: delete `chat-photo`; deploy `import-places` again from `master`.

## Evidence, final round on the released code, 30 December (local stack, headless Chrome)

38 of 38 unit suites. Chat 53, groups 43 + 9, server 39, voice 39 + 16, keyboard 94, calls 43 + 32 + 6, recovery 13 + 9 + 13, rules 28, video 30, speed 10,
journeys 31, joining 31 + 52, lifecycle 24, refine 19, steady 11, newcomer 22, notices 19, expiry 28, events 24 + 4, event looks 13, agencies 18 + 27, harvest 51,
pages 2, policies 1, look 21, touch 19, landscape 19, evolve 35, photos 7, audit 179: 0 failed. One recovery check failed once: it read the page's log before the
last step was noted. The test was corrected and passed twice.
Visitor checks: preview 62 / 60 / 62 and, after the release, purday.app 62 / 60 / 62 in English, French and Arabic.

## Earlier evidence, 29 and 30 December

38 of 38 unit suites. Every browser and database suite is green, the six left over on the 29th included.

On the final app code (30 December): steady 11, journeys 31, joining 31, photos 7, touch 19, refine 19, lifecycle 24, landscape 19,
audit 179, evolve 35, newcomer 22.
On the build just before it, which differs only in how a failed place photo looks: calls-video 30, calls-rules 28, calls-speed 10, join (server) 52, events-many 4.
On 29 December, not repeated since: chat 53, expiry 28, event looks 13, notices 19, events 24, agencies 18, pages 2, policies 1, server 39,
groups 43 + 9, look 21, voice 39 + 16, calls 32 + 6 + 43 + 13, keyboard 94.

Failures met on 30 December and their causes: three suites pressed or expected something another suite had left behind, two read the page before
it was ready. All were faults of the tests, corrected and run again. One real fault was found while checking the films and fixed: a place photo
that failed to load left a blank square in a plan.

Feed, second visit with the browser's own cache: everything asked for has arrived after about 1.1 s on the preview, 1.6 s on purday.app
(one reading each, same evening). `feed-speed` itself switches that cache off, so on a slow line it measures the 600 kB script instead.

Wishes: 123 measured on 3,674 real places: 122 answered, 0 over a known budget, 0 known closed; a published price in the first eight answers 24% of the time.

Not proved here: real phones, a real call in production, the real private bucket.
