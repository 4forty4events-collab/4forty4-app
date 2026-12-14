# Stage 6 acceptance — Safety layer & Live Outing Mode

Two lanes, built in this order deliberately: the visibility primitives first, then the
live layer that raises real-world exposure. A live outing puts people in the same physical
place; shipping that before there was any way to block someone would have been the wrong
sequence.

**Status: not yet verified on a device.** A verification pass has been run against
everything that can be checked without one, and it found and fixed eleven defects (listed
under "Verification pass" below). What remains genuinely needs hardware.

What HAS been executed:

| Gate | Result |
|---|---|
| `npm test` — 32 pure-logic assertions over progress / hours / companion / filters | **32 passed** |
| `npx tsc --noEmit` | **0 app errors** (127 pre-existing Deno edge-function errors, untouched) |
| `npx expo export --platform android` (production Metro + Hermes) | **succeeds**, 1904 modules |
| Babel compile gate over all 223 app files | **clean** |
| Live anon-role probe of the production REST API | RLS holds; public reads unchanged post-migration |
| `docs/stage6-installed-check.sql` against the live DB | **55 / 55 PASS** (chain through 20260829) |
| Live post-install probe, 4-migration batch | 25 / 27 PASS — 2 defects found |
| `20260903120000_grant_hardening` applied + probed | **30 / 30 PASS** — all findings closed |
| `map_experiences` clamp, run in the SQL editor | **6 / 6 PASS** — world-sized and antipodal-equator viewports return cleanly (both raised before the clamp); inverted min/max normalised; zero-area and pole-to-pole survive; normal viewport unaffected. All returned 0 rows, which is correct for a database with no live or public located outings yet — the test was that it does not raise. |

**Both migrations are APPLIED** (2026-08-29) and `docs/stage6-installed-check.sql`
returns **55/55 PASS** against the live database — every policy predicate, trigger,
function, grant and publication entry confirmed from the system catalogs.

A fixture-based behavioural harness was attempted and **abandoned**. It repeatedly failed
on the SQL editor's execution semantics rather than on anything in Purday: temp objects
not resolving across the editor's role wrapping, `RESET ROLE` not restoring privilege
under "Run and enable RLS", and role-scoped grants on the results table. Four separate
failures, none of them defects in the safety layer. It was deleted rather than left in the
repo looking authoritative. Behavioural verification lives in the device pass below, which
was always going to be required.

## How this validation runs

Same rules as Stage 5. During validation the only permitted change is a fix for an item on
this list that demonstrably fails. Anything else is written down and deferred.

### Verification pass — defects found and fixed after implementation

| # | Defect | Severity |
|---|---|---|
| 1 | `trip_presence` had no block filter — a blocked participant watched your live status change through the evening | security |
| 2 | `trip_presence` INSERT policy checked only `auth.uid() = user_id`, not roster membership — any signed-in user could POST presence into **any** trip id via PostgREST, bypassing `set_trip_presence` | security |
| 3 | `collaborative_trips`, `collections`, `review_reactions`, `user_badges`, `trip_ratings` were block-filtered in their RPCs but **not on the table** — a direct API read still returned a blocked person's public trips, collections, reactions, badges and ratings | security |
| 4 | RLS helper calls were not wrapped in a scalar subquery, so `blocked_user_ids()` could be re-evaluated **per row** instead of once per query — linear rather than constant cost on every feed page | performance |
| 5 | `user_radar_positions` retained precise user coordinates **forever** (pre-existing) | privacy |
| 6 | Unread-notification badge counted server-side without the hidden filter while the list filtered client-side — blocking someone left a badge that could never be cleared | correctness |
| 7 | `LiveOutingPanel` rendered Check in / Done / Skip / End and the presence picker to **every** viewer, including public-trip visitors, for whom all of them raise `not allowed` server-side | UX / silent failure |
| 8 | `completeStop`, `skipStop` and `setPresence` had no `onError` — a refused mutation did nothing and said nothing | silent failure |
| 9 | `end_outing` left presence rows behind, so a finished outing kept asserting "arrived"; the migration header also claimed presence was "self-expiring" when nothing expired it | correctness / honesty |
| 10 | Reviews and Q&A had **no report affordance at all** — reporting was reachable only from a moment's card | safety gap |
| 11 | `filterHidden` coerced `undefined` to `[]`, erasing the loading/empty distinction; `HiddenPeopleScreen` showed "you haven't hidden anyone" on a failed load | UX |

