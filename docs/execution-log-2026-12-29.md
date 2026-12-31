# Execution log, 29 December 2026

Starting point: branch `feature/experience-intelligence`, `343b996`, two commits ahead of the remote, purday.app on RC3 (`77ff78c8`).

- Backup of production taken outside the repository and restored in a throwaway database: 93 tables, 31,696 rows, 5 accounts. All three migrations applied, undone and applied again there; every row and right came back.
- Applied to production, one at a time, each checked: `20261229090000`, `20261229100000`, `20261229110000`. Counts, call settings and switches unchanged.
- Functions deployed: `chat-photo` (new; now also refuses an upload while the keys can't open the private bucket), `import-places` (asks for and stores no photo). Deployed code compared with the repository: identical.
- Preview: https://preview-experience.purday.pages.dev (`20b922d5`, commit `0523487`). purday.app checked before and after: same files.

## 30 December, finishing

- The run stopped on the 29th at 08:14 inside `calls-video`, which had hung. Stopped, restarted: 30 of 30. The other suites not yet repeated passed too.
- Films made again on the current version with cleared photos only: `dist-local/videos/cleared` (tour 5 min 15 s, short 38 s, captions, `credits.md`). Places without a cleared photo show their category colour.
- Found while checking them: a place photo that failed to load left a blank square. Fixed in plans, outings, maps, collections and the place picker.
- Preview: https://preview-experience.purday.pages.dev (`75e2bfcd`). purday.app unchanged (`77ff78c8`).

## 30 December, release

- Every suite run again on the released code: all green (list in `docs/release-experience-intelligence.md`). One recovery check read the page too early; test corrected.
- 12:01 Algiers: purday.app moved from `77ff78c8` to `6100ae1f` (application code `e418a5d`). Visitor checks on purday.app: 62 / 60 / 62.
- Data, in one transaction with its own checks: 25 catalogue corrections and 8 of the 30 opening hours. The other 22 were typed between 2014 and 2022 and confirmed nowhere; the page would have stated them as fact.
- Not applied: the Dar Hassan Pacha photo move (changes two galleries, outside the 25).
- The tour no longer says "the next version".

## 30 December, Radar rights

- Migration `20261229120000`: `evaluate_radar_proximity` may be run by the server only. Live, recorded in the history. One function's rights changed; no definition, policy, table right or row did (compared before and after).
- New suite `e2e/radar-rights.mjs`, 16 of 16; with the old rights the same attacks succeed. Undo is in `supabase/rollbacks`, but it reopens the hole.

## 30 December, after the release

- Tested locally, not applied: `20261230090000_private_stays_private` (backlog 101). Chat, calls, groups, lifecycle and the comment rule pass with it.
- On the preview (`492216f4`), not on purday.app: source and OpenStreetMap credit under opening hours (102); language files start with the app, are asked for again after a dropped download, and guests can choose a language (103).
- `app-groups` failed after a run that stopped half way left its group behind; it now clears its own leftovers first. Same result with and without the new migration.

## 30 December, privacy fix

- Migration `20261230090000` live and recorded. Changed: rights on four functions, one rule (comments readable, same meaning), one new schema with one function. No table right, trigger or row changed (95 tables compared).
- The review before applying found it incomplete: `is_trip_editor`, `trip_role` and `is_trip_participant` still answer anyone. Fix written and tested (backlog 104), not applied: it was not part of what was approved.
- On this PC, busy with other programs, some timing checks failed at random with and without the change; each suite was repeated alone until it ran fully green.

## 30 December, outing privacy and second release

- Migrations `20261230100000` and `20261230110000` live and recorded. The second was added because the first left three routes open: `taggable_people` listed a whole outing to anyone who named it in a post, and two refusals differed for people who were on it. Live checks 55 of 55; 95 tables unchanged.
- To undo: the `110000` rollback first, then `100000`. Either reopens what it closed.
- 18:06 Algiers: purday.app moved from `6100ae1f` to `55cd5350`, the same files as preview `492216f4`. Visitor checks on purday.app: 62 / 60 / 62.
- The French Radar failure was OpenStreetMap's mirror answering 504, reproduced without Purday. Radar with failing servers: `e2e/radar-osm.mjs`, 30 of 30 in three languages.
- Several runs stopped on this PC's connection (the same page took 2 to 16 s); each was repeated until a complete run was clean.

## 30 December, last two privacy gaps (not applied, waiting for approval)

- Written and tested on the test copy: `20261230120000_no_answers_in_others_names` (backlog 105) and `20261230130000_post_outing_private` (106). Production was only read.
- Found while tracing them: the same door told who had blocked whom, whether someone had earned chat, and that an outing was a surprise; two people's posts carrying one outing id showed they were there together. An earlier note here and in the handover said the id showed only the author's own tie: wrong.
- `e2e/contact-post-rights.mjs`: 25 of 54 pass without the fixes, 54 of 54 with them. `sql/live-contact-posts.sql` (cancels itself): 5 of 28 without, 28 of 28 with, on functions whose fingerprints equal production's.
- Rehearsal caught two faults in the script before it went anywhere: production keeps two functions with Windows line endings, and a function changed in two steps was refused half way. Both fixed, rehearsed again.
- Undo compared line by line: functions, rights, rules, triggers, tables and rows identical to before.
- Production has 2 posts, neither with an outing: applying it changes no existing row.

## 31 December, last two privacy gaps closed in production

- Migrations `20261230120000` and `20261230130000` live and recorded, in that order, from the files in `dist-local/approval` (sha256 compared first).
- Live checks: 28 of 28, 55 of 55, and the new `sql/live-regression.sql` 61 of 61 (locally 57 of 61 without the first fix).
- Compared with the snapshot taken just before: 97 tables identical in content, call settings and schedules identical; 7 functions new or changed, 11 triggers, one table with its rule, insert right removed on `message_requests` and `post_tags`. Nothing else. All equal to the final test copy.
- Backup: `purday-backups/2026-12-31-before-post-privacy`. No web deploy.
- My first attempt to run the checks side by side locked the command's temporary login for a few minutes; the database itself was idle and the site unaffected.
- Backlog 107 was wrong and is closed: guests are refused by `are_friends`.
- `sql/call-check.sql` now gives a verdict per call and asks for a report from both phones; `connected_at` alone is set by either one.

## 31 December, smaller downloads

- purday.app moved from `55cd5350` to `4506f637`: the build of preview `10a6ae40`. All 211 files are the same app as before once unpacked (only `privacy.html` differs as served, because Cloudflare hides its email address on the domain).
- Secret scan clean on the unpacked build. 28 of 28 scripts whole on purday.app; nine pages in three languages 30 of 30; Edge, Chrome (first, returning, offline) and Firefox open.
- Asked for gzip only, Cloudflare unpacks and sends the files whole but uncompressed. One such visit to /search stalled on this PC's line; four repeats were complete.
- Rollback: Cloudflare, Pages, `purday`, Deployments, `55cd5350`, Rollback.
