# RC3 release plan (prepared 26 Dec 2026, nothing applied or deployed)

Contains RC1 and RC2 plus events, organisers, event finding, voice notes, calls and the product audit.
All results below come from an isolated local Supabase with synthetic accounts, desktop Chrome and
phone-sized Chrome. No real phone, Safari or Firefox has been used.

**No preview was deployed.** A preview would read and write the production database, which lacks these
tables, so it would be neither isolated nor a fair test.

## Before starting

Run this in the SQL editor. It must return 0, or migration 3 stops (safely, changing nothing):
`select count(*) from events where end_time is not null and start_time is not null and end_time <= start_time;`

Set in Supabase (functions) and Cloudflare R2:

- `R2_PRIVATE_BUCKET_NAME`: a new private bucket for voice notes. Setup in `calls-and-voice-handover.md`.
- LiveKit secrets: set 26 Dec, key accepted. In LiveKit, turn off "Automatically create rooms on participant join".

## Order

SQL editor only, one at a time, never `db push`. Record each in the migration history afterwards.
The database goes first because the new web app asks for columns the old database doesn't have.

| # | Step | Undo |
|---|---|---|
| 1 | `20261225170000_event_status.sql` | same name in `supabase/rollbacks/` |
| 2 | `20261225180000_group_conversations.sql` | deletes all groups and group messages |
| 3 | `20261226100000_event_lifecycle.sql` | yes |
| 4 | `20261226110000_voice_notes.sql` | recordings need clearing from the bucket |
| 5 | `20261226120000_calls.sql` (calls stay **off** until `call_settings.enabled` is true) | yes |
| 6 | `20261226130000_organisers_and_harvest.sql` | keeps events, drops the directory |
| 7 | `tools/discovery/release/organisers.sql` (local file: public contact list) | `organisers.rollback.sql` |
| 8 | `tools/discovery/release/catalogue-quality.sql` (local file) | `catalogue-quality.rollback.sql` |
| 9 | Deploy functions `voice-note`, `harvest-events`, and `call-token` | redeploy without them |
| 10 | `npm run build:web`, `npm run scan:web`, Pages deploy to the 4forty4events account, `npm run verify:web` | Cloudflare: back to `4565fe7a` |

**Roll back in reverse**: web first, then 8 to 1. Calls and voice notes must be undone before groups,
because both refer to them.

## Evidence

`bash tools/local-supabase/e2e/all.sh` reseeds and runs every suite; `rollback*.mjs` run separately.

| Suite | Passed |
|---|---|
| Groups: server / screens / direct messages and outing chat | 39 / 43 / 9 |
| Voice notes | 39 |
| Calls | 43. One of the last 8 full runs had sound but no picture in the group call; not reproduced in the 7 since, cause unknown |
| Who can get a call token | 26 |
| Events lifecycle | 24 |
| Organisers and event finding | 35 |
| Journeys across features | 30 |
| Audit: screens × signed out/in × desktop/phone/320 px × EN/FR/AR | 161 |
| Live-table policy guard | 1 |
| Rollbacks: groups / voice and calls / organisers and catalogue | 7 / 6 / 5 |
| The app live today on the migrated database (steps 1-6 done, step 10 not yet) | 12 |
| Unit suites | 25 of 25 |