### Results

| Section | Result | Notes / defects raised |
|---|---|---|
| 0b. Stage-6 batch applied | **PASS** 2026-08-29 | Four migrations (`20260830` visibility graph, `20260831` map experiences, `20260901` post tags, `20260902` message requests) applied in order and confirmed live: all new tables, columns, functions, triggers, policies and FKs present; no drift against the pre-existing schema. Post-install probing then found two defects, fixed in a fifth migration, **`20260903120000_grant_hardening.sql`, applied 2026-08-29 and verified live (30/30 external checks pass).** (1) PostgreSQL grants EXECUTE to PUBLIC by default, so the consolidation's "tightened" grants on `is_profile_public`/`can_view_profile` narrowed nothing — both were still reachable by anon. No data was exposed (all profiles are `private`, so `search_people` returned empty), but the exposure would have opened the moment anyone became discoverable. (2) `map_experiences` returned 500 on a world-sized viewport — `st_makeenvelope` raises on an antipodal edge; the box is now clamped, **verified live 2026-08-29 across six degenerate viewport shapes**. (3) **A live unauthenticated write path**, pre-dating this batch: `advance_outing(uuid)` shipped in `20260802120000` as SECURITY DEFINER with no GRANT (so the PUBLIC default applied) and no internal authorization check. An anonymous POST to `/rpc/advance_outing` returned **204** against production — anyone holding a trip uuid could advance someone else's outing. Now revoked, plus a `can_edit_trip` check added in-body — **re-probed after applying `20260903`: the same anonymous call returns 401 `permission denied for function`.** A systematic sweep of all 15 ungranted SECURITY DEFINER functions confirmed this was the **only** unauthenticated writer; the rest self-gate on `is_admin()`/`auth.uid()` or are read-only helpers required by RLS policies. |
| 0. Migrations applied | **PASS** 2026-08-29 | Both applied via SQL editor. `stage6-installed-check.sql` 55/55 PASS. One defect found and fixed during apply: the migration shipped `= any ((select blocked_user_ids()))`, an InitPlan optimisation added during verification, which fails with 42883 — a parenthesised SELECT selects ANY's *subquery* grammar, so Postgres compared `uuid = uuid[]`. Reverted to the bare array form, with a DO-NOT comment at the definition. |
| 1. Block — read side | | |
| 2. Block — write side | | |
| 3. Mute and restrict | | |
| 4. Report a person | | |
| 5. Rate limit | | |
| 6. Live outing lifecycle | | |
| 7. Check-in verification | | |
| 8. Presence | | |
| 9. Realtime across two devices | | |
| 10. Battery and location | | |

---

## 0. Prerequisites — apply migrations IN THIS ORDER

Then run `docs/stage6-installed-check.sql`. It is a single read-only SELECT — no fixtures,
no role switching, no transaction — and confirms from the system catalogs that every
object, policy predicate, trigger, grant and publication entry actually installed. It
proves the wiring; it cannot prove behaviour. Behaviour is the device pass below.

Via the **Supabase SQL editor**. Never `db push` — the migration history is desynced and a
push would re-apply the 2026-07-09 batch to production.

Stage 5's four migrations are already applied (`a35b51e`). These two are new:

| # | File | Adds |
|---|------|------|
| 1 | `20260802120000_live_outing.sql` | trip `live`/`completed` status, `started_at`/`ended_at`, `trip_items.state`, check-in guard, `start_outing` / `check_in_stop` / `complete_stop` / `skip_stop` / `end_outing`, `trip_presence`, realtime on `trip_presence` **and `collaborative_trips`** |
| 2 | `20260829120000_safety_visibility.sql` | `user_blocks`, `user_mutes`, block-aware RLS on 17 tables, 5 insert guards, `block_user` / `mute_user` / `report_and_block`, `reports.reported_user_id`, DM fan-out limit |

They are independent of each other and can be applied in either order, but #1 before #2
matches the filename ordering the project uses everywhere else.

After applying, confirm:

