# Stage 6 — two-device hardware acceptance

Derived from `docs/stage6-acceptance.md` §1–§9. The catalog check (`stage6-installed-check.sql`,
55/55 PASS) already proved the *wiring*. This proves the *behaviour*, which is the only
thing hardware can settle.

## STATUS: NOT YET TESTED — DEVICE REQUIRED

**Every test in this document is unexecuted.** None may be marked PASS until it has been
performed on real hardware by a person. Nothing that can be proven from source, migrations,
RLS, catalogs, builds or automated tests belongs in here — that evidence lives in
`docs/stage6-acceptance.md` under VERIFIED.

| Test | Status |
|---|---|
| 1 Block · 2 Mute · 3 Restrict · 4 Report | NOT YET TESTED — DEVICE REQUIRED |
| 5 Presence · 6 Live outing · 7 Check-in | NOT YET TESTED — DEVICE REQUIRED |
| 8 Outing chat · 9 Realtime | NOT YET TESTED — DEVICE REQUIRED |
| Background / permission P1–P3 | NOT YET TESTED — DEVICE REQUIRED |
| 10 Profile visibility · 11 People search · 12 Explore-with | NOT YET TESTED — DEVICE REQUIRED |
| 13 Map experiences · 14 Map privacy · 15 Map regression | NOT YET TESTED — DEVICE REQUIRED |
| 16 Tag consent · 17 Tag privacy & blocks · 18 Tag management | NOT YET TESTED — DEVICE REQUIRED |
| 19 Message ladder · 20 Request lifecycle · 21 Request privacy & spam | NOT YET TESTED — DEVICE REQUIRED |

This document grows as features land. It is the single checklist for one comprehensive
acceptance pass at the end, not a series of partial sign-offs.

---

- **Device A / Account A** — the actor. Owns the test outing.
- **Device B / Account B** — the subject. Never told anything.

Keep both devices in view. Most failures here show as *nothing happening*, so you are
watching for absence as much as presence.

---

## 0. PRE-FLIGHT — read this whole section before touching a device

Section 0 was originally written for TESTS 1–9. It now covers all 21 groups. **The single
biggest risk in this pass is a test passing because the data it needed did not exist**, so
each requirement below states what it protects and how to confirm it is really there.

### 0.1 Accounts

| Account | Role | Must be true |
|---|---|---|
| **A** | the actor — owns the test outing, does the blocking/tagging/reporting | signed in on Device A for the whole pass |
| **B** | the subject — is blocked, muted, tagged, and sends the message request | signed in on Device B; **must have ZERO explorer credits** (see 0.6) |
| **C** | third party — proves that a restriction affects only A and B | needed for TESTS 3, 16.5, 17.5, 21.8. Can share Device A (sign out / in) or be a browser session |

**C is not optional.** Four checks are meaningless without it: they ask "is this hidden
from *everyone else* too?", and with only two accounts there is no everyone else. If you
genuinely cannot make a third account, those four rows must be recorded as **NOT TESTED**,
not as PASS.

### 0.2 Devices and builds

| Test group | Build needed |
|---|---|
| 1–12, 16–21 | **Expo Go is fine** |
| **13, 14, 15 (map)** | **Custom dev build required.** `react-native-maps` has no Expo Go support — in Expo Go the map correctly shows "Map view needs the full app". That fallback is *correct behaviour*, not a failure. Without a dev build these three groups are NOT TESTED. |
| 9 (realtime) | two devices, both on the outing workspace **at the same time** |
| 7 (check-in) | physically travelling to a venue, twice |
| P1–P3 | ability to change OS location permission, and to watch the Metro console |

Reload both apps before starting (Expo Go: shake → Reload) and confirm both are on today's
bundle. A stale bundle produces "failures" that are only an old build.

### 0.3 Note down

A's UUID and B's UUID from Supabase → Authentication → Users. Needed for the deep-link
bypass route (1d), and for the SQL spot-checks in 4, 6 and 7c.

### 0.4 Content to create — and what breaks without it

Create all of this **before** starting. The right-hand column is what silently passes if
you skip it.

| # | Create | As | Without it |
|---|---|---|---|
| a | One moment **with a photo** | B | TEST 1a/2 have nothing of B's to hide — they pass vacuously |
| b | One **story** | B | TEST 1a story-tray row, TEST 2 story ring untestable |
| c | One moment | A | TEST 1b (symmetry) has nothing of A's to hide |
| d | One **review** on any venue | B | TEST 1a "reviews" row untestable |
| e | One **comment on A's moment** | B | **TEST 3 (restrict) cannot be run at all** |
| f | An **outing with ≥2 stops**, dated **today or later**, one stop a venue you can physically reach | A | TESTS 6–9 and 13 |
| g | Add **B to that outing's roster** | A | TESTS 8, 12.1, 19.7, 5 (presence) |
| h | Make the outing **public** (Blueprint toggle) | A | TESTS 6b, 13, 14.1 |
| i | **A post created from the end-of-outing summary** — see 0.5 | A | **TEST 16 cannot be run at all** |
| j | 2+ **live posts at one venue**, within the last 3h | A or C | TEST 13.7 (busy-venue marker) |
| k | A and B **follow each other** | both | TEST 1f (follow severance) |

### 0.5 The tagging prerequisite people miss

`taggable_people` sources candidates from **the outing a post came from**. A post composed
the ordinary way has no outing attached, so the tag sheet is correctly empty and TEST 16
looks broken when it is not.

The post for TEST 16 must be made by: starting the outing → ending it → **"Share a memory"**
on the summary sheet. That path is what attaches `trip_id`.

Confirm it worked before relying on it:

