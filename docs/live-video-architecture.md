# Live video, livestreaming and calls — architecture

Status: **steps 1–3 (outing, group and 1:1 audio/video calls) are built and tested locally, 25 Dec 2026**, on LiveKit; see `calls-and-voice-handover.md`. Livestreaming is not built. The text below is the original plan (the webhook was replaced by check-ins from each app). Original status: planning only. No migration,
no call code, no provider account, no paid service. Nothing here is visible in the product.

## 1. Scope and build order (fixed)

1. Outing **audio** calls — people on one outing (`trip_participants` roster), 2–8 people.
2. Outing **video** calls — same rooms, camera added.
3. **One-to-one** calls from an existing conversation (`direct_messages` thread).
4. **Place/event livestreaming**, with moderation and reporting.

Out of scope: public rooms, stranger calls, recording by default.

## 2. Data model (planned, one migration when approved)

- `calls`: `id`, `kind` (`outing` | `direct` | `live`), `trip_id` (outing) / `user_a,user_b`
  (direct, ordered pair) / `venue_id|event_id` (live), `started_by`, `status`
  (`ringing` | `active` | `ended`), `end_reason` (`hung_up` | `cancelled` | `rejected` |
  `unanswered` | `empty` | `max_duration` | `stale` | `killed` | `revoked`), `provider_room`,
  `started_at`, `answered_at`, `ended_at`, `last_heartbeat_at`, `recording` (bool, default false).
- `call_participants`: `call_id`, `user_id`, `state` (`invited` | `joined` | `left` |
  `rejected` | `removed`), `joined_at`, `left_at`, `last_seen_at`, `token_expires_at`.
- `call_usage_daily`: `user_id`, `day`, `participant_seconds` (quota ledger, server-written only).
- `call_settings` (single row, admin-only): `enabled`, `kind_enabled` jsonb, per-user daily
  minute quota, max room duration, max concurrent rooms (global and per user), global monthly
  participant-minute ceiling, `recording_allowed`.
- Partial unique index: **one non-ended call per outing** (`unique (trip_id) where status <> 'ended'`)
  and one per direct pair. This makes duplicate active calls impossible at the database level.

## 3. Responsibilities: RLS, RPC, Edge Function

| Layer | Owns | Never does |
|---|---|---|
| RLS | `calls` / `call_participants` readable only by roster members (outing), the two people (direct), the broadcaster + permitted viewers (live). **No client INSERT/UPDATE/DELETE** on any call table. | — |
| RPC (security definer) `start_call(kind, target)` | Resolves the room from the **server's own rows**: `target` is a trip id or a user id, and membership/eligibility is checked from `trip_participants` / the `enforce_explorer_chat` ladder / blocks. Applies kill switch, quotas, concurrency, the one-active-call index. Inserts call + invited participants. | Accepts a room name, participant list or permission flag from the client. |
| RPC `answer_call`, `reject_call`, `leave_call`, `end_call`, `cancel_call` | State transitions with the caller's `auth.uid()`; each re-checks membership and blocks. | — |
| Edge Function `call-token` | Called with the user's JWT and a `call_id` only. Re-runs the membership + block + quota + kill-switch check **every time it mints or renews**, then signs a provider token valid ≤ 10 minutes for exactly that room and identity (`auth.uid()`). Provider secret lives only here. | Trust the room id or identity in the request body. |
| Edge Function `call-webhook` | Verifies the provider's webhook signature; records joins/leaves/room-finished into `call_participants` / `calls`; meters `call_usage_daily`. | — |
| Cron (`run-schedulers`) | Stale-call sweep (§5), quota resets, usage roll-up and alerts. | — |

Token renewal: the client asks `call-token` again before expiry. If the user has since been
removed from the outing, blocked, over quota, or the call ended, renewal is refused and the
server also asks the provider to **remove that participant** (provider "remove participant"
API), so an unexpired token cannot keep them in the room.

## 4. Call lifecycle

**Ringing (direct and outing).** `start_call` → `status=ringing`, invited rows, `call_incoming`
notifications. Ringing lasts at most **45 s**.