```sql
-- live outing
select column_name from information_schema.columns
 where table_name = 'trip_items' and column_name in ('state','arrived_at','completed_at','checkin_verified');   -- expect 4
select proname from pg_proc where proname in
 ('start_outing','check_in_stop','complete_stop','skip_stop','end_outing','set_trip_presence','can_edit_trip');  -- expect 7

-- safety
select proname from pg_proc where proname in
 ('block_user','unblock_user','mute_user','unmute_user','is_blocked','blocked_user_ids',
  'hidden_user_ids','relationship_with','list_hidden_people','report_and_block');                                -- expect 10

-- both new tables are in the realtime publication
select tablename from pg_publication_tables
 where pubname = 'supabase_realtime' and tablename in ('trip_presence','collaborative_trips');                   -- expect 2
```

**The realtime check matters.** `collaborative_trips` was never published before — the
2026-07-03 realtime migration added `trip_messages` and `trip_items` only, because nothing
about the trip row changed mid-session. Live mode changes exactly that. If this row is
missing, starting an outing looks correct on the phone that pressed the button and does
nothing at all on everyone else's.

---

## 1. Block — the read side

Two accounts, A and B. A blocks B from B's profile (⋯ → Block).

Confirm B disappears from **all** of these for A, and A from all of them for B:

- Feed (moments **and** review-posts — they come from different tables)
- Stories tray, and the story viewer
- Comments and likes on any post
- Follower / following lists, and the follow counts stop including the severed edge
- Reviews and Q&A answers on a listing
- Blueprints shelf (`list_blueprints`)
- Live Pulse count (post as B while live; A's pulse total must not move)
- Activity feed
- The DM thread between them — it vanishes for both, and the conversations list drops it
- Trip workspace chat, **but not the roster**: a shared outing is not dissolved by a
  block, because the host invited both people. Only B's messages go.

Then confirm the follow edges are actually gone in the database, not just hidden:

```sql
select * from follows where (follower_id = '<A>' and following_id = '<B>')
                          or (follower_id = '<B>' and following_id = '<A>');   -- expect 0 rows
```

**The asymmetry check.** As B, confirm nothing anywhere says you were blocked. B should
see an absence, never a notice. Also confirm B cannot discover it by querying:

```sql
-- as B: the row naming B as the blocked party must be invisible to B
select * from user_blocks;   -- expect 0 rows (B sees only blocks B created)
```

## 2. Block — the write side

RLS hides content. These stop it being *created*, which is what keeps a notification from
firing. Run each as B against A, and expect a refusal, not a silent no-op:

```sql
insert into direct_messages (sender_id, recipient_id, body) values (auth.uid(), '<A>', 'hi');  -- 42501
insert into follows (follower_id, following_id) values (auth.uid(), '<A>');                    -- 42501
insert into post_likes (post_id, user_id) values ('<A post>', auth.uid());                     -- 42501
insert into post_comments (post_id, user_id, body) values ('<A post>', auth.uid(), 'x');       -- 42501
insert into story_likes (story_id, user_id) values ('<A story>', auth.uid());                  -- 42501
```

Then confirm **no notification reached A** for any of them.

The like and comment guards are the subtle pair: without them the row would be invisible
but the counter trigger and the notification generator would both already have run, so A
would get "someone liked your post" from a person they blocked.

## 3. Mute and restrict

- **Mute** B: B leaves A's feeds and stories, but B's *profile still opens normally* when
  A visits it. That difference from a block is the whole point — verify it, because it is
  what tells you mutes are not being enforced in RLS by mistake.
- B is not told, and B's ability to message A is unchanged.
- **Restrict** B: B's comments on A's posts are visible to B and to A, and to nobody else.
  Check from a third account C.
- Mute and restrict are one row: selecting one clears the other, never both at once.
- Blocking someone who was muted removes the mute (so it cannot silently survive an
  unblock). Confirm via Settings → Hidden people after unblocking.

## 4. Report a person

- ⋯ → Report on a profile, a post, a story, and a DM thread — all four reach the sheet.
- "Also block them" is checked by default; submitting does both in one call.
- Unchecking it files the report and leaves the relationship alone.
- `reports` gets one row with `target_type = 'user'` and `reported_user_id` set.
- Reporting yourself is refused (`reports_not_self`).

## 5. Rate limit

From one account, open threads with 20 different people inside an hour. The 21st is
refused with 42901 and the thread screen says *"You are messaging a lot of new people
right now"* — not a red error.

Then confirm a **long conversation with one person is never throttled**, however fast.
This is a fan-out limit, not a message-rate limit; if a rapid back-and-forth trips it, the
`recipient_id <> new.recipient_id` clause has been lost.

## 6. Live outing lifecycle

- **Start outing** appears only for an owner/editor, only on an outing that is not
  cancelled or completed, and only when it has at least one stop.
- Starting promotes the first stop to `current` and the hero shows a breathing LIVE badge.
- Re-starting an outing already in progress must **not** rewind it to the first stop.
- Complete pulls the next stop forward; skip does too, and strikes the title through.
- **End outing** closes anything still open as skipped — no stop is left stranded in
  `current` — and the summary sheet appears.
- A live outing never files under Memories, even if its `end_date` is yesterday (an outing
  that runs past midnight). A completed one moves to past **immediately**, on today's date.
- "Share a memory" from the summary opens the composer with the outing named, and the
  resulting post carries `trip_id`. Verify: `select trip_id from posts order by created_at desc limit 1;`

## 7. Check-in verification — the one that matters

Same shape as the Stage 5 live-post rule, and it must hold the same way.

- **At the venue** (within 300 m): check in → the stop reads *HERE NOW · CONFIRMED*.
- **Away from it**: check in → the arrival is still recorded, with an alert saying it
  could not be confirmed, and **no** confirmed mark. It must not silently pass.
- **Location denied**: the panel says so *before* you check in.
- Forgery — a client must not be able to mint a confirmed arrival:

```sql
update trip_items set checkin_verified = true where id = '<a stop on my trip>';   -- expect: unchanged
insert into trip_items (trip_id, venue_id, checkin_verified) values (...,true);   -- expect: stored false
```

Both are frozen by `trg_trip_items_guard_checkin`, which only the `check_in_stop` RPC
opts out of. Editing a stop's note or time must still work.

## 8. Presence

- The three chips set your state; tapping the active one clears it back to offline.
- Presence is **a word, never a position** — confirm no coordinate appears anywhere, and
  that `trip_presence` has no location column.
- People who have said nothing are not listed as "offline". Silence usually just means the
  app is closed, and rendering it as a status would make it read as information.
- A non-participant cannot write presence (`set_trip_presence` raises 'not on this outing').

## 9. Realtime across two devices

Both on the same outing, both with the workspace open:

- A starts the outing → **B's screen goes live without a refresh.** (This is the check
  that fails if `collaborative_trips` was not added to the publication.)
