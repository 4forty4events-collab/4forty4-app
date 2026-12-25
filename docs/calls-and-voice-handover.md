# Voice messages and calls: what is needed to switch them on

Both are built and tested on an isolated local stack (`tools/local-supabase`). **Neither is on in
production**: nothing here has been deployed.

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
1. In LiveKit Cloud (the project behind the existing `LIVEKIT_URL` secret): Settings → Keys → create a key.
2. Set the function secrets `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` (**both missing today**: this is
   the only thing that cannot be done without the account owner). Never put them in the app or `.env`.
3. Apply `20261226120000_calls.sql`; deploy `call-token`; release the web app.
4. Switch on: `update call_settings set enabled = true;` Off again, ending live calls within a minute:
   `update call_settings set enabled = false;`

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
