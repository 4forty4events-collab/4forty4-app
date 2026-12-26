# Call connection release

**Released 26 Dec 2026** from `feature/call-connection` @ 009c63d. Web deployment `107ae7eb`.
- Database: `20261226220000_call_connection`, `20261226230000_outing_voice`. Functions: `call-token` (v4), `voice-note` (new).
- `call_settings` not touched: identical before and after.
- A call says connected, and its timer runs, only once the other person's sound arrives. After 20 seconds without it: a clear failure
  with "Try again". Fewer trips to the server; the calling library loads before it is needed.
- Why it was slow (production logs): an iPhone's network took 3 to 5 s per trip and the app made 4 or 5 one after another.
- Measured locally, pressing call until both hear, plus answering: both on poor networks about 40 s before, 11 s after; broadband 5.3 s, now 3.9 s.
- Voice messages in one-to-one, group and outing chats are released but hidden until private storage exists (`calls-and-voice-handover.md`).
- Checked live: signed-out pages, files match the build, access rules as real accounts in a transaction that was rolled back.
  Not tested: a signed-in call on the live site, real phones, Safari, the real voice bucket.

Undo: web back to `aa01ac66` (that version passed 43 of 43 call checks on the new database and function, so nothing else has to
follow). Then, only if needed: `call-token` from `0099ed8`, `20261226230000_outing_voice.rollback.sql`, `20261226220000_call_connection.rollback.sql`.

# Calls and mobile release

**Released 26 Dec 2026** from `feature/calls-and-mobile` @ 7186d64. Web deployment `aa01ac66`.
- Database: `20261226200000_calls_everywhere`. Function: `call-token`.
- **On:** one-to-one, group and outing calls, sound and video, inside the limits in `calls-and-voice-handover.md`.
- Tested on the local copy with a real LiveKit server and Chrome's test camera; phone keyboards were simulated.
  Not tested: real phones, Safari, a signed-in call on the live site.
- Not live: voice messages (need a private bucket). Nothing rings while the site is closed.

Undo, in this order:
1. Video off: `update call_settings set video_allowed = false;`  Back to outings with sound only: also `allowed_kinds = '{outing}'`.
2. Web: Cloudflare Pages, back to `753af79a` (tested on the changed database).
3. Only if needed: redeploy `call-token` from `c298ed0`, then `supabase/rollbacks/20261226200000_calls_everywhere.rollback.sql`
   (rehearsed: gives back exactly the previous functions).

# Joining outings release

**Released 26 Dec 2026** from `feature/join-and-participate` @ c298ed0. Web deployment `753af79a`.
- Database: `20261226015026_public_profiles_read_only` (applied separately), then `20261226160000_join_outings`. No function changed.
- **Outing calls are ON**, sound only: `enabled = true`, `allowed_kinds = {outing}`, `video_allowed = false`.
- Not yet done: a call between two real accounts on the live site (the owner is doing it).

Undo, in this order:
1. Calls off, ending live ones within a minute: `update call_settings set enabled = false;`
2. Web: Cloudflare Pages, back to `71d33b4d` (it was tested on the changed database).
3. Only if needed: `supabase/rollbacks/20261226160000_join_outings.rollback.sql`. People who joined stay; chat stays closed to outsiders.

Backups are outside the repo. Both the full backup and the data snapshot were loaded into a throwaway database to prove they restore.

# RC3 release

**Released 26 Dec 2026**, calls switched off: steps 1-6, function `call-token`, web deployment `19947239`
(branch `release/calls` @ 2618bb2). A verified backup was taken first and is kept outside the repo.
**Not released:** organiser list, catalogue changes, functions `voice-note` and `harvest-events`, the voice-note
bucket, and the calls setting below.

## Next: outing sound calls only (prepared, not released)

`20261226140000_call_scope.sql` makes the switch open outing calls with sound only. The database refuses every other
call and the token allows no camera. Order: this migration, then `call-token`, then the web app, then
`update call_settings set enabled = true;`. Undo it (its rollback also switches calls off) before undoing calls.
Wider later: `update call_settings set allowed_kinds = '{direct,group,outing}', video_allowed = true;`

# Plan as approved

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
| Who can get a call token | 32 |
| Outing sound calls only, in browsers | 6 |
| Events lifecycle | 24 |
| Organisers and event finding | 35 |
| Journeys across features | 30 |
| Audit: screens × signed out/in × desktop/phone/320 px × EN/FR/AR | 161 |
| Live-table policy guard | 1 |
| Rollbacks: groups / voice and calls / organisers and catalogue | 7 / 6 / 5 |
| The app live today on the migrated database (steps 1-6 done, step 10 not yet) | 12 |
| Unit suites | 25 of 25 |
