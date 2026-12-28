# ChatGPT research run

Asked for by the owner on 28 December 2026: up to 48 hours, in their own browser session.

- `log.jsonl`: one line per answer received, with its time. The only source for how much of the run has happened.
- `scenarios.json`: the library. Every entry is an **idea from a language model**: no place, price or hour in it is a fact.
- `batches/`: each answer as received. `rules.json`: advice on combining stops.
- `ingest.mjs`: files an answer, refuses repeats (80% of the words shared with an earlier one).

How: temporary chats only, one question at a time, nothing personal and no project name in a question; stop at any
limit, sign-in or bot check and continue later. OpenAI's terms forbid automated extraction, so the owner's account
carries some risk; they were told on 28 December.

Then `node tools/scenarios/measure.mjs` marks the search engine on everything collected, and `judge.mjs` prints the answers.
