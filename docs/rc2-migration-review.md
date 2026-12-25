# RC2 database review — group conversations, event status, Nboujiw events

25 Dec 2026, second pass the same day (ownership, local stack, event fixes). **Nothing in this document has been applied to production.** The previews
use the production database, so no migration was applied there either. All testing ran
on an isolated, in-process Postgres 17 (PGlite) built from production's own table
definitions and RLS policies, with made-up users and no production data
(`supabase/tests/isolated/`).

| Item | File | Rollback | Isolated tests |
|---|---|---|---|
| Group conversations | `supabase/migrations/20261225180000_group_conversations.sql` | `supabase/rollbacks/20261225180000_group_conversations.rollback.sql` | 76 checks, pass |
| Event status | `supabase/migrations/20261225170000_event_status.sql` | `supabase/rollbacks/20261225170000_event_status.rollback.sql` | 12 checks, pass |
| Nboujiw events | **HELD — 0 rows to publish** (`tools/discovery/data/events/events-sites-2026-12-25.sql` + `.report.json`) | — | pipeline format tested on a fixture, 11 checks |

Full output: `supabase/tests/isolated/results-2026-12-25.txt` (99 passed, 0 failed).

**Release blockers (summary — detail in §4–§6):**

1. Group conversations have **not** been tested end to end in the app, with live Realtime
   delivery. That needs the local Supabase stack, which needs Docker Desktop + WSL2 —
   **an administrator must install them** (this account is not one). Everything else for
   the local run is ready (`tools/local-supabase/`).
2. Nboujiw rows are held: the page contradicts itself on departure times. Publishing
   needs a confirmed time (from the operator or a person checking), not a guess.
3. Production approvals (§6) — none given yet, none requested in this pass.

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

### Ownership can no longer be orphaned (second pass)

Two problems, both from how accounts are deleted (`delete_my_account` deletes the
`auth.users` row and lets foreign keys cascade):

- **Worse than reported first:** `group_chats.created_by` was `on delete cascade`, so the
  *creator* deleting their account would have deleted the whole group and everyone's
  messages. Now `on delete set null`: the group outlives its creator.
- The owner's membership row cascading away skipped the hand-off in `leave_group`,
  leaving an owner-less group nobody could manage.

**Mechanism now:** one `AFTER DELETE` trigger on `group_members`
(`group_member_departed`) runs for *every* way a member goes — leaving, removal, account
deletion, several at once. While anyone is left, the group has exactly one owner: the
longest-standing admin, else the longest-standing member (ties by id, deterministic).
When nobody is left, the group and its messages go. `leave_group` no longer carries its
own copy of this logic.

**Deliberate hand-over:** `transfer_group_ownership(group, member)` — owner only, to a
current member; the old owner becomes an admin. In the app: "Make owner" on a member in
the group info sheet, with a confirmation (EN/FR/AR).

Tested (12 checks): member can't take ownership; can't hand to a non-member; transfer
leaves exactly one owner and the old owner loses owner powers; owner's account deleted →
longest-standing admin owns it; creator's account deleted → group survives, next member
owns it and can manage it; owner and the only admin deleted in one statement → remaining
member owns it; removing a member never moves ownership; everyone's accounts deleted →
group and messages gone; invariant: no remaining group without an owner.

### Security review

| Area | How it's enforced | Tested |
|---|---|---|
| Reading | RLS on all three tables: rows visible only when `is_group_member()` (SECURITY DEFINER, avoids policy recursion — same pattern as outings) | non-member reads 0 rows from each table; removed member loses access immediately; anon has no access |
| Membership changes | No INSERT/UPDATE/DELETE grant on `group_members` or `group_chats` for clients. Only the RPCs change them | direct insert → 42501; self-promotion by UPDATE refused; member can't delete the group |
| Who can be added | `can_add_to_group(actor, target)`: follow in either direction, an existing 1:1 conversation, or a shared outing; never someone blocked either way. Not callable by clients | stranger refused; someone who blocked you refused even though you follow them; refusal leaves no half-made group |
| Roles | owner > admin > member. Owner alone changes roles; admins add/remove members but not the owner or other admins; nobody removes the owner | member can't add/remove/change roles; admin can't remove owner |
| Ownership | Trigger keeps exactly one owner while anyone remains (leave, removal, account deletion); deliberate owner-only transfer; creator deletion never deletes the group; last person out deletes it | 12 checks above |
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
from the publication and the ownership trigger) and the 15 functions. Tested in isolation
on a database holding groups and group notifications: succeeds, 1:1 messages and other
notifications intact. **Not yet tested on the local Supabase stack with app-created data**
(matrix row 14). **Data loss: every group, membership and group message.**

