> **Status 2026-12-22:** all six migrations in this document are APPLIED to production and recorded
> in the migration history (1-3 earlier today; then 5, 6 and 4, in that order, after approval).
> Migration 6 was corrected before applying: `organizers.owner_id`, not `user_id`.

# Three migrations for review (none applied)

Production facts below were read on 2026-12-21: 2 accounts, 9 outings (1 public), 9 participants
(all organisers), 7 stops (none custom), 0 follows, 0 blocks. Production's live function
definitions were compared with the repo's: they match, so each rollback restores what is live now.

Apply in this order, one file at a time (never a blanket `db push`; the recorded migration
history is out of step with the database): `...121000`, `...122000`, `20261222120000`.
Rollbacks: `supabase/rollbacks/`, same file names. The migrations do not depend on each other.

## 1. `20261216122000_trip_invites_require_follow.sql`

| Object | Change |
|---|---|
| `guard_trip_participant_insert()` + trigger `trip_participants_guard_insert` | New. Adding someone else needs them to follow you, and no block either way |
| `guard_trip_participant_identity()` + trigger `trip_participants_guard_identity` | New. A participant row can't be reassigned to another person or outing |
| `add_trip_participant(uuid, uuid, text)` | Replaced. Only the organiser grants "owner" or changes an existing member's role |

No table, column, RLS policy, constraint or grant on existing objects changes. No rows change.

- **Kept:** creating an outing, joining a public outing yourself, copying an outing, leaving,
  removing people, role changes by the organiser, block checks, invite notifications.
- **Existing members stay**, whether or not they follow the organiser. Unfollowing later
  doesn't remove anyone.
- **What users will notice:** nobody follows anyone yet, so nobody can be added until they
  follow the organiser. Joining a public outing is unaffected.
- **Possible conflicts:** `trip_participants` had no other BEFORE triggers. The invite notification
  runs after insert, so a refused invite never notifies. Work done without a signed-in user
  (SQL editor, service role) is exempt from both guards.
- **Rollback:** drops both guards and restores the old function. This reopens the gap.

The second guard was added during this review: organisers can update participant rows
directly through the API, so the insert rule alone could have been bypassed.

## 2. `20261216121000_clone_trip_faithful_copy.sql`

Replaces one function, `clone_trip(uuid)`. No table, policy, trigger or constraint changes.

- Copies also carry custom places, times, durations, stop roles and cost estimates. Copying an
  outing with a custom stop currently fails; it will work.
- If the original began in the past, the copy starts today with the same day spacing.
- Check-ins, arrival times and stop progress are never copied.
- The original outing is only read. Existing outings, copies and stops are not touched.
- **Who can copy what is unchanged:** public outings, or ones you are on. A copy of a public
  outing includes its cost estimates and custom place details, which its viewers can already read.
- **Possible conflicts:** every copied column has the same constraints in source and copy.
- **Rollback:** restores the old function. Copies made meanwhile remain ordinary outings.

## 3. `20261222120000_retire_demo_content.sql`

Deletes exactly **20 rows** by full id, and creates `retired_demo_rows`, an archive of them that
app users can't read.

| Table | Rows | Why |
|---|---|---|
| `premium_drops` | 1 | Rooftop Secret Set (seeded as "17 of 44 claimed") |
| `drop_claims` | 1 | The only claim on that drop. **Made on 2026-07-24 by the second account, not the owner's** |
| `reviews` | 5 | The five listed reviews |
| `activity` | 5 | "Reviewed a place" entries the database wrote for those reviews |
| `events` | 8 | The eight listed events |

Every foreign key to these tables was read, and every column of every public table searched for the ids:

| Could reference them | Found | If one appears before this runs |
|---|---|---|
| Saves, collection items | 0 | Stops |
| Reviews of the events, questions, helpful marks | 0 | Stops |
| Outing stops, candidate places, alternatives, old budget items | 0 | Stops |
| Moments about the events, organiser drafts | 0 | Stops |
| Notifications, activity about the events, view history, reports | 0 | Stops |
| Waitlist entries | 0 | Stops |
| Claims | 1 | Only this one is deleted; a second stops it |

"Stops" means the whole migration cancels and nothing changes. The foreign keys would otherwise
delete most of those rows silently, so the migration never relies on them.

- **Side effect:** the five reviewed venues lose their only community rating (each had one).
  Venue rows and Google ratings stay.
- **Rollback:** restores all 20 rows with original ids and dates, then drops the archive.

### Seeded by the same script, not on your list, not touched

- 6 merch products (Sea Signal Cap, Night Rider Hoodie, Ember Crewneck, Warehouse Beanie,
  TOZVINZWISISA Ember Tee, Gold Standard Tee), all active in the store with stock photos
