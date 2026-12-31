# Alerts when Purday is closed (web push)

Built on `feature/reliability`, tested, **not live and invisible until switched on**. Costs nothing and needs no account.

**How.** A person presses a switch (Settings, or once on the Notifications page); only then does the browser ask. The browser gives an
address at its own maker's delivery service and two keys; `register_web_push` stores them. `deliver-push`, which already runs every
minute, seals each waiting notification for that browser and sends it. `public/sw.js` shows it; pressing it opens the right page, without
reloading a Purday that is already open.

**Privacy.** An alert about a private, group or outing message says who or which group, never the words. Google, Mozilla, Apple or Microsoft
carry it sealed and cannot read it, though they see that something was sent to that browser, and when. Signing out or switching off forgets the browser.
Something already read in Purday is not announced. Addresses outside those four carriers are refused, by the database and by the sender.

**Depends on:** each browser maker's free delivery service. Nothing else: the sealing (RFC 8291, RFC 8292) is 60 lines of ours and
matches the published example byte for byte.

**Limits, plainly.**
- iPhone: only after Purday is added to the home screen and opened from there ([Apple's rule](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)). The switch explains it.
- Up to a minute late: the sender runs once a minute.
- **A call does not ring on a closed phone.** A missed call is announced afterwards. Ringing means sending at once and touching the call code: only after the two-phone test.
- A group gives one alert until it is read, not one per message.
- Words are in English, French or Arabic for messages, outings, followers, calls and changed events; other kinds keep the server's English.
- Some Android makers stop browsers in the background; only a real phone will tell.

**Proved here:** `e2e/web-push.mjs` 20 of 20, with real Chrome on Windows and Google's real delivery, every Purday page closed;
`sql/web-push.sql` 8 of 8; `webpush.test.mjs`. **Not proved:** any phone, Safari, Firefox.

**To switch on, in this order (each needs the owner's yes):**
1. make the signing keys once; the private one goes only into the function's secrets (`WEB_PUSH_PUBLIC`, `WEB_PUSH_PRIVATE`). Losing it means everybody switches alerts on again;
2. apply `20261231120000_web_push.sql` (undo: same name in `rollbacks`);
3. publish `deliver-push`; without the keys it behaves exactly as today;
4. build with `EXPO_PUBLIC_WEB_PUSH_KEY` and publish the website. Without it the switch does not appear.