| Event | Outcome |
|---|---|
| Caller cancels before anyone answers | `cancel_call` → `ended/cancelled`; incoming notifications withdrawn (§6); recipients see "Missed call" only if the preference is on. |
| Recipient rejects (direct) | `ended/rejected`; caller sees "Declined" (no reason). |
| Recipient rejects (outing) | that participant `rejected`; call continues for others. |
| Nobody answers in 45 s | server marks `ended/unanswered` (cron + client timer; server is authoritative); missed-call notification. |
| Two people call each other at once (direct) | the unique pair index lets only one `start_call` succeed; the second caller is returned the existing call and joins it. |
| Second person starts a call in an outing with a call already active | returned the existing call → "Join call", never a second room. |
| User already in another call receives an incoming call | shown as incoming with "End current & join" / "Decline"; never auto-switches. |
| Participant network drop | provider reconnects automatically (ICE restart, then full reconnect). UI shows "Reconnecting…"; after **30 s** without return the participant is marked `left`. |
| App backgrounded (native) | audio continues where the OS allows (background audio mode). Video pauses camera publishing. If the OS suspends the app, provider timeout (~15 s) → `left`. |
| Reconnect after drop / returning to foreground | client asks `call-token` again (full re-check) and rejoins if the call is still active. |
| Initiator leaves an outing call | call **continues** while ≥ 2 participants remain; initiator has no special power after leaving. |
| Who can end an outing call for everyone | the outing owner and editors (same roles that can edit the outing). Anyone can leave. |
| Last participant leaves / only one left for 2 min | `ended/empty`, provider room deleted. |
| Max room duration reached (default 2 h) | warning at −5 min, then `ended/max_duration`. |
| Kill switch flipped | all active calls `ended/killed`, provider rooms deleted, new `start_call` refused. |

**Stale-call cleanup.** Every minute the scheduler ends any call where: `ringing` older than 45 s;
`active` with no `joined` participant `last_seen_at` in 2 min; provider reports the room
finished; or the room exceeds max duration. A call is shown "active" only from `status`, and
status can only be set by the server, so nothing remains falsely active past one sweep.

## 5. Notifications

- `call_incoming` is created by `start_call`, with `payload.call_id` and an `expires_at`
  = ringing deadline. Delivered through the existing ledger and `deliver-push`.
- **Cancellation:** when the call leaves `ringing`, the server deletes the `call_incoming`
  rows (same pattern as unsend deleting the message notification) and sends a silent
  "call ended" push so devices dismiss the banner.
- **Already-delivered pushes:** tapping one always opens a "joining…" screen that first calls
  `call-token`; an ended or expired call shows "This call has ended" — it never opens a room.
  The in-app list hides any `call_incoming` past `expires_at`.
- **Missed call:** `call_missed` notification for invited people who never joined, when the
  call ends as `unanswered` or `cancelled`. Groups by outing ("3 missed calls in Saturday souk").
- **Preferences:** new `user_settings` toggles: allow calls from outing members (default on),
  allow calls from conversations (default on), missed-call notifications (default on). Off =
  `start_call` does not ring that person (outing) or refuses (direct). Muted/blocked people never ring.

## 6. Cost and abuse controls

- Per-user daily participant-minute quota (start: 120 min/day), checked at `start_call`,
  `answer_call` and every token renewal; metered from provider webhooks.
- Max room duration 2 h; max concurrent rooms per user 1; global concurrent-room ceiling
  (start: 20) and a **global monthly participant-minute ceiling set below the free allowance**.
- Usage alerts at 50 / 80 / 100 % of the monthly allowance (scheduler → admin notification
  and email); at 100 % new calls are refused until the owner raises the ceiling.
- Emergency kill switches in `call_settings`: all calls, per kind (audio/video/direct/live), and
  recording; take effect at the next `start_call` / token renewal and end active rooms.
- Provider-side billing alerts and spend caps set in the provider dashboard (owner action).
  LiveKit's free Build plan is a hard cap (requests fail beyond it); Cloudflare bills overage,
  so its usage alert is mandatory.
- Rate limits: `start_call` at most 10/hour per user; ringing the same person at most 3 times in 10 min.
- **No recording by default.** Recording only for livestreams, turned on by the broadcaster,
  with a persistent "Recording" indicator and a notice shown to every viewer before joining.
  Calls (outing and direct) are never recorded in v1.

## 7. Provider comparison (official pages, read 25 Dec 2026)

| | Cloudflare Realtime SFU (+TURN) | Cloudflare RealtimeKit | LiveKit Cloud |
|---|---|---|---|
| What it is | raw WebRTC SFU; we build the client logic | SDK + managed rooms on top of the SFU | managed open-source SFU with full SDKs |
| Pricing basis | egress **$0.05/GB**; first **1,000 GB/month free**, shared by SFU and TURN; ingress free; TURN free when used with the SFU | A/V participant **$0.002/min**, audio-only **$0.0005/min**, each after **10,000 min/month** included; recording/RTMP/HLS export $0.010/min (audio $0.003) after 100 min | Build $0: **5,000 participant-min, 50 GB**, hard cap. Ship from **$50/mo**: 150,000 min (then $0.0005/min), 250 GB (then $0.12/GB). Scale from $500/mo: 1.5M min, 3 TB (then $0.10/GB) |
| Concurrency | not stated as a plan limit | not stated | Build 100, Ship 1,000, Scale 5,000 concurrent connections |
| Recording | via Stream/R2, our build | export rows above | Ship: 600 transcode min then $0.02/min video, $0.005 audio |
| Storage | R2 pricing (separate) | R2 | not stated (own bucket) |
| Web | WebRTC in all modern browsers; we write session handling | web SDK | JS SDK |
| React Native / Expo | generic RN WebRTC (`react-native-webrtc`), dev build | "web and mobile SDKs" (RN details not confirmed on the pages read) | official RN SDK; **Expo Go not supported, needs a development build** |
| Reconnection | ours to implement (ICE restart) | SDK-managed | built in: resume → ICE restart → full reconnect with `Reconnecting`/`Reconnected` events; UDP → TURN/UDP → TCP → TURN/TLS fallback |
| 2–8 person rooms | fine (SFU) | fine | fine |
| Livestreaming | WHIP/WHEP with Stream | RTMP/HLS export | RTMP/HLS egress |
| Lock-in / self-host | proprietary; WebRTC standard on the wire | proprietary SDK | **open source server**: can self-host later with the same SDK |