```sql
select id, trip_id, created_at from posts
 where user_id = '<A_UUID>' order by created_at desc limit 3;   -- trip_id must NOT be null
```

Because this depends on TEST 6 having run, **TEST 16 must come after TEST 6.**

### 0.6 Protecting B's zero-credit state — read before TEST 19

TEST 19.4 is the entire message-request feature: it needs a person who **cannot** start a
normal DM. That means B must have **zero explorer credits**.

A credit is granted by either:
- a post of B's with `verification = 'verified'` (a **Live** post made at the venue), or
- B being on an outing whose date has **already passed**.

So, while testing:
- B may post freely as **Memory / Just Finished** — those never verify.
- **B must not post a verified Live post** until TESTS 19–21 are done.
- The test outing must be dated **today or later**. If you back-date it, B earns a credit
  immediately and 19.4 becomes impossible.
- Because the outing's date passing overnight grants B a credit, **run TESTS 19–21 on the
  same day the outing is dated**, or use a fresh account for them.

Confirm before TEST 19:

```sql
select public.explorer_credits('<B_UUID>');   -- must return 0
```

If it returns 1 or more, 19.4 cannot be tested with B. Use a fresh account instead and
record which account you used.

### 0.7 Discoverability starts OFF

`profile_visibility` defaults to **private**, which is deliberate. TEST 10.1 depends on B
still being private, and TEST 11 depends on B being switched public partway through.

**Do not turn discoverability on during setup.** TEST 10 turns it on at step 10.4, and
TESTS 11 and 12 assume that has happened.

### 0.8 Baseline — confirm before you start

All four must be true, or nothing below means anything:

1. A's feed shows B's post.
2. Tapping B's name from that post opens B's profile.
3. B's feed shows A's post.
4. A's outing appears under Outings with its stops.

If any of these fails, stop: it is a setup problem, not a test result.

### Recommended run order

Your numbering is kept so we can refer to "TEST 3" unambiguously, but **run them in this
order.** The dependencies are real, not stylistic:

```
  19 -> 20 -> 21     message requests FIRST, while B still has zero credits
   2 -> 3            mute, restrict        (both need B's content + comment)
   1                 block                 (destroys mutes and follow edges)
   4                 report                (blocks as a side effect)
   6 -> 9 -> 5 -> 8  live outing, realtime, presence, outing chat
  16 -> 17 -> 18     tagging               (needs the post TEST 6 produced)
  10 -> 11 -> 12     visibility, search, explore-with
  13 -> 14 -> 15     map                   (dev build only)
   7                 check-in              (requires travel - do last)
  P1 -> P2 -> P3     background / permission
```

Why this order:

- **19-21 first.** They are the only tests requiring B to have **zero explorer credits**,
  and that state is fragile: a single verified Live post, or the outing's date passing,
  destroys it permanently. Everything else is indifferent to it.
- **2 and 3 before 1.** Blocking deletes mutes and follow edges, so running TEST 1 first
  removes the preconditions for TESTS 2 and 3 and they pass vacuously.
- **4 after 1.** Report blocks as a side effect; do it after TEST 1's cleanup.
- **16 after 6.** TEST 16 needs a post carrying `trip_id`, which only exists once the
  outing has been ended and shared (see 0.5).
- **12 after 1.** TEST 12.3 requires A *not* to follow B; TEST 1's unblock has already
  severed those edges by then.
- **7 last.** It is the only test requiring travel.

Undo each test's state change before moving on - every section ends with an **Undo** line
where one is needed.

## TEST 2 — MUTE

**Prerequisite:** 0.4 a + b (B has a post and a story). Without them A's feed has nothing
of B's to hide, and every row passes without proving anything.

The whole point is the *difference* from a block. Watch for that difference specifically.

**A does:** on B's post in the feed → ⋯ → "Mute, block or report B" → **Mute**.

| Surface | Device | Expected | PASS | FAIL |
|---|---|---|---|---|
| A's feed | A | B's posts gone (pull to refresh) | B absent | B still listed |
| A's story tray | A | B's story ring gone | absent | still there |
| **B's profile, opened by A** | A | **Opens normally, shows B's posts** | profile renders with content | ⚠️ **profile empty** → mute was wrongly enforced in RLS |
| Anywhere | B | **No indication whatsoever** | B sees nothing change | any banner/notice → FAIL |
| B messages A | B | Still delivered | A receives it | refused → FAIL, mute is behaving as a block |
| Settings → Safety & Support → Hidden people | A | B listed as "Muted" | listed | absent |

**The one that matters:** row 3. A muted person's own profile must still open normally.
If it is empty, mutes have leaked into RLS and the distinction from block is gone.

**Undo:** Hidden people → tap B → Unmute. Confirm B returns to A's feed.

---

## TEST 3 — RESTRICT

**Prerequisite:** 0.4 e — **B must have commented on A's post.** Restrict's defining
behaviour is what happens to that comment; with no comment there is nothing to observe and
the section cannot be run. Account C (0.1) is needed for the third row.

**A does:** ⋯ on B → **Restrict**.

| Check | Device | Expected | PASS | FAIL |
|---|---|---|---|---|
| B's existing comment on A's post | A | Still visible to A | visible | hidden |
| Same comment | B | Still visible to B | visible | hidden |
| Same comment, third account or logged-out | — | **Not visible** | hidden | visible → restrict not enforced |
| B sends A a DM | B | **Delivered** | A receives | refused → FAIL, restrict ≠ block |
| B's posts in A's feed | A | Suppressed (restrict includes mute) | absent | present |
| B's profile opened by A | A | Opens normally | renders | empty |

