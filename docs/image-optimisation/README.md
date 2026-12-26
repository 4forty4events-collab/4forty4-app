# Image optimisation (R2)

**Superseded (2026-12-26).** Pre-made derivatives are no longer needed. The app asks Cloudflare for
each photo at the size it is shown (`lib/images/variants.js`): 400/600/800 px on cards, 800 px on a
page, 1600 px full screen, in AVIF or WebP, with the untouched original as the fallback. Measured on
24 live covers (`scripts/images/check-live.py`): originals 1,710 KB at the median, cards 16 KB, page
photos 45 KB, 24 of 24 delivered. The list of derivatives the app used to read is removed. What
follows is the record of the December sample.

**Status (2026-12-15): deferred to the data-population phase.** Only a sample has derivatives
(148 originals: the 117-photo development sample plus 31 earlier; see `REPORT.md`); the full-library run was stopped on purpose. Database URLs were
NOT changed. The app prefers a derivative where one exists (`lib/images/variants.js`) and
otherwise serves the original. The development sample is listed in `dev-sample.md`.

The temporary `image-derivatives` edge function and its `IMAGE_DERIVATIVES_TOKEN` secret were
removed from the project after the sample run (redeployed once more on 2026-12-15 with a fresh
token for the 117-photo sample, then removed again; removal verified: not in the function list,
not in secrets, endpoint 404). Its source stays in
`supabase/functions/image-derivatives/` (not deployed) for the population phase; redeploying it
needs a new random token set with `supabase secrets set`.

Everything here was produced by `scripts/images/imgopt.py` and `scripts/images/apply_db.py`.
The report (`REPORT.md`) can be regenerated from the committed data.

| File | What it is |
|---|---|
| `REPORT.md` | The measured results: counts, sizes, savings, per-category breakdowns, failures, non-worthwhile cases |
| `manifest.csv` | One row per derivative: source key, category, original format/size/dimensions, derivative key/size/dimensions, SHA-256, verification result |
| `bucket-inventory.csv` | Every object in the bucket before optimisation (key, bytes, last modified, referenced by the database or not) |
| `bucket-inventory-summary.json` | Totals of the inventory by prefix, format and referenced/orphan |
| `dev-sample.md`, `dev-sample.json` | The development sample: 50 venues / 117 photos chosen for coverage of sizes, shapes, categories and Radar distance |
| `db-references.json` | Every distinct R2 URL the database referenced, with the columns referencing it |

Kept **local only** (git-ignored, because they contain row and user IDs and the repo is public):
`db-backup-before.json` (exact previous values), `apply.sql`, `rollback.sql`.

## Layout in R2

```
listings/<uuid>.jpg|png                 original, never modified
derivatives/w800/listings/<uuid>.webp   ~800 px wide: cards, covers, avatars
derivatives/w1600/listings/<uuid>.webp  ~1600 px wide: detail galleries, flyers, feed photos
```

Derivatives were written only through the `image-derivatives` edge function (now removed). It signs
uploads under `derivatives/` and nothing else, plus read-only bucket listings, and
requires the `IMAGE_DERIVATIVES_TOKEN` secret.

## Verifying independently

- Any derivative: take a `deriv_key` from `manifest.csv`, fetch it from the public R2 base
  URL, and compare its SHA-256 with `deriv_sha256`.
- Any original: the `source_key` under the same base URL is still served unchanged.
- Re-run the report: `python scripts/images/imgopt.py report docs/image-optimisation/db-references.json docs/image-optimisation`

## Rolling back the database switch

```
npx supabase db query --linked -f docs/image-optimisation/rollback.sql
```

It restores each value only where the row still holds the URL this task wrote.
Originals were never moved, so a rollback is instant and loses nothing.

## Database switch: prepared, not applied

`scripts/images/apply_db.py` builds the backup, a guarded apply transaction and a rollback from
`manifest.csv` and a fresh read-only snapshot. Dry run on 2026-12-15 against production, for the
first 10 derivatives (events, post, avatar, merch): the transaction updated the expected 9 row-columns
(one event was correctly left on its original because its derivative was not a worthwhile saving), its
count assertion passed, it ended in ROLLBACK, and a follow-up query confirmed zero rows changed.
Apply it only in the data-population phase.
