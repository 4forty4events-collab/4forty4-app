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
