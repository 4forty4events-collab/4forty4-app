# Release: experience intelligence (branch `feature/experience-intelligence`)

Nothing here is in production. Live is still RC3 (`1f11d41`, web `77ff78c8`).

## Order, once approved

1. Migrations, one at a time, each checked after: `20261229090000_radar_event_end` (Radar uses the common end rule),
   `20261229100000_saved_event_changes` (notices to savers; unused rights on `trip_messages` removed; undo in its header),
   `20261229110000_chat_extras` (replies, edits, photos, outing cards, typing, online; rollback file in `supabase/rollbacks`).
2. Functions: `chat-photo` (new; needs the private bucket and `VOICE_R2_*` keys; without them photos cannot be sent, the rest of chat is unaffected) and
   `import-places` (no longer stores Google photos; still not to be used without a decision).
3. Web build, preview, then promotion. Rollback: promote `77ff78c8`.
4. Separate, optional data changes: `docs/catalogue-gaps.md`, "Records that look wrong".

## Evidence, 29 December (local stack, headless Chrome)

38 of 38 unit suites. 35 browser and database suites, 890 checks, 0 failed: chat 53, evolve 35, touch 19, audit 161, photos 7,
expiry 28, event looks 13, notices 19, lifecycle 24, events 24, refine 19, journeys 31, joining 31, agencies 18, pages 2, steady 9, policies 1,
server 39, groups 43 + 9, newcomer 22, look 21, landscape 19, voice 39 + 16, calls 32 + 6 + 43 + 13, keyboard 94.
Most ran on the build one label change before the last; audit, voice, photos, expiry and keyboard ran on the last.
Not rerun: calls-video, calls-speed, calls-rules, join (server part), events-many, feed-speed (green on 28 December).

Wishes: 123 measured on 3,674 real places: 122 answered, 0 over a known budget, 0 known closed; a published price in the first eight answers 24% of the time.

Not proved here: real phones, a real call in production, the real private bucket.