- A completes a stop → B's timeline advances.
- B sets presence → A sees it.
- A ends the outing → B leaves live mode.

Confirm only **one** realtime channel per trip in the network log. Live mode rides the
existing `trip:<id>` channel; a second subscription per trip would double connections for
no benefit.

## 10. Battery and location

- Backgrounding the app stops the location timer entirely — nothing survives leaving.
- Sitting still backs the interval off toward 120 s; walking snaps it back to 15 s.
- **Denying permission and then backgrounding/foregrounding must not resume polling.**
  This was a live defect in the pre-existing hook: the AppState listener closed over the
  status from its first render (always `'idle'`), so a denied permission still restarted
  the timer on every foreground and failed a fix each time. Fixed with a ref; re-test it.
- A planned (not live) outing costs nothing — no permission prompt, no timer.

---

## Known gaps — deliberately not built in Stage 6

Not defects; scope calls.

- **People search.** `SearchScreen` still searches venues and events only. Nothing leaks
  as a result — there is no people surface to filter — but spec §33's "users where
  discoverable" is not built.
- **Tag approval** (spec §15). No one can be tagged yet, so there is nothing to approve.
- **Message requests.** The permission ladder is contextual-open / existing-thread /
  earned-credit / blocked. There is no pending-request queue between "can message" and
  "cannot"; restrict deliberately does not create one.
- **Experience group chat archival** beyond status. Ending an outing moves it to past and
  the chat stays readable; it is not converted into a separate archived entity.
- **Admin moderation view of blocks.** `reports` carries the user target and the existing
  admin queue reads it, but there is no screen listing blocks per account.
- Background geofencing ("we'll notify you when you arrive") needs a dev build — Expo Go
  cannot run background location, and half-building it would be worse than its absence.

## Pre-existing findings, unchanged

- `harvest_runs` still has no definition in `supabase/migrations` (applied out-of-band).
  `venues` and `events` are in the same category — they are base tables created before
  this migration folder existed, and are referenced by 42 migrations.
