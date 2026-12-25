# RC2 database review — group conversations, event status, Nboujiw events

25 Dec 2026. **Nothing in this document has been applied to production.** The previews
use the production database, so no migration was applied there either. All testing ran
on an isolated, in-process Postgres 17 (PGlite) built from production's own table
definitions and RLS policies, with made-up users and no production data
(`supabase/tests/isolated/`).

| Item | File | Rollback | Isolated tests |
|---|---|---|---|
| Group conversations | `supabase/migrations/20261225180000_group_conversations.sql` | `supabase/rollbacks/20261225180000_group_conversations.rollback.sql` | 64 checks, pass |
| Event status | `supabase/migrations/20261225170000_event_status.sql` | `supabase/rollbacks/20261225170000_event_status.rollback.sql` | 11 checks, pass |
| Nboujiw events (2 rows) | `tools/discovery/data/events/events-sites-2026-12-25.sql` | `…/events-sites-2026-12-25.rollback.sql` | 11 checks, pass |

Full output: `supabase/tests/isolated/results-2026-12-25.txt` (86 passed, 0 failed).

---

## 1. Group conversations

### Defect found and fixed during this review

**Severity: critical (would have been exploitable on day one).** In the first draft,
`add_group_members` and `remove_group_member` checked the caller's role with
`if v_role not in ('owner','admin') then raise …`. For someone who is not in the group,
`v_role` is NULL, `NULL not in (…)` is NULL, and PL/pgSQL treats NULL as false — so the
check never fired. Any signed-in user who knew a group's id could:

- remove any non-owner member from it, and
- add people they know to a group they don't belong to.

Fixed by making both checks NULL-safe (`v_role is null or …`, and a non-member *target*
is refused too). Proof the tests catch it: run against the first draft, 17 checks fail
(the stranger removes a member, and everything downstream breaks); against the fix, all
pass.

Two smaller changes in the same pass:

- **Unsend clears the preview.** A group notification shows "Name: message…". If the
  sender deleted that message, the text stayed in everyone's notifications. Notifications
  now carry the message id, and a delete trigger removes any notification still showing
  it (same rule 1:1 messages already follow).
- Listing yourself among the people to add is ignored instead of failing the whole
  create. The client never sends it, but the server shouldn't depend on that.
- Client: `lib/notifications/links.js` keeps `messageId` out of the screen params (and so
  out of web addresses), like `actorId`. Unit-tested.

### Security review

| Area | How it's enforced | Tested |
|---|---|---|
| Reading | RLS on all three tables: rows visible only when `is_group_member()` (SECURITY DEFINER, avoids policy recursion — same pattern as outings) | non-member reads 0 rows from each table; removed member loses access immediately; anon has no access |
| Membership changes | No INSERT/UPDATE/DELETE grant on `group_members` or `group_chats` for clients. Only the RPCs change them | direct insert → 42501; self-promotion by UPDATE refused; member can't delete the group |
| Who can be added | `can_add_to_group(actor, target)`: follow in either direction, an existing 1:1 conversation, or a shared outing; never someone blocked either way. Not callable by clients | stranger refused; someone who blocked you refused even though you follow them; refusal leaves no half-made group |
| Roles | owner > admin > member. Owner alone changes roles; admins add/remove members but not the owner or other admins; nobody removes the owner | member can't add/remove/change roles; admin can't remove owner |
| Ownership transfer | Owner leaving passes ownership to the longest-standing admin, else the longest-standing member. Last person out deletes the group and its messages | admin became owner; last-out deletion |
| Sending | Insert policy: `sender_id = auth.uid()` and member. Column-level insert grant (no `created_at`/`id` spoofing). No UPDATE: messages can't be rewritten. Delete only your own | spoofed sender refused; edit refused; can't delete others' messages |
| Blocks | A blocker doesn't see the blocked person's messages (RLS) and gets no notification from them; the blocked person isn't told | all three |
| Rate limit | 30 messages / minute / sender (BEFORE INSERT trigger, `42901`) | 31st refused |
| Size | 32 members max (create and add) | 33 refused |
| Notifications | One unread `group_message` per group per person, refreshed not stacked; muted members and blockers get none; `group_added` once per added person; read clears it; leaving/removal deletes that group's notifications | all |
| Realtime | `group_messages` added to `supabase_realtime`; Realtime applies the SELECT policy per subscriber, so only members receive rows | publication membership verified; **per-subscriber delivery not testable without a Supabase stack** |

