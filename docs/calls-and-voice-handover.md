# Voice messages and calls: what is needed to switch them on

**Calls: sound and video, one-to-one, group and outing** (`release-rc3.md` says what is live). Voice messages are
not live: their private bucket doesn't exist and the Cloudflare token in `.env` isn't allowed to create it.

## Limits on calls and video
LiveKit's free Build plan: 5,000 participant-minutes, 50 GB downstream a month, shared by all free projects on the
account. At the limit calls fail; there is no bill. https://docs.livekit.io/deploy/admin/quotas-and-limits/
Purday stops earlier (`call_settings`): 4,500 participant-minutes, `monthly_data_mb` 40,000 (an estimate: 0.11 MB/s for a
one-to-one picture, 0.065 in a group, 0.006 for a voice), 6 cameras a call, 2 hours a person a day, 20 calls at once.
40 GB is about 50 hours of one-to-one video. When it runs out cameras go off and the call goes on.
Who can ring whom: someone who has written to you or accepted your message request. Blocks, "Allow calls" off and mutes are respected.
Video off: `update call_settings set video_allowed = false;`  All calls off: `update call_settings set enabled = false;`

## Voice messages
1. Apply `20261225180000_group_conversations.sql`, then `20261226110000_voice_notes.sql`.
2. Create a **private** R2 bucket (no public domain), e.g. `purday-voice`, on the 4forty4events account.
   CORS: `PUT`, `GET` from `https://purday.app`; allowed header `content-type`.
   The existing R2 key must be allowed to use it. R2's free allowance is 10 GB; a minute of voice is about 0.5 MB.
3. Set the function secret `R2_PRIVATE_BUCKET_NAME=purday-voice`; deploy `voice-note`.
4. Release the web app (its `_headers` now allow the microphone; before this the site blocked it).

Until 1–3 are done the microphone button is not drawn. Tested against a stand-in for R2 that checks
signatures; the first upload to the real bucket is still to be verified.

## Calls
Secrets `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` are set (26 Dec); LiveKit accepted the key (one read-only request).
1. LiveKit project settings: turn **off** "Automatically create rooms on participant join". The server opens each
   room itself, so a leftover token can't reopen an ended call.
2. Apply `20261226120000_calls.sql`; deploy `call-token`; release the web app. Calls are still off.
3. Switch on: `update call_settings set enabled = true;` Off again, ending live calls within a minute:
   `update call_settings set enabled = false;`

Who gets a token (`call_token_gate`, tested by `e2e/calls-access.mjs`, 26 checks): signed in, joined this call, still on
the outing or in the conversation, no block, outing not completed or cancelled, calls switched on. It must be used within
2 minutes, for one room. 10 requests a minute and 60 an hour per person. If an outing finishes during a call, the call ends.

Limits as shipped (`call_settings`): 120 minutes per person per day, 2 h per call, 20 calls at once, 4,500
participant-minutes a month — under LiveKit's free 5,000, which is a hard stop, not a bill.

## What was tested, and how
Two and three real Chrome windows through a real LiveKit 1.14 server with real tokens; only the camera
and microphone were Chrome's test devices. Sound and picture were confirmed from decoded frames and audio
energy, not from the interface. `e2e/calls.mjs` 43/43, `e2e/voice.mjs` 39/39, rollback 6/6.

## Not tested / not available
- Real phones, Safari, Firefox, real microphones and echo, networks that need TURN (LiveKit Cloud provides it).
- **Android and iOS apps have no calls**, and voice messages there show "web only": both need native
  modules and a development build. No call or record button is drawn in them.
- With the site closed, nothing rings: a closed web page can't be reached. The person sees a missed call.