If you have no third account, verify the third row by opening the listing while **signed
out** — public content is visible to anonymous users, so a restricted comment must not be.

**Undo:** Hidden people → tap B → Remove restriction.

---

## TEST 1 — BLOCK (the big one)

**A does:** ⋯ on B → **Block** → confirm the dialog.

### 1a. B disappears for A

**PASS** = B is absent from *every* row below. **FAIL** = B appears on any one of them —
record which. A single surface still showing B is a failure of the whole section, because
the block is only as good as its leakiest surface.

**Prerequisite:** 0.4 items a-e and k. If B has no story, no review and no comment, most of
this table cannot fail and the section is meaningless.

| Surface | Expected on A |
|---|---|
| Feed (moments) | B's posts gone |
| Feed (review-posts) | B's review-post gone — *different table, check separately* |
| Story tray + viewer | B's ring gone |
| Comments on A's post | B's comment gone |
| Likes list | B's like gone |
| Followers / Following | B gone from both |
| Listing page reviews | B's review gone |
| Q&A answers | B's answer gone |
| Blueprints shelf | B's public outing gone (if any) |
| Conversations list | thread with B gone |
| Live Pulse count | does not include B's live posts |

### 1b. A disappears for B — **symmetric**

**PASS** = A is absent from every surface on B's device. **FAIL** = A appears anywhere.

Repeat the whole of 1a on device B, looking for A. A block hides both ways; one-way
invisibility just announces that someone was blocked.

### 1c. B is never told — **the privacy property**

| Check | Device | PASS | FAIL |
|---|---|---|---|
| Any banner, toast, badge or message saying blocked/unavailable | B | **nothing anywhere** | any such notice |
| B opens A's profile via deep link `fourty4://u/<A_UUID>` | B | empty / no content, **no explanation** | says "you were blocked" |

### 1d. B cannot bypass via an alternate route

**PASS** = every route below shows nothing about A, and none of them explains why.
**FAIL** = any route surfaces A's name, avatar, content, or a message saying they are
blocked/unavailable.

Try each as B:

1. Deep link `fourty4://u/<A_UUID>`
2. Search for A's display name
3. An old notification referencing A (tap it)
4. Follow list of a mutual connection
5. Blueprints shelf, if A has a public outing
6. A's review on a listing detail page
7. The old DM thread, if B had it open — background and reopen the app

### 1e. Writes are refused, and generate no notification

As B, try to: message A, follow A, like A's post, comment on A's post, like A's story.

| PASS | FAIL |
|---|---|
| Each is refused; **A receives no notification** for any of them | any succeeds, or A's bell increments |

The like/comment guards are the subtle pair: without them the row would be invisible but
the counter and notification trigger would already have fired.

### 1f. Follow edges are really severed

If A and B followed each other before, both edges must be gone — not merely hidden. Check
the follower counts on both profiles after unblocking.

**Undo:** A → Hidden people → B → Unblock. Confirm mutual visibility returns.

---

## TEST 4 — REPORT

**A does:** ⋯ on B → **Report this person** → pick a reason → leave "Also block them" checked → Submit.

| Check | Expected | PASS | FAIL |
|---|---|---|---|
| Confirmation | "Thanks — our team will review this." | shown | silent, or a raw error |
| Sheet | closes itself | closes | stays open |
| B | blocked (verify one surface from 1a) | blocked | still visible |
| Hidden people | B listed as "Blocked" | listed | absent |
| Reachability | Report is reachable from **profile, feed post, story viewer, DM header, a review card, and a Q&A answer** | all six | any missing |

Reporting must also work with "Also block them" **unchecked** — the report files and the
relationship is untouched.

**Persistence (SQL editor):**
```sql
select target_type, reason, status, created_at
  from reports where reported_user_id = '<B_UUID>' order by created_at desc limit 3;
```
PASS = one row, `target_type = 'user'`, `status = 'pending'`.

**Undo:** unblock B.

---

## TEST 6 — LIVE OUTING

**A does:** Outings → open the test outing → **Start outing**.

| Check | Device | Expected | PASS | FAIL |
|---|---|---|---|---|
| Hero badge | A | pulsing green **LIVE NOW** | pulses | static, or absent |
| Live panel | A | appears above the Itinerary/Chat tabs | present | absent |
| Stop counter | A | "STOP 1 OF n" | correct n | wrong/absent |
| First stop | A | marked **NEXT UP** on the timeline | marked | nothing marked |
| Elapsed tile | A | starts at 0m and **increments** | increments | stuck, or blank |
| Outings list | A | card badge reads **LIVE NOW** | reads LIVE | still shows a date badge |
| Re-tap Start | A | does **not** rewind to stop 1 | progress kept | progress reset |

**`started_at`:**
```sql
select status, started_at, ended_at from collaborative_trips where id = '<TRIP_UUID>';
```
PASS = `status='live'`, `started_at` set to roughly now, `ended_at` null.

**Elapsed honesty:** the ELAPSED tile must show a real duration. If it is blank while the
outing is live, `started_at` is not reaching the client.

### 6b. Unauthorized viewers cannot act

Make the outing public (Blueprint toggle). On device B, **leave the roster** or use an
account not on it, and open the outing.

| PASS | FAIL |
|---|---|
| Live panel is **read-only**: progress and "where everyone is" visible; **no** Check in / Done here / Skip / End outing buttons, **no** presence chips | any of those controls rendered |

A visitor tapping one of those would hit `not allowed` server-side — buttons that can only
fail should not be drawn.

---

## TEST 9 — REALTIME (highest priority)

**Prerequisite:** 0.4 f + g (outing with B on the roster), TEST 6 already run so the outing
can go live. **Both devices must be on the outing workspace at the same moment** — this is
the one group that cannot be done by one person with one phone.

