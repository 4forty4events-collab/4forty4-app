# The question to paste into ChatGPT, by hand

Change the themes each time, save the answer as a file, then:
`node tools/scenarios/research/ingest.mjs <file> "<themes>" "<date and time>"`

> Act as a local experience planner for Algiers, Algeria. Invent 16 varied, realistic requests people there would type when looking for an outing. Themes for this batch: … Mix English, French, Arabic script and Algerian Darja in Latin letters. Answer only with a JSON array in a code block, one compact object per line, with keys: text, lang, area, budget_per_person, people, company, when, mood (array), steps (array of the kinds of place in the best order), why (max 20 words), avoid (what should not be combined), unsure (what a planner cannot know without checking). Use null when the request does not say. Do not name specific venues.

Themes not covered yet: very short searches of 2 to 5 words; vague moods; between two times; requests that exclude things; Bab El Oued, Belouizdad, Hussein Dey, El Harrach, Birkhadem, Cheraga, Ain Benian, Bordj El Kiffan; driving out of town; New Year's Eve.