### Effect on existing messaging and outing chat

The migration creates new tables and functions only. The one change to an existing object
is the notification type rule: it is dropped and re-created with the same 16 types plus
`group_message` and `group_added`. Verified in isolation:

- 1:1 messages still send and still notify; outing chat still posts for participants and
  stays hidden from non-participants; both remain in the Realtime publication.
- every existing notification type is still accepted; unknown types still refused.
- No existing trigger, policy, function or table is altered. The client only shows groups
  when the tables exist (verified hidden on the previews today).

**Lock note:** re-creating the check constraint scans `notifications` once under a brief
exclusive lock. The table is small; expect well under a second.

### Rollback

Deletes group notifications first (otherwise restoring the old type rule fails on them),
restores the 16-type rule, drops the three tables (which also removes `group_messages`
from the publication) and the functions. Tested on a database holding groups and group
notifications: succeeds, 1:1 messages and other notifications intact. **Data loss: every
group, membership and group message.**

---

## 2. Event status

Adds `status text not null default 'scheduled'` (check: scheduled / cancelled / postponed)
and `last_verified_at timestamptz`. Additive.

| Check | Result |
|---|---|
| Existing rows | all become `scheduled`, `last_verified_at` null |
| Re-run | safe (`if not exists`) |
| Bad value | refused by the check |
| `discover()` | returns `to_jsonb(e.*)`, so events now carry `status` with no function change. The client already reads `e.status ?? 'scheduled'` (`lib/feed.js`), so screens work before and after |
| Inserts that don't mention status (admin form, organiser portal, ingesters) | still work, get `scheduled` |
| Frontend statuses (`lib/events/status.js` on real rows) | expired → ended; cancelled → cancelled (wins over live); upcoming with no end → upcoming, never "live" |
| Public read / anon write | read unchanged; anon can't change status |
| Production dependants | only `discover()` uses `e.*`; no view, function or positional insert depends on the column list (checked in production's catalog) |
| Rollback | drops both columns, rows intact. Data loss: recorded statuses |

**Lock note:** `add column … default` with a constant default is a metadata-only change
in Postgres 11+; no table rewrite. The check constraint validates the 11 existing rows.

---

## 3. Nboujiw event rows

The 25 Dec crawl of 529 venue websites found one that publishes structured events:
Nboujiw (travel agency, Hussein Dey; venue `a525b03f…`). I re-read its page today and
compared every field.

### What changed from the first draft (3 rows → 2 rows)

| Problem in the first draft | Fix in the ingester (not hand-edited rows) |
|---|---|
| Departure of 24 Dec 23:00 UTC (00:00 Algiers, 25 Dec) has **already left** and the page marks it **SoldOut**. It would have shown as "happening now" | events that have started, and sold-out dates, are reported, not inserted |
| `city` was omitted, so the column default wrote **Algiers**. The page says Tamanrasset | city = the town the page names; explicit null when it names none |
| Duration 6–7 days. The programme is "Jour 1 … Jour 08" | calendar days in Algiers time, first and last included → 8 |
| Source `http://www.nboujiw.com/…` now redirects to `https://nboujiw.com/…` | the final address is stored (stable re-run key) |
| `duration_days` is NOT NULL in production; single-day events would have written `null` and failed | single-day events write 1 |

### The two rows, field by field

| Field | Row 1 | Row 2 | Source (page JSON-LD, re-read 25 Dec) |
|---|---|---|---|
| title | TAMANRASSET - TASSILI HOGGAR | same | `name` |
| start | 2026-12-31 21:00 UTC (22:00 Algiers) | 2027-01-15 19:30 UTC (20:30 Algiers) | `startDate` |
| end | 2027-01-07 00:00 UTC | 2027-01-22 00:00 UTC | `endDate` |
| duration_days | 8 | 8 | programme Jour 1–8 |
| price / currency / is_free | 90000 / DZD / false | same | `offers.price`, `priceCurrency`; availability InStock |
| category | tourism | tourism | multi-day trip |
| city | Tamanrasset | Tamanrasset | `location` |
| venue_id | Nboujiw (organiser / departure point) | same | crawled from that venue's own site |
| organizer_id | null — Nboujiw has no organiser account | | |
| status | scheduled (column default once migration 2 is applied) | | `EventScheduled` |
| source_url / source_name | https://nboujiw.com/fr/events/tamanrasset-tassili-hoggar · nboujiw.com | same | final URL |
| description | Nboujiw's own programme text (French); no phone numbers or emails | same | `description` |
| cover_image_url | image hosted on api.nboujiw.com | same | `image` |

**Duplicates:** production has 0 rows from this site, title or venue. Both rows share the
page but differ in start time; the unique index `events_source_url_start_uniq (source_url,
start_time)` exists in production and every insert has `on conflict … do nothing`.
Re-running inserts nothing (tested).

**Rollback:** deletes exactly these two rows by source + start time; another row from the
same site survives (tested).

**Works with or without migration 2** (tested both).

### Points for your judgement before publishing

- **Source inconsistency:** the programme text says "Départ d'Alger à 23h"; the
  structured start times are 22:00 and 20:30 Algiers. The rows keep the structured times.
  The end times (00:00 UTC) are a little before the "arrivée 7h00" in the programme.
- **Location on cards:** event cards show the venue name ("Nboujiw") as where, and distance
  is measured to the agency in Hussein Dey, not Tamanrasset. The title names the
  destination, but "1 km away" on a Sahara trip could mislead. Honest fix (not built):
  for tourism events, show "Organised by Nboujiw · Tamanrasset" and no distance.
- **Price basis:** the page states 90,000 DZD without saying per person; `price_type` is
  left empty rather than guessed.
- **Content rights:** the description and cover image are Nboujiw's own, shown with a
  "Listed on nboujiw.com" link. This is the first-party route you authorised for venues,
  but it is the first event to use it; you may prefer to drop the image or shorten the text.
- **Freshness:** availability can change (row 2 could sell out). Nothing re-checks yet;
  `last_verified_at` exists for that once migration 2 lands.

---

## 4. Preview end-to-end testing — what could and couldn't be done

The previews (prelaunch, prelaunch-b) use the production database, so neither migration
was applied there. No local Supabase stack is possible on this machine (no Docker).
A Supabase **branch** would give an isolated copy, but branches are billed compute — a
paid service, so not created.

| Verified | How |
|---|---|
| All SQL behaviour: RLS, RPCs, triggers, notifications, rate limit, rollback, event rows | isolated Postgres 17, signed-in users simulated per statement (`set role authenticated` + JWT claim), exactly as PostgREST does |
| Client hides groups while the tables don't exist | previews, signed in |
| Event screens with and without `status` | client defaults to `scheduled`; `discover()` passes the column through; status logic unit-tested on real-shaped rows |
| Notification links for group types | unit test |

| **Not verified** | Needs |
|---|---|
| Group screens end to end (create, add, chat, roles, leave) with accounts A and B | migration applied somewhere the app can reach |
| Realtime delivery of group messages to members only | same |
| PostgREST error messages as the screens display them | same |
| A cancelled event rendering on the previews | migration 2 applied + a test event |

Options, your call: (a) a Supabase branch (paid, deleted after testing); (b) Docker on
this machine for a local stack (free); (c) apply in production behind the existing hidden
UI and test with A and B before anything is visible — lowest effort, but it is a
production change.

---

## 5. Remaining risks

1. Realtime per-subscriber filtering for `group_messages` is untested (relies on Supabase
   applying the SELECT policy, as it does for 1:1 and outing chat today).
2. If a group owner deletes their account, membership rows cascade away without the
   hand-off — the group keeps working but has no owner (nobody can add, rename or change
   roles; people can still chat and leave). Low impact; fix with an AFTER DELETE trigger
   if wanted.
3. `can_add_to_group` counts any past 1:1 message as a relationship, including one the
   other person never answered. Matches how DMs work today; tighten if you prefer
   follows-only.
4. Group notifications have no push delivery yet (same pipeline status as other types).
5. The Nboujiw points above (distance on cards, content rights, freshness).

---

## 6. Exact production changes that would need approval

In this order, each separately:

1. **Apply** `supabase/migrations/20261225170000_event_status.sql` (2 columns on `events`).
2. **Apply** `supabase/migrations/20261225180000_group_conversations.sql` (3 tables, 13
   functions, 3 triggers, notification type rule +2 types, Realtime publication +1 table).
3. **Record** both in the migration history (as done for the December batch — never
   `db push --include-all`).
4. **Run** `tools/discovery/data/events/events-sites-2026-12-25.sql` (2 rows into
   `events`), after the points in §3 are settled.
5. **Deploy** RC2 to purday.app (groups become visible to signed-in users only once
   step 2 exists; nothing else is gated).

Rollbacks for 1, 2 and 4 are listed at the top and were tested.