**PASS** for each row = the change appears on Device B **within a few seconds, with no
interaction on B at all**. **FAIL** = nothing happens, or it only appears after B pulls to
refresh, backgrounds/foregrounds, or re-navigates.

"Appears after a manual refresh" is a **FAIL** for this section, and is also the single
most useful diagnostic — record it, because it separates a realtime transport problem from
a data problem.

Both devices on the outing's workspace screen, **nobody touching refresh**.

| # | A does | B should see, **without refreshing** | FAIL |
|---|---|---|---|
| 9.1 | Start the outing | B's screen goes LIVE within a few seconds | B stays "planned" until manual refresh |
| 9.2 | Complete the current stop | B's timeline advances; stop marked DONE | no change |
| 9.3 | Skip a stop | B sees SKIPPED + strikethrough | no change |
| 9.4 | Add or remove a stop | B's itinerary updates | no change |
| 9.5 | Send a chat message | appears on B | no change |
| 9.6 | B sets a presence chip | A sees B's status line | no change |
| 9.7 | End the outing | B leaves live mode; summary state reflected | B still shows LIVE |

**Duplicate check:** every event must render **once**. A message appearing twice, or the
timeline jumping twice per action, is a duplicate-subscription bug.

**The critical diagnostic — do this on any realtime failure:**

> Pull to refresh on device B. **Does the correct state appear?**
>
> - **Yes** → realtime transport problem (subscription/publication). The data is right.
> - **No** → data-layer problem (RLS or write path). Realtime is innocent.

That single answer separates the two most likely causes and decides where I look first.
Always record it.

9.1 is the one that fails if `collaborative_trips` were missing from the realtime
publication — the catalog check says it is present, so a failure here is a client-side
subscription issue.

---

## TEST 5 — LIVE PRESENCE / PRIVACY

**Both A and B on the roster, outing live.**

| Step | Device | Expected | PASS | FAIL |
|---|---|---|---|---|
| A taps "On my way" | A | chip highlights | highlights | nothing |
| — | B | sees "A · On my way" under WHERE EVERYONE IS | appears | absent |
| A taps "I'm here" | B | line updates to "I'm here" | updates | stale |
| **Anywhere on screen** | B | **no coordinates, no map pin, no distance to A** | only a word + name | any position shown → **STOP, report immediately** |
| A taps the active chip again (clears to offline) | B | A's line **disappears** | gone | still listed |
| Nobody has set a status | both | the list is **empty**, not a row of "offline" | empty | everyone listed as offline |

**Blocked users cannot obtain presence:** with the outing live and both on the roster, A
blocks B. B must no longer see A's presence line. (The roster itself is *not* dissolved —
that is deliberate; the host invited both people.) Unblock afterwards.

**Presence is a word, never a position.** `trip_presence` has no location column at all. If
any coordinate appears anywhere on this screen, stop testing and send me a screenshot.

---

## TEST 8 — LIVE OUTING CHAT

| Check | Expected | PASS | FAIL |
|---|---|---|---|
| B sends a message | appears on A in realtime | appears once | absent, or doubled |
| A sends a message | appears on B in realtime | appears once | absent, or doubled |
| Participant count | matches the roster on both | matches | drifts |
| **A blocks B mid-conversation** | B's messages **disappear from A's chat**; A's disappear from B's | both hidden | either still visible → **RLS bug, report immediately** |
| The outing itself | **still exists for both**; roster unchanged | intact | someone removed from roster |
| B sends a new message while blocked | A does not see it | not shown | shown |

Live Outing chat must not become a loophole around the DM rules. The block hides messages
in both directions while leaving the shared plan intact.

---

## TEST 7 — CHECK-IN (requires travelling to the venue)

Do this last; it is the only test needing a trip.

### 7a. At the venue (within ~300 m)

| Expected | PASS | FAIL |
|---|---|---|
| Live panel shows "You're right here" | shown | shows a distance instead |
| Tap **Check in** | stop reads **HERE NOW · CONFIRMED** | reads plain "HERE NOW" (unverified) |
| No alert appears | silent success | "couldn't confirm" alert at the venue |

### 7b. Away from the venue (a few km)

| Expected | PASS | FAIL |
|---|---|---|
| Tap **Check in** | alert: arrival recorded but **not confirmed** | silent success → **forgery hole, report immediately** |
| Stop state | reads **HERE NOW** with **no** CONFIRMED mark | shows CONFIRMED |

**Record the exact wording and the distance shown in both cases.** "Check-in failed" is not
the expected behaviour away from a venue — checking in from anywhere is *allowed* and
recorded; it simply must not be marked confirmed. If it hard-fails, that is a different bug
than if it wrongly confirms.

### 7c. Forgery (SQL editor)

```sql
update trip_items set checkin_verified = true where id = '<STOP_UUID>';
select checkin_verified from trip_items where id = '<STOP_UUID>';
```
PASS = still `false`. Then confirm an ordinary edit still works (change the stop's note in
the app).

---

## BACKGROUND / PERMISSION

### P1 — permission granted

1. Allow location. 2. Start the outing. 3. Background the app for ~60 s. 4. Return.

| PASS | FAIL |
|---|---|
| Distance to the stop updates again shortly after returning; no crash | distance frozen, or app crashes on resume |

### P2 — permission denied (regression test)

This exercises a bug found and fixed during verification: the location hook's
foreground listener used to close over a stale status, so a **denied** permission still
resumed polling on every foreground.

1. Deny location (OS settings). 2. Open the live outing. 3. Background ~60 s. 4. Return.

