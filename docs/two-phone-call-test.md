# A real call between two people: 10 minutes, two phones

Calls are on in production, but no call between two real phones has ever been proved. Five outing calls were
tried early on 26 December, the last at 05:53; the server only began recording connections at 06:10 that day, so they prove nothing
either way. This test settles it. Use purday.app in the phone's own browser (Chrome on Android, Safari on iPhone).

**Before:** two people, two phones, two Google accounts (A and B). One phone on Wi-Fi, the other on mobile data: that is the
hard case. Both open purday.app and sign in. A and B must have written to each other
once **in both directions** (the phone button stays closed until then). Start at least 5 minutes before or after a full hour, with nobody else
calling: the phones' reports are kept by the hour. Allow the microphone when asked.

| # | Do | Should happen | A | B |
|---|---|---|---|---|
| 1 | B keeps Purday open. A opens the chat with B and presses the phone button | the browser asks A for the microphone; B hears it ring within 3 seconds | | |
| 2 | B answers | both hear each other within 5 seconds; the clock starts on both | | |
| 3 | Each says ten numbers, the other repeats them | all understood, no echo | | |
| 4 | A mutes for 10 seconds | B hears nothing, then hears A again | | |
| 5 | B locks the screen for 20 seconds | write down whether the sound goes on (a browser may stop it) | | |
| 6 | The phone on Wi-Fi switches to mobile data | the call says it is reconnecting and comes back within 15 seconds | | |
| 7 | A turns the camera on, then B | both see the picture | | |
| 8 | A hangs up | the call ends for both; both see it in the call list | | |
| 9 | A calls, B declines; A calls, nobody answers | A is told each time | | |
| 10 | B closes Purday completely; A calls | write down whether anything arrives (alerts on the web are not built: expected nothing) | | |

Write down each phone's model and the time you started. For anything that fails: what you saw, and a screenshot.
Then tell Claude the start time. `sql/call-check.sql` (reads only) gives a verdict for each call. Calls count as proved only at
**BOTH CONNECTED**: each phone separately reported hearing the other, and time was counted for both. "ONE SIDE ONLY", "ANSWERED, NO
SOUND EITHER WAY" and "NOT ANSWERED" are failures to look into, with the step at which each phone stopped.

## While you have the phones: 8 minutes each, before the call

Best with one iPhone and one ordinary Android. On mobile data unless it says otherwise. Mark each: works / does not (what you saw).

| # | Do | Should happen | iPhone | Android |
|---|---|---|---|---|
| A | Open purday.app in a private tab, on mobile data; count the seconds | places appear; write the seconds down | | |
| B | Open a place, then go back | the photo and hours show; back returns to the same spot in the list | | |
| C | Open Radar and allow the location | places around you, nearest first; refusing the location gives an explanation, not a blank page | | |
| D | Settings, French, then Arabic | words change; Arabic reads from the right | | |
| E | Sign in with Google | you come back to the page you left, signed in | | |
| F | Open a chat and type a long message | the keyboard never covers what you type | | |
| G | Make a private outing, send its link to the other phone | the other person opens it, joins, and you are told | | |
| H | Add Purday to the home screen and open it from there | opens full screen, still signed in (an iPhone may ask to sign in again: write it down) | | |
| I | Turn on flight mode, open Purday | it opens and says you are offline | | |

Delete the outing afterwards. Voice messages and photos in chat stay hidden until their storage keys are set: not part of this test.
