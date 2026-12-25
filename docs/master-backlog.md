# Purday master backlog

One prioritised list for the whole product. Updated as work lands; nothing here is claimed
beyond the evidence column. Status: **Done (prod)** live on purday.app · **Done (preview)**
merged on `design/foundation`, on prelaunch previews, awaiting a release candidate ·
**Open** · **Blocked** (needs owner action, credentials or money) · **Needs approval**
(production migration or data change).

Production today: Cloudflare deployment `4565fe7a` = commit `57d3cd9` (25 Dec 2026).
Rollback: `2cd3f78d` (= `b1f23c6`), then `1223c530` (= `83af701`).

## Evidence base (25 Dec 2026)

- Signed-out route sweep of purday.app, 28 routes × 390 px and 1440 px, headless Chrome
  (`scratchpad/drv/sweep.mjs`): every route renders; no console exceptions on real routes;
  no horizontal page overflow at either width; every tall page scrolls to its bottom.
- Two-account messaging acceptance in production (A on purday.app, B on the deployment URL):
  all checks passed, see `memory/overnight_run_2026_12_25.md`.
- Catalogue: 3,929 venues, 11 events (0 upcoming, latest July 2026), 0 organizers, 4 auth users.

## P0 — breaks trust or blocks a new user

| # | Item | Status | Evidence / note |
|---|---|---|---|
| 1 | Bad or stale place link showed the raw database error ("Cannot coerce the result to a single JSON object") | Done (preview) `0ac3d4b` | now "Listing not found." (EN/FR/AR); network failures get a translated retry message |
| 2 | Signed-out Notifications showed "You're all caught up" + "Mark all as read" (reads as an empty account) | Done (preview) `0ac3d4b` | sign-in prompt, same pattern as Messages |
| 3 | New conversation took 15–30 s to reach an open inbox | Done (prod) `57d3cd9` | Realtime inbox, measured 1.0–1.5 s |
| 4 | Events page empty: 0 upcoming events | Open — pipeline | see P1-9; honest empty state stays until real events are verified |

## P1 — essential, poorly integrated, or missing

| # | Item | Status | Evidence / note |
|---|---|---|---|
| 5 | No unread indicator for messages anywhere outside the inbox | Done (preview) `0ac3d4b` | live badge on desktop menu, Discover and Feed headers; mutes respected, blocks by RLS |
| 6 | Phones could reach Messages only from the Feed header | Done (preview) `0ac3d4b` | Messages icon beside the bell on Discover |
| 7 | "Request sent… waiting" banner stayed after the request was accepted | Done (preview) `0ac3d4b` | clears once the thread has messages |
| 8 | Thread missed my own messages written elsewhere (accepted request, other device) until the 30 s poll | Done (preview) `0ac3d4b` | thread also listens to INSERT where sender = me |
| 9 | Event ingestion: no source key, verification date or cancelled status; no refresh job | Open — Needs approval (migration) | design: `event_sources` + `events.source_key/last_verified_at/status`; ingestion edge fn per reliable source; honest expiry |
| 10 | Group conversations outside outings | Open — design | trip chat already is the group conversation (roster, RLS, Realtime, AI curator). Standalone groups need tables + RLS (migration) |
| 11 | First visit is slow: main script 2.25 MB uncompressed, 4.3 s to download here; Discover paints at ~6 s | Open | measure gzip/brotli size, split heavy modules out of the entry |
| 12 | Store product image 404 (an Unsplash URL in admin-entered product data) | Open | UI should fall back to a neutral tile; data is the owner's |
| 13 | Being added to an outing: notification exists (trip_invite) | Done (prod, Dec 15) | — |

## P2 — quality, accessibility, polish

| # | Item | Status | Evidence / note |
|---|---|---|---|
| 14 | Touch targets under 24 px with text on Saved, Search, Plan, Share, Feed (desktop), Now, Notifications | Open | sweep counts 1–3 per page |
| 15 | Unknown paths silently land on Discover | Open (minor) | consider a not-found page with a way home |
| 16 | `markThreadRead` fires twice on open (focus + messages length) | Open (minor) | harmless PATCH, 204 |
| 17 | Messages inbox refresh relies on a 15 s poll as the fallback | Keep | deliberate safety net |

## Platform tracks

| Track | Status | Note |
|---|---|---|
| Live video, streaming, calls | Open — architecture first | no code exists; provider choice + cost table + adapter interface; no paid activation without approval |
| Push to devices | Blocked | server pipeline live; needs a device build + FCM/APNs verification |
| Real-phone testing | Blocked | emulation only so far; list kept in the completion report |
| trip_messages TRUNCATE/UPDATE grants | Needs approval | RLS refuses updates already; revoke is hygiene |

## Release candidates

- **RC1 (preview):** items 1, 2, 5–8. Commit `0ac3d4b` on `design/foundation`.