| PASS | FAIL |
|---|---|
| Panel says "Location is off — you can still check in, it just won't be confirmed"; **no repeated GPS attempts**; no location errors spamming the console | repeated location errors in the Metro/console log on each foreground → the regression is back |

Watch the **Metro console** for P2 — the symptom is log noise, not anything on screen.

### P3 — outing ended

End the outing, then background and foreground. PASS = no location activity at all.

---

## TEST 10 — PROFILE VISIBILITY  *(NOT YET TESTED — DEVICE REQUIRED)*

`user_settings.profile_visibility` existed since 2026-07-02 with a toggle in Settings and
was enforced **nowhere**. It is now real. Default is **private**, so both accounts start
undiscoverable until switched.

**Setup:** A → Settings → Privacy → note the "Discoverable profile" switch state.

| # | Step | Expected | PASS | FAIL |
|---|---|---|---|---|
| 10.1 | B leaves "Discoverable profile" OFF. A searches B's exact name (Search → Filters → People). | B does **not** appear | absent | B listed → setting still dead |
| 10.2 | A opens B's profile via a post B wrote | Passport reads **"This explorer keeps their passport private"** | closed card | full stats shown |
| 10.3 | Same screen | B's **name and avatar still show on their post** | attribution intact | post becomes anonymous |
| 10.4 | B turns "Discoverable profile" ON | A's search now finds B; Passport opens fully | both | either still hidden |
| 10.5 | A views **their own** profile with the switch OFF | own Passport fully visible | visible | own passport hidden → regression |

10.3 is the deliberate boundary: this setting controls **discoverability**, not
attribution. Content you post publicly keeps your name on it. If a post goes anonymous,
that is a bug, not the privacy setting working.

**Also verify `share_activity`** (the same class of previously-dead switch): with B's
"Share activity" OFF and A following B, B's reviews/collections must not appear in A's
activity feed. Turning it ON makes them appear.

---

## TEST 11 — PEOPLE SEARCH  *(NOT YET TESTED — DEVICE REQUIRED)*

Both accounts discoverable (TEST 10.4).

| # | Step | Expected | PASS | FAIL |
|---|---|---|---|---|
| 11.1 | Search → Filters → SHOW → **People** | filter applies; venue/event list is suppressed | people only | venues still listed |
| 11.2 | Type one character | no people results | nothing | results appear → the 2-char floor is missing |
| 11.3 | Type ≥2 characters of B's name | B appears with avatar; tap opens B's profile | opens | wrong or dead row |
| 11.4 | With **Everything** selected | a PEOPLE section appears **above** the places/events results | both shown | people section absent |
| 11.5 | Search a name that does not exist | copy says only discoverable people appear — **not** "no such person" | correct copy | claims the account does not exist |
| 11.6 | A blocks B, then searches B | B absent from People results | absent | B listed → block bypass via search |
| 11.7 | Search your own name | you never appear in your own results | absent | self listed |

11.5 matters: an absent result must not be read as proof an account does not exist, since
private profiles are excluded.

---

## TEST 12 — EXPLORE WITH (suggested explorers)  *(NOT YET TESTED — DEVICE REQUIRED)*

The Discover screen's people row. Every card must state **why** that person is there.

| # | Step | Expected | PASS | FAIL |
|---|---|---|---|---|
| 12.1 | A and B both on the same outing roster; open Discover as A | row titled **"Explore with"**; B's card reads **"You explored together"** | reason shown | no reason line, or generic wording |
| 12.2 | A and B have both posted about the same venue (no shared outing) | card reads **"You have both been to {venue}"** with the real venue name | correct name | wrong/blank venue |
| 12.3 | A already follows B | B is **not** suggested | absent | suggested anyway |
| 12.4 | B sets profile to private | B disappears from the row | absent | still suggested → visibility not enforced |
| 12.5 | A blocks B | B disappears from the row | absent | still suggested |
| 12.6 | A mutes B | B disappears from the row | absent | still suggested |
| 12.7 | Brand-new account with no shared history | row falls back to **"Travelers Nearby"** with no reason lines, or is hidden — **never** an empty titled shelf | graceful | empty shelf with a heading |
| 12.8 | Any card | no reason is ever invented — every line traces to a real shared outing, venue or category | all traceable | a reason you cannot account for |

12.8 is the one to be strict about. If a card claims a connection you cannot explain from
your own history, capture it and stop — that is the "nothing displayed may be fabricated"
rule breaking.

---

## TEST 13 — EXPERIENCES ON THE MAP  *(NOT YET TESTED — DEVICE REQUIRED)*

**Prerequisite:** a **custom dev build** (0.2), plus 0.4 f + h (a public outing with located
stops) and 0.4 j (2+ live posts at one venue, within the last 3 hours) for 13.7. In Expo Go
this group is NOT TESTED, not FAIL.

**Requires a dev build.** `react-native-maps` has no Expo Go support — in Expo Go the map
shows the "Map view needs the full app" fallback, which is correct behaviour and not a
failure. Everything in TESTS 13–15 needs the installed build.

**Setup:** location granted; A owns a public outing with located stops; some present-tense
posts exist at a nearby venue.

