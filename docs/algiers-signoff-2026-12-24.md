# Algiers discovery — sign-off (2026-12-24)

The Algiers destination workstream is closed against the standard below. Reopen it only for a
genuinely new defect. Tipaza, Blida and other wilayas need an explicit go.

## Verification levels (publication policy)

| Level | Meaning | Published? |
|---|---|---|
| A | Independently corroborated: an Overture or OpenStreetMap record agrees on name, kind and position | yes |
| B | First-party: the business's own website, an official branch directory or an official complex directory establishes the establishment **and** a branch-specific location (coordinates it publishes; its printed address geocoding within 250 m; its address sharing the listing's street and commune; or a single-location business whose own site carries the listing's name, phone and commune) | yes, after a person's review (`data/firstparty/review.json`) |
| C | Identity confirmed by the business, location not established | no — review queue |
| D | Unverified lead (Google Maps or another discovery source only) | no — documented reason |

A chain's general website never proves a branch. Google Maps is a position lead only; it never
establishes identity. Code: `tools/discovery/lib/firstparty.mjs` (`node run.mjs first-party`, then
`publish --tier firstparty`).

## The named cases

| Case | Where it was lost | Now |
|---|---|---|
| KFC, Ben Aknoun | Published, but as "Benaknoun Shopping Center": the linker matched the KFC listing to the **mall's** Overture record and took the mall's name | Live as **KFC** (position from OSM node 13378367324; KFC's official store list names a Ben Aknoun branch). The mall is its own record |
| KFC, Garden City | Live all along, as "KFC" with the address "Dély Brahim" — nothing tied it to the mall | Address "Garden City, Dély Brahim"; place page says *Located inside Garden City* |
| KFC, City Center (the Carrefour mall, Mohammadia / Bab Ezzouar) | Captured; held because no open-data record existed (Google + generic KFC website only) | Live (level B): KFC's official store list gives its City Center address and coordinates, 103 m from the listing. Those coordinates fall just inside Mohammadia; the mall straddles the boundary |
| KFC, Dely Ibrahim (Bois des Cars 02) | Captured with an unreliable pin; held | Live (level B): official store "KFC OCEANO", Cité Bois des Cars 02, 1 m from the listing |
| KFC, Hydra (Chemin Sidi Yahia) | Captured; held | **Level C, still held.** KFC's official list has a store named "SIDI YAHIA", but that entry's address and coordinates are City Center's; the only other unmatched entry sits 1.9 km away with a placeholder address. Identity is confirmed, location is not |
| Asian Avenue (Bois des Cars 02, Dély Brahim — not Chéraga) | Captured; held | **Level D, still held.** Google listing only: no website, no social link, absent from OSM/Overture and from the web. It is in the same building as KFC Oceano, but that does not establish Asian Avenue itself |

## Structural defects found and fixed

1. **Tenant collapsed into its parent.** `kindsAgree` let a restaurant borrow a mall's or hotel's open-data identity. Now a business never links to a parent-complex record of another kind (unit-tested).
2. **Tenant suppressed by its parent at publish time.** The 80 m duplicate check compared names only; a tenant named after its mall ("<brand> <mall>") was a "duplicate" of the mall. Now a near-duplicate must share the category, unless the names are ≥ 0.8 similar.
3. **Generic trade words made different places duplicates.** "Restaurant X" vs "Restaurant Y" scored 0.46 on the shared word. Similarity now ignores trade and article words.
4. **First-party evidence was almost unusable.** The website tier needed a Nominatim street-address geocode, which rarely resolves in Algiers (5 places ever passed). Replaced by the A–D levels above.
5. **Parent malls missing.** Garden City and Ben Aknoun Shopping Center were absent though their tenants were live. Both published from open data.
6. **Mall names appended to tenant names.** The " – Garden City" suffix is gone; the parent goes in the address and a `parent` provenance row, and the place page shows *Located inside …*.
7. **Category + commune search failed.** "restaurants in Chéraga" required the plural "restaurants" and the word "in" to appear in a record. `lib/discovery/searchIntent.js` turns a category word plus a place into a category filter (FR/EN/AR).

## Numbers

- Held destination candidates reviewed: **19,642** (every captured, in-Algiers destination not already live).
- Level B: 88 → after review 74 approved, 13 rejected (aggregator sites, non-destinations, online-only), 1 held. Published 73; 1 skipped as a duplicate. Afterwards I hid one of the 73 myself, a rebranded hotel already listed: **72 live**.
- Level A recovered: 3 restaurants wrongly suppressed by the trade-word duplicate rule; 2 parent malls.
- Official complex directories: City Center — 11 tenants published (3 matched existing records).
- Level C (review queue): 263. Level D: 19,291 (18,154 Google-only; 772 social-link only; 365 unusable/contradicting sites).
- Corrections: KFC Ben Aknoun restored; 29 Garden City tenant names de-suffixed; 53 parent relationships recorded (47 on visible venues); 2 mismatched non-destinations hidden (not deleted); 11 commune fixes.
- Live: **3,881 browsable venues** (3,794 before this mission).

## Completion checklist

- [x] Mandatory examples traced to the exact point of loss; 4 of 6 now live, 2 held with stated evidence gaps
- [x] Tenants discoverable without their parent (by own name, by mall name, and nearby)
- [x] Branches never merged: 4 KFC records with separate coordinates and addresses
- [x] Exact names, and category + commune, return the right places (`scripts/discover-live.mjs`, 33 checks)
- [x] Published venues reachable through search, nearby, categories and full paging (3,881 seen once each)
- [x] Duplicate handling no longer suppresses tenants or same-trade neighbours (unit-tested)
- [x] No unexplained database/live discrepancies: hidden rows carry a `record_review` reason
- [x] Every unpublished candidate has a level and a recorded reason (`data/exports/firstparty_state.jsonl`)

## Known limitations (documented, not hidden)

- 18,154 captured places have only a Google listing. They stay leads until the business, a directory or open data confirms them.
- 772 places link only to Instagram/Facebook/TikTok, which can't be read without logging in. The logged-in browser session was unreachable: the Chrome extension was not connected.
- 263 level-C places need a person to confirm a location (queue: `data/review/level-C-queue.csv`).
- Single-word searches match names only (the RPC searches addresses only for multi-word text). The app works around it; the proper fix is a `discover()` change, which is a migration awaiting approval.
- Bab Ezzouar mall, Ardis and Ben Aknoun Shopping Center have no reachable official tenant directory.
