# The experience engine (31 December 2026)

What changed in how Purday chooses places, and how it was measured. Branch `feature/experience`; preview only.

## How it was tested

- **ChatGPT: 62 scenarios compared.** An earlier version of this page said 0; that was wrong. On 28 December 2026, 20:05-21:42, chatgpt.com really answered in the browser: 61 example requests, then 4 answers holding 62 scenarios (each with ChatGPT's own order of stops) and 24 rules for combining stops (`tools/scenarios/research/`). All of it was typed into **Temporary Chats**, which ChatGPT does not keep in the account's history, so the owner cannot find it there; the evidence is the session record and its screenshots, kept on the owner's computer only. A first attempt in a normal chat was typed but never sent, and no existing conversation was opened. A further question at 21:41 failed while being typed and was never sent. Nothing was sent to ChatGPT after that. On 31 December the site was opened once to see that the session is signed in; no prompt was sent, because OpenAI's terms (in force since 1 January 2026) forbid to "Automatically or programmatically extract data or Output" (https://openai.com/policies/row-terms-of-use/).
- **Alternative benchmark, run in full:** 1,786 different outing requests (19 reasons, 19 places, 6 times of day, varied budgets, and "on foot" or "indoors" on some) and 100 "best places for…" questions (8 kinds, 10 cities). Each was asked of the planner as it was before, and of the new one.
- **The judge is a set of fixed rules** (`tools/experience/judge.mjs`), separate from the engine's own scoring and the same for before and after: a plan was given, enough in it, nothing odd, open or at least half with known hours, a meal at mealtime, suits the reason, within budget, varied, no fast food on a romantic evening, on foot when asked, indoors when asked, no viewpoint in the dark, nothing unsuitable for children.
- It is written by the same hands as the engine and judges facts, not charm. **No real person has judged these plans.**

Run again: `node tools/experience/bench.mjs after`, `… after-evening --evening`, `node tools/experience/bench-lists.mjs`, `node tools/experience/week-of-plans.mjs`, `node tools/experience/home-after.mjs` then `node tools/experience/repeat.mjs before after`.

## Results

Share of requests where every rule was met:

| | Before | New engine, today's data | New engine + the evening places waiting for approval |
|---|---|---|---|
| All 1,786 requests | 30% | 46% | 58% |
| Algiers and its areas | 50% | 81% | 85% |
| Oran | 12% | 14% | 65% |
| Constantine | 3% | 3% | 67% |
| Annaba | 0% | 0% | 36% |
| Béjaïa | 14% | 14% | 22% |
| Tipaza | 19% | 19% | 19% |
| Tlemcen | 4% | 4% | 18% |
| Boumerdès | 19% | 16% | 16% |
| Sétif | 0% | 0% | 7% |
| Tizi Ouzou | 1% | 1% | 3% |
| A night out with friends | 5% | 45% | 63% |
| Romantic day for two | 33% | 44% | 60% |
| On foot | 12% | 40% | 51% |
| Rain | 17% | 44% | 58% |

"Best places for…" questions answered well: **13 of 100 before, 43 now, 53 with the evening places**. ("Before" is the closest list the live site has for the question, in its order.) Below three real candidates no list is shown: 54 of the 100 today, mostly in the smaller cities.

Repetition on Discover (one device, 7 days, 4 visits a day, live catalogue):

| | Before | Now |
|---|---|---|
| Cards shown twice on one screen | 10.3 | 0.1 |
| Same places as the day before | 97% | 22% |
| Different places in a week | 65 | 205 |
| Places present on every visit | 32 | 3 |
| Mean rating (weighed by votes) | 4.41 | 4.38 |
| Lowest rating shown | 3.95 | 4.05 |

Repetition in plans (12 people, ten different outings each): the same place came back in 29% of stops, now 13%; mean rating 4.54, now 4.49.

## What was weak, and what was changed

| Weakness found | Change |
|---|---|
| Discover's sections did not know what the others showed | The page is decided as one: a place appears once, with its reason |
| Nearest and most voted places won every day | Ratings are pulled to the average when votes are few, and more votes never add points; places turn day by day among equally good ones; what this device has just shown steps back |
| "What's open tonight" and "somewhere to discover" were mixed | Two sections: **Your next idea** and **Tonight** (published hours only; night places without hours are listed apart as "call first") |
| A night out was planned without night places; a romantic evening without dinner | Night and everyday outings have their own shape; dinner is part of an evening; a concert that evening is worth the evening, with dinner before it when there is time |
| Viewpoints after dark, gardens in the rain, plans needing a car | No unlit viewpoint after dark; new choices "On foot only" and "Stay indoors" |
| No reason given for a list | Eight top-pick lists, each place with the evidence for it; a list with fewer than three real candidates is not shown |
| The same places in every plan | The planner remembers, on the device only, what it proposed lately |
| A plan reopened from its link could differ slightly | The link now carries the length of each visit too |

Not kept or sent: the memory is place ids and days on the device, off when personalised suggestions are off.

## Evening places waiting for approval

36 places and 16 corrections, written by hand from the venues' own sites (hotel restaurants, bars and lounges in Algiers, Oran, Annaba, Constantine) and from OpenStreetMap (restaurants with recorded hours). Every hour and trait has its source. Nothing from Google. `tools/experience/evening-places.mjs` is the list; `evening-build.mjs` checks it and writes the publish and rollback files; `evening-rehearse.mjs` proved both on the local copy (identical fingerprint after rollback). None has a photo yet.

## Limits

- Tizi Ouzou, Sétif, Boumerdès, Tlemcen, Tipaza and Béjaïa remain thin: few places publish hours at all. The engine cannot fix that.
- After 21:00, outside Algiers and Oran, there is often nothing that can be confirmed.
- Most restaurants say nothing about their setting, so "romantic" rests on few places, and the plan says so.
- OpenStreetMap hours are what a volunteer recorded, some years ago. They are shown as such, not as confirmed.
- Ten places still make up about 46% of all stops in Algiers plans across the benchmark (45% before): there are few sights with good evidence. Memory spreads them for one person, not across everybody.
- Boumerdès scores slightly lower than before (19% to 16%).

## Purday beside ChatGPT, 31 December 2026

`node tools/experience/vs-chatgpt.mjs [--evening] [--old] [--show]`: the same 62 sentences, ChatGPT's stops against Purday's. ChatGPT was asked for kinds of place, not names, so this compares the **shape** of a day. It does not say whether ChatGPT's venues are better, and covering its steps is not the same as being right. Measured with the 36 evening places included. The changes below are on the preview only.

| | before | after |
|---|---|---|
| A plan instead of only a list | 32 of 62 | 48 of 62 |
| Stops in a day (ChatGPT: 3.3) | 1.2 | 2.1 |
| ChatGPT's kinds of stop that are in ours | 25% | 43% |
| Its main stop is in ours | 37% | 55% |

What the comparison changed: typed requests now reach the occasion engine (`lib/search/ask.js`); dinner is in the plan when it is asked for; no bar when somebody says no alcohol or women only; teenagers get something to do; a hike is in nature; something sweet can follow dinner, on foot.

Where ChatGPT still does better, and why: dessert after dinner (18 of 21 missing: only 4 of 123 dessert places have known hours), workshops (9 of 9 missing: no class is confirmed in the catalogue), live music (5 of 5: these requests get the events list, not a plan), weekends away with a night (no plan is made).

Open data tried on 31 December: WildChat-1M (Allen AI, ODC-BY), 8,900 conversations read, 219 matched and about 50 were real timed day plans, nearly all 2023 holiday trips abroad by older models. Too thin and too old to change anything here; not used (`tools/experience/wildchat.mjs`).

## Release, 31 December 2026

- **Website:** Cloudflare Pages deployment `3bbf7f5c`, commit `b22c3c7`, purday.app. Roll back to `49b5a099`.
- **Data:** `tools/experience/release/2026-12-31/evening-publish.sql`: 36 places added, 16 rows corrected. Undo with `evening-rollback.sql` in the same folder.
- **Before and after:** the other 4,061 places (`10c7e170...`), 17,287 source records (`3bc8a71e...`) and 95 events (`997c266e...`) are identical; profiles, saved places, outings and messages have the same counts. All 36 have a source; none has a price, a rating or a photo. No duplicates found.
- **Checked live:** home in English, French and Arabic, all eight top-pick lists, five plans (date, night out, birthday, Oran night, Algiers day), events, a new place's page. Places without known hours are listed apart ("Call before you go").
- **The wrongly placed Mostaganem port** is gone from lists and plans. Its own page still opens for someone who has the address.
- **First seconds after publishing:** three home pages opened at once stayed on "Loading Purday..." (one reported a broken script). Every later load worked (19 of 19 in the follow-up checks, and the later checks too). Cause not proven; the likely one is packed scripts being served before their "packed" header applies. To look at before the next release.
- **Time to a plan, first visit, live site:** 13.2 s unthrottled, 8.1 s at 9 Mb/s, 8.7 s at 1.6 Mb/s: one run each, and the spread is this computer and line, not the setting. About 1.2 MB is read, 409 KB of it places. Not solved.

## "Stuck on Loading": what was found and what was done

- **Seen once,** within seconds of publishing on 31 December: three home pages opened together stayed on "Loading Purday..."; one said "Invalid or unexpected token".
- **What a publish really does** (`propagation.mjs`, watching a preview deploy): for some seconds Cloudflare answers from the old and the new version in turn. A page of one version can ask for a script of the other and get a web page, or something broken. This alone was not the cause; see the next line.
- **Cause, proven on purday.app at the next publish (17:10):** three of 22 visits stuck with the same error. After a publish Cloudflare still hands out the old page for a while and still has its scripts, but the new release's rules name only its own files. So the old scripts arrived packed and without the label saying so (checked byte by byte: after the browser unpacks what it was told about, it holds the packed file). Opening the old page then stuck in 3 languages of 3. This came with the compression release of 31 December.
- **Fix:** each release now carries the scripts and rules of the one before (`pack-scripts.mjs`, `keep-release.mjs`; run the second after every production deploy). Afterwards the old page opens in all three languages, with its later screens, and 23 visits during the publish had none stuck.
- **Reproduced on purpose** (`scripts/web/loading-faults.mjs`): of seven kinds of bad delivery, the old page stayed stuck for good on five, among them "packed script without its label", which gives exactly the error seen. Browsers were told to keep such an answer for a year, so a reload did not help.
- **Now:** a script that fails is noticed at once, every stored copy is dropped, it is fetched again past all caches and the page reopened, up to five times with longer waits; then it says so, in three languages, with a "Try again" button. A slow line is told so and never interrupted. The offline store no longer keeps a script it cannot read. A later screen whose script is missing (a tab older than the site) reopens the page where it was instead of going blank.
- **Shown reliable:** all seven faults start by themselves (3 to 10 s; 32 s when a line stays silent for 30 s); 22 visits during a publish, none stuck.

| Preview, phone size | first visit | second visit |
|---|---|---|
| Normal line, EN / FR / AR | 4.3 / 3.0 / 3.1 s | 1.9 / 1.4 / 1.6 s |
| 400 kbit/s, EN / FR / AR | 16.6 / 17.0 / 20.4 s | 0.9 / 1.0 / 1.0 s |

One run each, on this computer; not a real phone.

## Release of typed requests, 31 December 2026, 17:17

- **Website:** Cloudflare Pages `5f3f3239`, commit `e602591`. Roll back to `3bbf7f5c`. (`af38dba0`, 17:10, had the same screens without the fix for old pages: do not roll back to it.) No data changed.
- **New:** a city named in a request is where the plan is (before, "date night in Oran" was planned in Algiers); two or three days, or a weekend with a night away, are planned day by day with no place twice; dessert is a cafe on foot, not a bar; live music and workshops also show dated events in that city; a reopened plan keeps its note about meals.
- **Tests:** unit 41 files; browser: search 19, home and plans 42, cities 21, journeys 31, accessibility 179 (before the last small edits), none failed at the end. Two checks failed once on the way: one was a real fault (the meal note, fixed), one asked for a certain garden where the app varies its choice (the check was corrected).
- **Still missing:** a class to book (none is confirmed), live music is confirmed for few places, and only a handful of dessert places have hours. Bejaia for three days gives lists, not a plan.