| # | Step | Expected | PASS | FAIL |
|---|---|---|---|---|
| 13.1 | Open Map (Discover → Map, or the Map tab) | venue pins render as before | venues present | venue layer broken |
| 13.2 | A starts the public outing | a **green** ringed marker appears at the stop it is currently at | marker at the right stop | absent, or at the first stop while a later one is current |
| 13.3 | Tap it | card shows title, LIVE NOW, venue, host, participant **count** | all present | any missing |
| 13.4 | Card → tap | opens the outing workspace | opens | dead tap |
| 13.5 | Back | returns to the map, same viewport, no reload | preserved | map resets to the user's location |
| 13.6 | An outing starting within 14 days | **blue** ringed marker, card reads UPCOMING with a day label | shown | absent |
| 13.7 | A venue with ≥2 recent live posts | **orange** ringed marker with the count; card reads "N people here now" | count shown | absent, or one marker per post |
| 13.8 | Cancelled or completed outing | **never** appears | absent | shown |
| 13.9 | Top of map | pill reads "N live nearby"; with nothing live it is **absent**, not "0 live" | correct | shows a zero |
| 13.10 | Pan to an area with nothing | venue pins still render; no crash, no spinner stuck | usable | map unusable |
| 13.11 | Select a category chip | **both** layers filter — venues *and* experiences | both filter | only venues filter |
| 13.12 | A live outing at venue X, and live posts at the same venue X | **one** marker (the live outing), not two stacked | single marker | two overlapping markers |
| 13.13 | Two upcoming outings, one in a category you post about most | the one matching your interests sorts first | ordered | arbitrary order |

13.12 is the duplicate-marker case: two markers on identical coordinates read as two
separate things happening at one place. The busy-venue layer stands down when an outing
already has that venue pinned.

13.13 is ORDERING only. An upcoming outing outside your usual categories is still shown —
interest promotes, it never hides.

**Colour note:** LIVE is **green**, not red. Purday already uses `success` green for live
everywhere else (LiveDot, the LIVE NOW hero badge, the verified-live pill); a red map
marker would mean the same state wore two colours on two screens. The brief asked for 🔴 —
flag it if you want that instead, it is one constant in `ExperienceMarkerCard.js`.

---

## TEST 14 — MAP PRIVACY / NO BYPASS  *(NOT YET TESTED — DEVICE REQUIRED)*

The map must not become a way around the rules Discover enforces. This is the section to
be strictest about.

| # | Step | Expected | PASS | FAIL |
|---|---|---|---|---|
| 14.1 | B has a **private** (non-public) outing, A is not on it | never appears on A's map | absent | visible → **STOP, report** |
| 14.2 | A is a **participant** on a private outing | it **does** appear for A | visible | absent |
| 14.3 | A blocks B; B has a public outing | B's outing leaves A's map | absent | visible → block bypass |
| 14.4 | A mutes B; B posts live at a venue | B's post does not contribute to that venue's live count | count excludes B | count includes B |
| 14.5 | Any marker or card, anywhere | **no participant names, no user coordinates, no roster** | counts only | any person's position shown → **STOP, report** |
| 14.6 | A live_spot card | says how many people, never **who** | count only | names listed |

**Cross-check with Discover (§7):** anything hidden from A in the feed must also be absent
from A's map. If an experience is visible in one and not the other, that is a divergence
between two rule sets that are supposed to be the same function — capture both screens.

---

## TEST 15 — MAP REGRESSION + PERFORMANCE  *(NOT YET TESTED — DEVICE REQUIRED)*

The venue layer existed before this feature and must be untouched.

| # | Check | PASS | FAIL |
|---|---|---|---|
| 15.1 | Venue pins still render and are still category-tinted | unchanged | changed/missing |
| 15.2 | Tapping a venue pin still opens the venue card, and the card still opens the listing | works | broken |
| 15.3 | Radius selector (1/5/10/25 km) still filters | works | broken |
| 15.4 | Category chips still filter | works | broken |
| 15.5 | List ⇄ Map toggle still works both ways | works | broken |
| 15.6 | Recenter button still works | works | broken |
| 15.7 | Selecting an experience marker clears any selected venue card, and vice versa — never two cards at once | one card | both visible |
| 15.8 | Pan continuously for ~10 s | map stays smooth; markers do not flicker or re-rasterize | smooth | stutter → `tracksViewChanges` regression |
| 15.9 | Pan back and forth over the same area | no repeated network requests (viewport is quantized + debounced 400 ms) | cached | a request per pan |
| 15.10 | Expo Go | shows the "needs the full app" fallback, no crash | fallback | crash |

**Known limitation — not a failure:** there is **no marker clustering**. Density is bounded
server-side instead (the RPC caps at 60 by default, 200 hard). In a dense city centre at
wide zoom you may see markers overlap rather than merge into a cluster bubble. Real
clustering is a separate piece of work; record how bad it looks so it can be prioritised.

---

## TEST 16 — TAG CONSENT  *(NOT YET TESTED — DEVICE REQUIRED)*

**Prerequisite:** 0.4 i and section 0.5 — the post **must** carry `trip_id`, which only
happens via the end-of-outing "Share a memory" path. On an ordinary post the tag sheet is
correctly empty and this whole section will look broken when it is not. Verify with the SQL
in 0.5 before starting. Account C (0.1) is needed for 16.5.

The rule: **a tag is an offer, not a fact.** Nothing becomes public until the person named
accepts.

**Setup:** A and B both on the same outing roster. A posts a moment **from that outing**
(compose reached from the end-of-outing summary, so the post carries `trip_id`).

| # | A does | B sees | PASS | FAIL |
|---|---|---|---|---|
| 16.1 | Own post → ⋯ → **Tag people** | — | roster listed, roles shown (Host/Co-host) | empty, or a user-search box |
| 16.2 | Tag B | notification "A tagged you in an experience" | arrives | none |
| 16.3 | — | Settings → **Tag requests** shows the request **with the post's photo and caption** | content visible | author name only |
| 16.4 | Look at own post **before** B answers | — | **no** "with B" line anywhere | ⚠️ B shown before accepting → **consent bypassed, STOP** |
| 16.5 | — | C (third account) views the post | **no** "with B" | B visible |
| 16.6 | — | B taps **Accept** | "with B" now appears for A and C | still absent |
| 16.7 | — | B taps **Decline** on a different tag | A never learns it was declined | A gets a "declined" notification |
| 16.8 | Try to tag B again on the declined post | — | **refused** — "This person declined to be tagged here" | tag re-offered → decline is not final |
| 16.9 | Tag B twice quickly | — | one request, one notification | duplicate notifications |

