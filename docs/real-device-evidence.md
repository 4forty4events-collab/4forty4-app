# What has been proved on real devices, and what has only been simulated

Two different things, never mixed. **Simulated**: a browser on the development computer, phone-sized, with Chrome's artificial
microphone and camera. **Physical**: a person holding a phone. Only the last column counts for the milestone "works for real people".
No names or numbers here (the repository is public); the raw evidence is on the owner's computer, in `purday-evidence`.

| What | Simulated | Physical iPhone, Safari | Physical Android, Chrome |
|---|---|---|---|
| Pages open in English, French, Arabic | 30 of 30 on purday.app, 31 Dec | not tested | not tested |
| First visit on mobile data | slowed line: 4.6 to 10 s | not tested | not tested |
| Google sign-in returns to the page | not in this record | not tested | not tested |
| Radar with a real location | invented location | not tested | not tested |
| Keyboard never covers the message box | `keyboard.mjs`, sizes only | not tested | not tested |
| Messages both ways | 53 of 53, test copy | not tested | not tested |
| Outing link opened and joined | 52 and 31, test copy | not tested | not tested |
| Installed on the home screen; opens offline | offline in Chrome and Edge | not tested | not tested |
| Sound both ways in a call | 43 of 43, two Chrome windows, local call server | not tested | not tested |
| Video both ways | the same | not tested | not tested |
| Call from Wi-Fi to mobile data | not possible here | not tested | not tested |
| Call comes back after a short loss | loss imitated in Chrome | not tested | not tested |
| Alert with Purday closed | 20 of 20, Chrome on Windows with Google's real delivery; not live | not tested | not tested |
| A broken screen says so, with a way on | 41 of 41, broken on purpose; not live | not tested | not tested |
| One group, three people | 43 of 43, test copy | not tested | not tested |
| **Server says BOTH CONNECTED** | n/a: only a live call counts | **not yet** | **not yet** |

Rules: a cell changes to "works" or "fails" only with a date, the phone's model, the browser, and either the server's record or what the
person saw. Calls are called verified in production only when `sql/call-check.sql` says BOTH CONNECTED for a call between two phones.