- 4 notifications in the owner's account, including a "TravelWithZ started following you" that never happened
- 1 collection ("Date night in Algiers") and 1 old budget plan ("Weekend in Algiers"), owner's account
- "Featured" flags on up to 6 venues, and up to 4 saved places in the owner's account

## Tested

In-memory Postgres using the real function definitions, not a copy of production:
migrations 1 and 2, 40/40; migration 3, 13/13; migration 4, 51/51 (also with migration 2), rollback 55/55.
All four rollbacks were run. Test for migration 4: `supabase/tests/birthdays_surprise.pglite.mjs`.

## 4. Birthdays between friends, and surprise outings (`20261222130000_birthdays_and_surprise_outings.sql`)

**Why it exists.** A birthday is the most common reason friends organise a day out, and a
surprise is the one plan the guest of honour must not see. Purday could not do that: every
participant sees the outing and every invite notifies. This adds the smallest version that
works: share your birthday (day and month, never the year) with friends if you want, get one
reminder on the day and a heads-up list two weeks ahead, and plan a surprise outing that the
person it's for cannot see until the organiser brings them in.

**Affects.** New table `birthdays` (owner-only RLS). New functions `are_friends`,
`next_birthday`, `upcoming_friend_birthdays`, `claim_birthday_reminders`,
`create_surprise_outing`, `reveal_surprise`, plus guard functions. New columns on
`collaborative_trips`: `honoree_id` (FK, set null on account deletion), `is_surprise`
(default false), `occasion` (birthday | celebration, nullable). New triggers on
`collaborative_trips`, `trip_participants` and `posts`. `notifications_type_check` gains
`birthday`; a partial unique index makes a birthday reminder once per friend per year.

**Existing data.** No row is changed. Existing outings get `is_surprise = false` and null
honoree/occasion, so behave exactly as today.

**Privacy rules (all enforced in the database, all tested).** Private by default; only
mutual followers who aren't blocked ever see a shared birthday; no year is stored; turning
reminders off stops both the list and the notifications; the birthday person is never told
about their own birthday or their surprise; the honoree cannot be added to their surprise
by any path, the surprise cannot be made public, no day post can be published from its stops,
and only the owner can end it. Revealing adds the honoree and sends the ordinary invitation.

**Conflicts.** None with migrations 1–3; tested alone and together with migration 2 (invite
rule), 51/51 each. Rollback tested: removes the feature, keeps every outing, 55/55.

**Rollback.** `supabase/rollbacks/20261222130000_birthdays_and_surprise_outings.sql`. Deletes the
stored birthdays and birthday reminders (that is the point of a rollback); outings stay.

**App.** The interface for this ships on the design branch and stays hidden until this is
applied: it checks for the functions and shows nothing if they're missing.

## 5. 20261222140000_retire_remaining_seed_content (FOR REVIEW, NOT APPLIED)

Status of 1-3: applied to production on 2026-12-21 and recorded in the migration history.
Migration 4 (birthdays) remains pending, separate.

Scope by exact id: 4 notifications (incl. "TravelWithZ started following you"), collection
"Date night in Algiers" + 4 items, budget plan "Weekend in Algiers" + 3 items, 4 seeded saves,
6 seed-set featured flags (venues kept). Merch products, the 3 other owner notifications, the
4 other saves, the 8 later-featured venues and all venue rows are out of scope.

Dependencies found (2026-12-22): only the 4 collection items and 3 budget items (both seeded,
deleted explicitly). activity.collection_id: 0 rows. No other foreign key points at these rows.

Production dry run (whole block raised at the end, so it rolled back): would leave
notifications 10 -> 6, collections 1 -> 0, budget_plans 9 -> 8, saved_items 8 -> 4,
featured venues 14 -> 8, venues 1374 unchanged, retired_demo_rows 20 -> 43 (23 archived).
Live counts re-read afterwards were unchanged.

### Update 2026-12-22 to migration 4 (still NOT applied)

Adds create_celebration_outing(): the open version of a birthday outing (the person it is for
is on it from the start and gets the ordinary invitation). Rollback drops it too.
In-memory tests: 60/60 alone, 60/60 together with the (now applied) invite rule, rollback 55/55.

## 6. 20261222150000_enquiries (FOR REVIEW, NOT APPLIED)

Keeps "Write an enquiry" history in the account (today it is kept on the device; the app
switches by itself once this exists). Owner-only table; only status can change after
sending; no 'confirmed' is ever written by Purday; venue owners get enquiry_count(venue), a
number only. Deleting a venue keeps the person's history (venue_id becomes null); deleting
an account deletes its enquiries. In-memory test 16/16 incl. rollback.
