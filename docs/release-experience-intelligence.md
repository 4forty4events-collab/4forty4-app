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

## Evidence, 29 December (local stack, headless Chrome)

38 of 38 unit suites. 35 browser and database suites, 890 checks, 0 failed: chat 53, evolve 35, touch 19, audit 161, photos 7,
expiry 28, event looks 13, notices 19, lifecycle 24, events 24, refine 19, journeys 31, joining 31, agencies 18, pages 2, steady 9, policies 1,
server 39, groups 43 + 9, newcomer 22, look 21, landscape 19, voice 39 + 16, calls 32 + 6 + 43 + 13, keyboard 94.
Most ran on the build one label change before the last; audit, voice, photos, expiry and keyboard ran on the last.
Not rerun: calls-video, calls-speed, calls-rules, join (server part), events-many, feed-speed (green on 28 December).

Wishes: 123 measured on 3,674 real places: 122 answered, 0 over a known budget, 0 known closed; a published price in the first eight answers 24% of the time.

Not proved here: real phones, a real call in production, the real private bucket.
