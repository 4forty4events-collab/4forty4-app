# Organisers, and finding their events

**Organisers are not venues.** `organiser_directory` holds who puts things on: agencies, ticket sellers, cultural bodies, race calendars. One row per organiser, merged by website, Instagram handle, or name and town. Visitors see `listed` rows at `/organisers`; `unverified` rows (known only from a map lead) wait for an admin.

Seed (`tools/discovery/release/organisers.sql`, local file, not in git): 899 organisers, 593 listed, 306 unverified, 502 with a website, 64 with Instagram. 160 repeated entries were merged. 18 were found outside the catalogue (`tools/discovery/config/organisers.json`, each with its source).

## The workflow (Admin > Find events, `/admin/find-events`)
1. **Scan**: pick organisers. `harvest-events` reads their public pages: schema.org data first, then dated lists, then each item's own page.
2. **Review**: Ready, Needs a look, Changed, Duplicates, Rejected, Published. Every item shows its source, how the date was confirmed and any contradiction. Items can be edited.
3. **Publish**: only what is ticked, after a confirmation. `publish_finds()` checks again and refuses finished or cancelled items; the same page and date can never make two events.
4. **Recheck published events**: re-reads their pages. A cancellation comes back as a change to approve; a page that no longer shows the date is reported, not acted on.

## Limits, on purpose
- Admins only; it publishes nothing by itself.
- Obeys robots.txt, waits 0.7 s between requests to a site, at most 4 list pages and 12 item pages per organiser.
- Refuses private addresses, odd ports, and redirects to them.
- No Instagram or Facebook scraping. Paste the post in *Add listing*. Reading Instagram automatically needs the owner's Meta app (Graph API).
- Images are never copied.
- A date without a year is not a date. A missing time stays missing.

## What real pages gave (25 Dec 2026, into the local database only)
18 organisers scanned; 9 had dated items: 67 finds, one of them a duplicate. SAFEX 12, ONCI 22 (mostly film runs, flagged), HayyaDZ 16 trips from about 10 agencies, Running Lover 9 races, Safari Voyages 3, FENIN 2, Eventzone 2, Vinyculture 1.
Nothing dated could be read from Opéra d'Alger, TNA, AARC, Artissimo, DZ Event, Kharja, ONAT, Village des Voyages or Votre Voyage (dates in images, drawn by script, or without a year). Algeria Virtual Travel's robots.txt refuses scanning, so it isn't scanned. The Institut français site refused the request.

## Going live
1. Migrations `20261226100000`, then `20261226130000` (SQL editor), then `organisers.sql`.
2. `supabase functions deploy harvest-events` (no new secrets).
Undo: `organisers.rollback.sql`, then `20261226130000…rollback.sql`.

Tests: `scripts/{listing,harvest}.test.mjs`, and `tools/local-supabase/e2e/harvest.mjs` (35 checks). If `lib/events/{jsonld,listing,harvest}.js` changes, run `node scripts/sync-harvest.mjs`; the unit suite fails otherwise.
