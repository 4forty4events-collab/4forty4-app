# ChatGPT research run

Asked for by the owner on 28 December 2026: up to 48 hours, in their own browser session.

- `log.jsonl`: one line per answer received, with its time. The only source for how much of the run has happened.
- `scenarios.json`: the library. Every entry is an **idea from a language model**: no place, price or hour in it is a fact.
- `batches/`: each answer as received. `rules.json`: advice on combining stops.
- `ingest.mjs`: files an answer, refuses repeats (80% of the words shared with an earlier one).

**Stopped on 28 December 2026 at 21:42.** Four answers (62 scenarios) and one set of 24 rules were collected between
20:53 and 21:01 by driving the browser. OpenAI's terms forbid automated extraction, and the owner then asked for permitted
methods only. This is about eight minutes of collection, not a 48-hour study.

Permitted ways to add more: the owner asks ChatGPT themselves and saves the answer to a file, which `ingest.mjs` files;
scenarios written by hand (`../written.mjs`); requests real visitors type, once there are some.
The question to paste is in `question.md`.

Then `node tools/scenarios/measure.mjs` marks the search engine on everything collected, and `judge.mjs` prints the answers.

On 31 December 2026 the 62 scenarios were compared with Purday: `tools/experience/vs-chatgpt.mjs`, results in `docs/experience-engine.md`. Nothing new was collected.