16.4 is the whole feature. If a pending tag renders as an association, the consent step is
decorative.

---

## TEST 17 — TAG PRIVACY & BLOCKS  *(NOT YET TESTED — DEVICE REQUIRED)*

| # | Scenario | Expected | PASS | FAIL |
|---|---|---|---|---|
| 17.1 | B sets "Who can tag you" → **No one** | B vanishes from A's candidate list | absent | still listed |
| 17.2 | B sets **People on the same outing** (default); A posts with no outing attached | B cannot be tagged there | refused/absent | tag succeeds |
| 17.3 | A blocks B, then opens Tag people | B absent from candidates | absent | listed |
| 17.4 | A blocks B **while a tag request is pending** between them | the pending request **disappears** for both | gone | still actionable → backdoor |
| 17.5 | A blocks B **after** B accepted a tag | the "with B" line disappears for A **and** A disappears from B's view — but **C still sees it** | mutually hidden, third party unaffected | either still sees the other |
| 17.6 | Tag candidate list, generally | only the outing's roster — **never** arbitrary user search | roster only | any stranger appears |
| 17.7 | Being a participant on an outing | does **not** put you on anyone's post automatically | separate | participation auto-tags |

17.7 is the participant/tagged distinction. Joining an outing must never silently consent
you to appear in photos posted from it later.

17.4/17.5 are the documented block behaviour: **pending tags are deleted** (an outstanding
request across a block is the backdoor), **accepted tags survive but become mutually
invisible** (the consent really happened, and third parties are not party to the block —
a later block should stop contact, not rewrite history).

---

## TEST 18 — TAG MANAGEMENT  *(NOT YET TESTED — DEVICE REQUIRED)*

| # | Step | Expected | PASS | FAIL |
|---|---|---|---|---|
| 18.1 | A: Tag people on a post with a pending offer | row reads "Waiting for them · Cancel" | shown | reads as tagged |
| 18.2 | A taps **Cancel** | offer withdrawn; B's request disappears | gone | remains |
| 18.3 | A tries to cancel an **accepted** tag | not offered — an author cannot un-accept for someone | no cancel action | author can remove it |
| 18.4 | B removes themselves from an accepted tag | "with B" disappears everywhere | gone | remains |
| 18.5 | A tries to re-tag B after 18.4 | **refused** — leaving is as final as declining | refused | re-offered |
| 18.6 | Settings → Privacy | "Who can tag you" shows three options, **People on the same outing** preselected | correct default | defaults to Anyone |
| 18.7 | Tag requests screen with none pending | empty state explains what will appear here | explained | blank screen |
| 18.8 | Tag requests while offline | error state with Retry — **not** "no requests" | error shown | claims empty |

18.8 matters for the same reason as the Hidden People error state: telling someone they
have no tag requests when the query failed hides a decision they need to make.

---

## TEST 19 — THE MESSAGE PERMISSION LADDER  *(NOT YET TESTED — DEVICE REQUIRED)*

**Prerequisite:** section 0.6 — **B must have zero explorer credits.** Run
`select public.explorer_credits('<B_UUID>');` and confirm it returns `0` immediately before
starting. If it returns 1+, 19.4 (the entire feature) cannot be tested with B and you need
a fresh account. This is why 19-21 run first.

Three states, and the middle one is new. **B must have zero explorer credits** for this to
mean anything — a fresh account that has posted nothing verified and finished no outing.

| # | Situation (B → A) | Expected composer | PASS | FAIL |
|---|---|---|---|---|
| 19.1 | B opens a thread from A's post ("Ask about this experience") | normal composer, sends immediately | sends | blocked |
| 19.2 | An existing thread between them | normal composer | sends | blocked |
| 19.3 | B has ≥1 credit, no thread | normal composer | sends | request UI shown |
| 19.4 | **B has 0 credits, no thread, no context** | **request** UI: "You can send one message request…" | request UI | old "Explorer Chat is locked" refusal |
| 19.5 | A set "Who can send a request" → **No one** | refused: "not accepting message requests" | refused | request UI shown |
| 19.6 | A set **People you share history with**, and they share none | refused, with the shared-history explanation | refused | request allowed |
| 19.7 | Same, but they were on an outing together | request UI **with the context line** naming it | context shown | generic or absent |
| 19.8 | A blocked B | refused as "unavailable" — **never** "you are blocked" | vague | reveals the block |

19.4 is the whole feature: before this, that person had no path at all.

19.8 matters: an expired decline cooldown returns the *same* wording as a block, on
purpose. Distinguishing them would tell the sender which one it was.

---

## TEST 20 — REQUEST LIFECYCLE  *(NOT YET TESTED — DEVICE REQUIRED)*