## 8. Monthly cost scenarios (assumptions, not measurements)

Purday has no call usage data. These are planning assumptions, stated so they can be replaced:
each monthly active caller joins **4 calls a month**, **20 min each**, **4 people per call**
(80 participant-minutes per caller). Audio ≈ 40 kbit/s per stream received; video ≈ 600 kbit/s per
stream received (one simulcast layer); each person receives 3 streams. So per caller per month:
audio ≈ 72 MB egress, video ≈ 1.08 GB egress.

| Monthly active callers | Participant-min | Audio egress | Video egress |
|---|---|---|---|
| 100 | 8,000 | 7 GB | 108 GB |
| 500 | 40,000 | 36 GB | 540 GB |
| 1,000 | 80,000 | 72 GB | 1,080 GB |

Estimated provider bill per month (USD, list prices above, excluding tax and recording):

| Callers | CF Realtime SFU audio / video | CF RealtimeKit audio / video | LiveKit audio / video |
|---|---|---|---|
| 100 | $0 / $0 | $0 / $0 | $50 (Build cap 5,000 min exceeded → Ship) / $50 |
| 500 | $0 / $0 | $15 / $60 | $50 / ≈ $85 (290 GB over) |
| 1,000 | $0 / ≈ $4 (80 GB over) | $35 / $140 | $50 / ≈ $150 (830 GB over) |

Readings: the raw Cloudflare SFU is cheapest but we build signalling, reconnection and mobile
handling ourselves (more engineering, more risk). RealtimeKit and LiveKit buy that engineering.
LiveKit's free tier covers roughly 60 audio callers/month under these assumptions and is a hard
cap (safe: it fails instead of billing). Doubling call length or group size roughly doubles every figure.

## 9. Acceptance matrix (to be written with the build)

| Area | Cases |
|---|---|
| Authorisation | roster member can start/join; non-member refused at `start_call` and `call-token`; removed-from-outing mid-call is ejected at renewal; direct call only with an existing thread; forged trip id / user id / room name refused |
| Blocks | blocked either way: cannot ring, cannot join, existing call ejects at renewal; muted person does not ring |
| Tokens | expired token rejected by provider; renewal re-checks; revoked participant removed from room |
| Duplicates / concurrency | two `start_call` on one outing → one room; simultaneous direct calls → one call; incoming while in a call; global and per-user concurrency limits |
| Lifecycle | caller cancel; recipient reject (direct + outing); 45 s unanswered; initiator leaves; owner ends for all; last participant leaves; max duration |
| Resilience | network drop and recovery (socket close, offline toggle); backgrounding on Android and iOS; reconnect after 30 s marks left |
| Notifications | incoming created; withdrawn on cancel/answer elsewhere; stale push opens "call ended"; missed-call created once; preferences respected |
| Quotas / kill switch | daily quota refusal; global ceiling refusal; kill switch ends active rooms |
| Stale cleanup | ringing past 45 s ended; active with no heartbeat ended; nothing shown active after the sweep |
| Acceptance | two-account (A/B) audio + video on web; three-plus participant outing call; on real phones (dev build) |

## 10. Decisions that need the owner

1. Provider: Cloudflare Realtime SFU (cheapest, most engineering), Cloudflare RealtimeKit, or LiveKit Cloud (best React Native SDK, self-host path).
2. Whether to accept any recurring cost (LiveKit Ship $50/month as soon as usage passes the free cap) or to hold at free allowances with hard ceilings.
3. Starting limits: daily minutes per user (120), max room duration (2 h), global ceilings.
4. Who can end an outing call for everyone (proposed: owner + editors).
5. Native calls need a development build (no Expo Go) — confirms the build pipeline decision.
6. Livestream recording policy and moderation staffing before step 4 ships.
7. Approval of the migration (§2) when the build starts.