---

## 2. Event status

Adds `status text not null default 'scheduled'` (check: scheduled / cancelled / postponed /
**sold_out**) and `last_verified_at timestamptz`. Additive. `sold_out` was added in the
second pass so the availability refresh (§3) can record what a source page says; the app
shows "Sold out" until the event ends.

| Check | Result |
|---|---|
| Existing rows | all become `scheduled`, `last_verified_at` null |
| Re-run | safe (`if not exists`) |
| Bad value | refused by the check; `sold_out` accepted |
| `discover()` | returns `to_jsonb(e.*)`, so events now carry `status` with no function change. The client already reads `e.status ?? 'scheduled'` (`lib/feed.js`), so screens work before and after |
| Inserts that don't mention status (admin form, organiser portal, ingesters) | still work, get `scheduled` |
| Frontend statuses (`lib/events/status.js` on real rows) | expired → ended; cancelled → cancelled (wins over live); upcoming with no end → upcoming, never "live" |
| Public read / anon write | read unchanged; anon can't change status |
| Production dependants | only `discover()` uses `e.*`; no view, function or positional insert depends on the column list (checked in production's catalog) |
| Rollback | drops both columns, rows intact. Data loss: recorded statuses |

**Lock note:** `add column … default` with a constant default is a metadata-only change
in Postgres 11+; no table rewrite. The check constraint validates the 11 existing rows.

---

## 3. Nboujiw event rows — HELD

The 25 Dec crawl of 529 venue websites found one that publishes structured events:
Nboujiw (travel agency, Hussein Dey; venue `a525b03f…`, no organiser account). Production
has 0 rows from it. **Current output: 0 rows to publish.** All three departures on its
page are held:

| Departure (Algiers time) | Held because |
|---|---|
| 25 Dec 00:00 | already left; page says SoldOut |
| 31 Dec 22:00 | programme text says "Départ d'Alger à 23h" — contradicts the structured 22:00 |
| 15 Jan 20:30 | same text contradicts the structured 20:30 |

### The three issues you asked to resolve

**1. Distance — fixed in the app, for every trip, not just Nboujiw.** A trip (2+ days)
measured distance to its organiser's office ("1 km away" for a Sahara trip). Now
(`eventPlace` / `eventWhere` in `lib/events/status.js`, 3 unit tests):
- trips never show a distance (`discoveryRepository` drops it for trip events);
- the venue is shown as the organiser — "with Nboujiw";
- a destination appears only when the source page stated it ("Tamanrasset · with
  Nboujiw"). Hand-entered trips only carry the column default city, which is not a claim
  about the trip, so they show "with {organiser}" only. This also corrects the existing
  past trips (Oued Bibi, Tizeghbane), which had the same distance problem.
Applies to cards, programme rows, the event page and share text. One-day events unchanged.

**2. Contradictory departure times — the pipeline now refuses to guess.**
`startConflict` (tested) compares times the page's own text states ("départ … à 23h",
"start at 20:30", "doors from 19h") with the structured start; any mismatch holds the
event for review. Nothing the page says decides which is right, and asking Nboujiw is a
message on your behalf, so it is your call: confirm with them, or a person checks and
enters the time by hand.

**3. Availability refresh — built.** `tools/discovery/scripts/events-refresh.mjs` re-reads
the source page of every upcoming ingested event and writes UPDATE SQL for review:
scheduled / sold_out / cancelled / postponed from what the page says, `last_verified_at`
when seen; a date that has vanished from the page is reported as "gone" and left alone (a
person decides). Never deletes, never runs itself. Dry run against the live page: the
departed date → `sold_out`, an open date → `scheduled`, an invented date → "gone".
Needs the event-status migration. Run cadence (manual or scheduled) is your call.

### Earlier fixes kept

Sold-out and already-started dates are not inserted; city is the town the page names
(explicit null otherwise — never the Algiers default); trips count calendar days in
Algiers time (Jour 1–8 → 8); the canonical https source address is stored; single-day
events write `duration_days = 1` (production column is NOT NULL); re-runs never
duplicate (unique index `events_source_url_start_uniq` exists in production).

### Still for your judgement once a time is confirmed

- **Price basis:** 90,000 DZD with no "per person" on the page; left unstated.
- **Content rights:** description and cover image are Nboujiw's own, shown with "Listed on
  nboujiw.com" — the first event to use the first-party route.

---

## 4. End-to-end testing — local Supabase route

The previews use the production database, so nothing was applied there. A Supabase branch
is paid, so not used. You chose a local Docker stack.

### Machine check (25 Dec)

| | |
|---|---|
| Windows | 10 Pro 22H2, build 19045 — WSL2-capable |
| CPU virtualization | enabled in firmware, SLAT yes; no hypervisor running yet |
| RAM / free disk | 7.9 GB / 27.3 GB — enough with unused services off |
| WSL, Docker | **not installed** |
| This account | **not an administrator** — installing needs UAC approval |

**Administrator action needed (once):** in an elevated PowerShell `wsl --install
--no-distribution`, reboot, then `winget install -e --id Docker.DockerDesktop`, approve
UAC, start Docker Desktop and accept its terms. Free for personal/small-business use; no
purchase. Steps in `tools/local-supabase/README.md`.

### Ready to run the moment Docker is up

`tools/local-supabase/` (its own Supabase workdir; the deployment config is untouched):
- `setup.sh` — starts db, auth, PostgREST and Realtime (Studio, Storage, Analytics, Edge
  Runtime, Inbucket off for RAM); pulls production's **schema only** with
  `supabase db dump --linked -s public` (read-only; the CLI is already logged in and
  linked, no password needed from anyone); adds the `auth.users` profile trigger and the
  14 Realtime tables; applies the **group migration only** (event status deliberately
  kept out); seeds six synthetic accounts (`@purday.test`, random passwords, git-ignored)
  with the relationships the tests need (follow each way, a 1:1 thread, a stranger, a
  blocker).
- `app.sh` — builds the web app against the local stack and serves it on localhost:8081 and
  :8082 (two origins = two people signed in at once).
- README — the 14-row end-to-end matrix (create, add/remove, roles, transfer, account
  deletion, live delivery, notifications, mute, blocks, non-member access, rate limit,
  unsend, DMs/outing chat unchanged, rollback on populated data).

### Status

| Verified | How |
|---|---|
| All SQL behaviour incl. ownership | isolated Postgres 17, users simulated per statement exactly as PostgREST does — 99/99 |
| Groups hidden while tables don't exist | previews, signed in |
| Event location, status, conflict and refresh logic | unit tests (33 event tests) + dry run against the live page |

| **Not verified yet — blocked on the Docker install** | Matrix rows |
|---|---|
| Group screens end to end with synthetic accounts | 1–2, 6–9, 12 |
| Live Realtime delivery to members only | 3 |
| Notifications as the app shows them; mute | 4–5 |
| Non-member access through the app and console; error messages as displayed | 10–11 |
| DMs and outing chat beside groups in the app | 13 |
| Rollback on app-created data | 14 |

---

## 5. Remaining risks

1. Realtime per-subscriber filtering for `group_messages` — untested until the local run.
2. `can_add_to_group` counts any past 1:1 message as a relationship, including one never
   answered. Matches how DMs work today; tighten to follows-only if you prefer.
3. Group notifications have no push delivery yet (same pipeline status as other types).
4. The local stack is built from a schema dump, not from migrations (the history is out
   of sync, and the base tables predate the migration files). Close to production by
   construction, but cron jobs, Vault secrets and Edge Functions are not reproduced —
   none are involved in groups.
5. Nboujiw: confirmed times, price basis and content rights (§3).

---

## 6. Exact production changes that would need approval

Not requested in this pass. In this order, each separately:

1. **Apply** `supabase/migrations/20261225170000_event_status.sql` (2 columns on `events`,
   status incl. `sold_out`).
2. **Apply** `supabase/migrations/20261225180000_group_conversations.sql` (3 tables, 15
   functions, 4 triggers, notification type rule +2 types, Realtime publication +1 table)
   — only after the local end-to-end matrix passes.
3. **Record** both in the migration history (as done for the December batch — never
   `db push --include-all`).
4. **Events:** nothing to run today (0 rows). Once Nboujiw's times are confirmed, re-run the
   ingester and review its SQL; `events-refresh.mjs` output likewise, run by hand.
5. **Deploy** RC2 to purday.app as one release (groups become visible to signed-in users
   only once step 2 exists).

Rollbacks for 1 and 2 are tested; event inserts are reversible by provenance.