| # | Step | Expected | PASS | FAIL |
|---|---|---|---|---|
| 20.1 | B sends a request | A gets a notification that does **not** contain the message text | body hidden | text in the notification |
| 20.2 | — | The request does **not** appear in A's normal Messages inbox | absent from inbox | lands in inbox |
| 20.3 | A opens Messages | a "Message requests" row with a count sits **above** the inbox | shown | absent |
| 20.4 | A opens Message requests | sender, avatar, message, and any shared context | all present | context invented or missing |
| 20.5 | B tries to send a second message before A answers | refused — "your request is waiting" | refused | second message sent |
| 20.6 | A taps **Accept** | opens straight into the thread; B's message is the first message | thread opens with it | empty thread |
| 20.7 | After accepting | A does **not** get a "new message" notification for the message they just accepted | no self-notification | duplicate ping |
| 20.8 | After accepting | the original request notification is marked **read** | cleared | stays unread forever |
| 20.9 | B (after accept) sends more messages | normal DM rules apply | works | still gated |
| 20.10 | A declines a different request | B is **not** told | silent | B notified |
| 20.11 | B tries to re-request after a decline | refused for 30 days | refused | can re-send immediately |

20.7 and 20.8 are the badge-consistency lessons applied again: a count that cannot be
cleared is the exact bug found in the notification badge earlier.

---

## TEST 21 — REQUEST PRIVACY & ANTI-SPAM  *(NOT YET TESTED — DEVICE REQUIRED)*

| # | Scenario | Expected | PASS | FAIL |
|---|---|---|---|---|
| 21.1 | A blocks B while B's request is pending | request **disappears** from A's list, count drops | gone | still listed |
| 21.2 | Same | B cannot see it either; B cannot re-create it | gone both sides | recoverable |
| 21.3 | A blocks B **before** any request | B cannot create one at all | refused | created |
| 21.4 | A **restricts** B, then B sends a request | request **is filed** but A gets **no notification** | silent arrival | notification fires, or request refused |
| 21.5 | A mutes B | requests are unaffected — mute is a feed preference, not a messaging one | unaffected | request blocked |
| 21.6 | B sends 5 requests to 5 different people in a day, then a 6th | 6th refused, "too many requests today" | refused | unlimited |
| 21.7 | An ongoing accepted conversation, many messages fast | **never** throttled | unaffected | rate-limited |
| 21.8 | A third account C | cannot see or enumerate requests between A and B by any route | invisible | retrievable |
| 21.9 | B's profile is private; B sends A a request | A sees name/avatar/message only — **not** B's Passport or activity | limited | request grants extra visibility |
| 21.10 | Request declined → count | badge drops immediately and matches the list | consistent | badge and list disagree |

21.4 is the restrict integration: restrict is **not** a block. A restricted person can
still reach you — they simply do so silently, which is the whole distinction.

21.9 is the rule that a request grants **no** extra visibility. Sending someone a message
must never become a way to read a private profile.

---

## Recording results

Add a verdict to every row as you go. Four values, and only four:

| Verdict | Means |
|---|---|
| **PASS** | You performed it on hardware and the expected behaviour happened. |
| **FAIL** | You performed it and it did not. |
| **NOT TESTED** | You could not run it — no dev build, no third account, no venue to travel to. |
| **BLOCKED** | An earlier failure made it impossible to reach. |

**NOT TESTED is not PASS.** A map row you could not run in Expo Go, or a third-party row
you had no third account for, is NOT TESTED. Recording it as PASS is the one thing that
would make this whole document worthless — everything in here is precisely the set of
claims that source, migrations, RLS catalogs and automated tests *cannot* establish.

## If something fails

Capture **all** of the following. Partial reports cost a round trip.

1. **Which test and row** (e.g. "TEST 1, row 1d.3").
2. **Which device and account.**
3. **Screenshot** of the surface, both devices where relevant.
4. **Exact error text**, verbatim — not a paraphrase.
5. **Metro / console log** around the moment.
6. **For realtime failures only:** did pull-to-refresh fix it? (yes/no — the single most
   useful field in this document; it separates a transport problem from a data problem)
7. **For privacy failures:** which account saw what it should not have, and on which screen.
8. **For anything involving blocks/tags/requests:** the relevant SQL, so a UI bug can be
   told apart from a database one:
   ```sql
   select * from user_blocks    where blocker_id = '<A>' or blocked_id = '<A>';
   select * from post_tags      where tagged_user_id = '<B>';
   select * from message_requests where sender_id = '<B>' or recipient_id = '<B>';
   select public.explorer_credits('<B>');
   ```
9. **Reproducible?** Once, or every time? A one-off is usually environment; every time is
   usually code.
10. **What you expected**, in your own words. If your expectation and the document disagree,
    that is worth knowing on its own — the document may be wrong.

I will classify before proposing anything:

| Category | Typical signature |
|---|---|
| Expected behaviour | matches a documented design decision below |
| Device / environment | one device only; stale bundle; no network |
| Configuration | migration or publication state; wrong account role |
| Frontend bug | data correct on refresh, UI wrong |
| Realtime bug | refresh fixes it |
| Database / RLS bug | refresh does **not** fix it; wrong rows returned |
| Location / permission | GPS, OS permission state, distance wrong |

I will not change production behaviour on an ambiguous observation.

---

## Known-correct behaviours — do not report these as failures

- A **muted** person's profile still opens normally and shows their posts. By design.
- A **restricted** person can still send DMs. That is the whole difference from a block.
- A **blocked** person stays on a shared outing's roster. The host invited both; removing
  them would rewrite someone else's plan. Only their *messages* and *presence* are hidden.
- Follower **counts** stay global — they are a property of that account, not of the viewer.
- Public-trip chat is readable by signed-out users. Pre-existing, deliberate.
- Checking in away from a venue **succeeds** without the confirmed mark. Not a failure.
- Stats with no data are **hidden**, not shown as `0`.
- Badges on **just-finished** and **memory** posts do not animate. Motion is a status light.
- Presence shows only people who set a status. Silence is not rendered as "offline".

## Out of scope this milestone

People search; tag approval; DM request queue; archived-outing entity; admin block review.
