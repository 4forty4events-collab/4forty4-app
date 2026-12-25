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
| 11 | First visit is slow: main script 2.25 MB uncompressed (~600 KB compressed), Discover paints at ~6 s here | Partly done (preview) `a28c4ac` | FR/AR catalogs (16% of the entry) now load on demand: entry 2.26→1.96 MB, gzip 597→534 KB; English visitors fetch no catalog chunk (verified). Next: react-dom/RNW are fixed cost; start-up fan-out of ~15 discover calls remains |
| 12 | Store product image 404 (an Unsplash URL in admin-entered product data) | No change needed | card already shows its gradient + wordmark behind a failed image; the URL is the owner's product data |
| 13 | Being added to an outing: notification exists (trip_invite) | Done (prod, Dec 15) | — |

## P2 — quality, accessibility, polish

| # | Item | Status | Evidence / note |
|---|---|---|---|
| 14 | Touch targets under 24 px (hitSlop is ignored on web) | Done (preview) `2df6450`, `1fea851` | shared `TAP` 32 px minimum; re-sweep: 0 small targets on Saved, Search, Plan, Share, Feed at 390/1440 (only Leaflet's own attribution links remain) |
| 15 | Unknown paths silently land on Discover | Deferred | a `*` route would also catch screens on automatic paths (e.g. `/DmThread?…`) and break their reload; needs explicit paths first |
| 16 | `markThreadRead` fires twice on open | Done (preview) `2df6450` | fires only when an incoming message is unread |
| 17 | Messages inbox refresh relies on a 15 s poll as the fallback | Keep | deliberate safety net |

## Platform tracks

| Track | Status | Note |
|---|---|---|
| Live video, streaming, calls | Planning approved 25 Dec — NOT to be implemented yet | `docs/live-video-architecture.md` is the single source: lifecycle (cancel/reject/unanswered 45 s/drop 30 s/backgrounding/initiator leaves/owner ends), server-only state + one-active-call index, token re-check on every renewal, notification withdrawal + stale-push handling + missed calls, quotas/ceilings/kill switches, no recording by default, provider comparison with official prices, cost scenarios for 100/500/1,000 callers, acceptance matrix, 7 owner decisions (§10). Build order: outing audio → outing video → 1:1 → livestream. Do not re-audit; resume from §10 decisions |
| Push to devices | Blocked | server pipeline live; needs a device build + FCM/APNs verification |
| Real-phone testing | Blocked | emulation only so far; list kept in the completion report |
| trip_messages TRUNCATE/UPDATE grants | Needs approval | RLS refuses updates already; revoke is hygiene |

## Release candidates

- **RC1 (preview, verified):** items 1, 2, 5–8, 11 (partial), 14, 16. Commits `0ac3d4b`, `a28c4ac`, `2df6450`, `1fea851` on `design/foundation`; previews prelaunch + prelaunch-b. No database change.
  - Two-account check on preview: B sends → A's Messages badge "1 unread" in 1.3 s on Discover, also on the Feed header; opening the thread cleared it and B saw "Seen"; unsend emptied A's thread live; DB back to 0 DMs / 0 requests / 0 message notifications, 85 trip messages.
  - Signed-out: `/notifications` and `/messages` show sign-in prompts; `/p/venue/<missing>` and `/p/venue/not-a-uuid` show "Listing not found."; 0 console errors.
  - French chosen → page renders in French from the separate chunk; reset to English.
