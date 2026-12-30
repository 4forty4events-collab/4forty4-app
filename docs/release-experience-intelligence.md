# Release: experience intelligence (branch `feature/experience-intelligence`)

The web app here is **not** in production; the database and two functions are. Live is still RC3 (`1f11d41`, web `77ff78c8`).

## Where each part stands, 29 December

| Part | State |
|---|---|
| Migrations `20261229090000`, `20261229100000`, `20261229110000` | **Live**, applied one at a time and checked |
| Functions `chat-photo` (new), `import-places` | **Live**. Photos stay off until the `VOICE_R2_*` keys are set. `import-places` is paid: not to be run without a decision |
| Web app | **Preview only**: https://preview-experience.purday.pages.dev |
| `osm-facts.sql`, `catalogue-fixes.sql` | Prepared and rehearsed, **not applied**, kept outside the public repository |

## To release the web app, once approved

1. Build from the approved commit: `npm run build:web`, `npm run scan:web`.
2. Deploy to the production branch (`--branch master`), then `npm run verify:web`.
3. **Undo:** promote deployment `77ff78c8` again. RC3 keeps working on the new database.

## To undo the rest

- Database: `supabase/rollbacks/20261229110000…`, then `…100000…`, then `…090000…`, newest first. The chat one removes replies, photos and outing cards sent since.
- Functions: delete `chat-photo`; deploy `import-places` again from `master`.

## Evidence, 29 and 30 December (local stack, headless Chrome)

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
