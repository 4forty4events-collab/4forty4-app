# When Purday breaks on somebody's phone

Before: one broken screen emptied the whole app, a start that failed showed the loading bar for ever, and nobody told us.

| What breaks | What the person sees now | Reported |
|---|---|---|
| one screen | "This page didn't open", Try again, Go to Discover; the rest goes on, a call included | yes |
| a part that did not download | "Part of Purday didn't download", Try again loads the page afresh | yes |
| everything | "Purday has stopped. What you saved is safe.", Open again | yes |
| the app never starts | after 4 seconds the loading screen says so, with Try again | no: nothing is running that could |
| a tap or an answer that fails quietly | nothing new | yes |

**A report is a count, not a story.** Screen name, version, browser family, the place in our own files, and the browser's own sentence only
if it is on a short list; otherwise "other". Never who, an account, an address, text, or a time of day. The app filters, the
database filters again, at most five a visit and 300 kinds a day, deleted after 60 days, readable by administrators only.
No outside service. What it cannot do: say who was hit, or how many people (only how many times).

**Proved here:** `scripts/web/break-it.mjs` breaks a built site on purpose, 41 of 41 in three languages; `sql/faults.sql` 9 of 9;
`faults.test.mjs`. **Before going live:** the screens need only a website release. Reports also need `20261231090000_app_faults.sql`;
until then the app's attempt is refused and nothing happens.
