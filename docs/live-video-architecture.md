# Live video, livestreaming and calls — architecture (25 Dec 2026)

Status: **design only.** No code, no provider account, no paid service. Nothing below is
switched on until the owner approves a provider and its cost.

## What Purday actually needs

Ranked by how directly it serves "going out together":

1. **Outing call** — the people on one outing (the `trip_participants` roster) talk or see
   each other while they meet up: "I'm at the gate, where are you?" 2–8 people, minutes long.
2. **One-to-one call** from an existing conversation (`direct_messages` thread), same
   permission ladder as messaging: only people who already have a thread.
3. **Live from a place** — one person broadcasts a short stream from a venue or event to
   followers. Highest moderation and cost risk; last.

Not planned: open public rooms, stranger calls, recording by default.

## Rules carried over from the Design Bible and the safety layer

- Nobody can be called who could not be messaged. The server issues call tokens only after
  the same checks as `enforce_explorer_chat` and the block list (`safety_visibility`). A
  blocked person cannot ring, see a live, or join a room.
- No fabricated presence: "live now" shows only while the provider reports the stream as
  publishing; viewer counts come from the provider, never estimated.
- Location: a live from a place names the place the broadcaster picked, never raw coordinates
  (same rule as Explorer Network live posts).
- Nothing is recorded unless the broadcaster turns it on, and viewers are told.
- Reports: a live and a call participant can be reported through the existing `reports`
  table (new `subject_type` values; migration needed).

## Shape

```
client (web + native)                Supabase                       media provider
  CallButton / LiveSheet  ──rpc──▶  start_call(room_kind, room_id)    (WebRTC SFU)
                                    • checks roster / thread / blocks
                                    • inserts calls row
                                    • edge fn mints short-lived token ──▶ provider API
  join with token  ───────────────────────────────────────────────────▶ room
  Realtime on calls row  ◀── call state (ringing / live / ended), webhooks from provider
```

- `calls` table: id, kind (`outing`/`direct`/`live`), room ref (trip id, thread pair or venue),
  started_by, started_at, ended_at, provider_room, status. RLS: readable by the same people
  who can read the room (roster members / the two thread participants / followers for live).
- Ringing uses the existing notifications ledger + push pipeline (`deliver-push`), new type
  `call_incoming`; it expires when the call ends.
- An adapter interface (`lib/calls/provider.js`: `join(token)`, `leave()`, `toggleMic()`,
  `toggleCamera()`, events) keeps the provider swappable. Web uses the provider's JS SDK;
  native needs a development build (the provider's React Native module), so calls will not run
  in Expo Go.

## Provider options (owner decision: cost)

| Option | What it is | Cost shape | Fit |
|---|---|---|---|
| Cloudflare Realtime (Calls) | managed SFU on the network Purday already deploys to | usage-based egress after a free allowance | same account as hosting; no extra vendor |
| LiveKit Cloud | open-source SFU, hosted | free tier, then per participant-minute | best React Native SDK; can self-host later |
| Self-hosted LiveKit | same software on our own server | a server running all month | cheapest at scale, needs ops |
| Peer-to-peer WebRTC only | browsers connect directly, TURN server for NAT | TURN bandwidth | only workable for 1:1, fails often on mobile networks without TURN |

Current prices must be checked on the day of the decision. Each option above has
recurring or usage cost beyond a free allowance and needs owner approval.

Recommendation: start with **outing calls, audio first**, on a provider with a free
allowance (Cloudflare Realtime or LiveKit Cloud) behind the adapter, capped by a server
side minutes quota per user per day (pattern: `upload_events` quota in r2-presign).

## Build order once approved

1. Migration: `calls` table, RLS, `start_call` / `end_call` RPCs, `call_incoming` notification type.
2. Edge function `call-token` (provider secret stays server-side).
3. Outing call: button in the outing workspace header, audio, then camera.
4. Direct call from a thread.
5. Live from a place, with reporting and moderation queue.

## Tests to write

Permission matrix (roster member / non-member / blocked / thread / no thread), token expiry,
call ends when the last person leaves, ringing notification removed when the call ends,
quota refusal, and two-account acceptance like the messaging tests.
