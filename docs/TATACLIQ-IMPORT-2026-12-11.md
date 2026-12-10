# Tata CLiQ import batch — 2026-12-11

The second vCommission campaign (`tatacliq`), 83 products. This note records what
the conversion changed and why, so the next campaign does not rediscover it.

## What was delivered

| | |
|---|---|
| Source | `alaya-tatacliq-final-draft-import-WITH-IMAGES-2026-12-08.csv` (owner's Drive, 83 rows) |
| Deliverable | `data/imports/tatacliq-83/READY-TO-PUBLISH.csv` |
| Report | `data/imports/tatacliq-83/conversion-report.json` |
| Converter | `scripts/tatacliq-draft-to-import.mjs` |
| Rows kept / dropped | 83 / 0 |

## What the source file got wrong

None of this is the owner's copy — the words, prices, categories and images are
untouched. Five mechanical facts were wrong, and each one blocks the import on
its own:

1. **`india_active=no` on all 83 rows, `global_active` also `no`.** The publish
   gate needs at least one *active* destination, so every row was refused at
   draft and at publish. The deeplink was present and valid the whole time.

2. **The destination lived in the wrong slot.** The owner's Admitad-family
   deeplink (`linksredirect.com`, same vCommission account as the Ajio
   campaign) was only in `india_*`, which renders a region and a flag. It now
   sits in the **global** slot — the same slot Ajio's "Shop on Ajio" uses — so
   the panel names one shop, "Tata CLiQ", with no invented region.

3. **`sku` was empty on all 83.** Sync matches a product by
   `(sync_source, sku)`; without one, no price or stock update can ever be
   traced back to a row. The Tata CLiQ catalogue id is recoverable from each
   row's own image filename (`MP000000004163256_…jpeg`) — 83/83 unique.

4. **`image_source` held a sentence, not a provenance token.** The column is a
   vocabulary (`owner-photographed` / `owner-generated` /
   `supplier-permissioned`); a descriptive sentence normalises to blank, which
   reads as "no provenance recorded". Now `supplier-permissioned`; the sentence
   is kept in the report (`notesPreserved`).

5. **Six rows linked to a different variant than the photo shown.** The
   photograph is proof of which product the row is about, so the deeplink was
   corrected from the image id — in every column that carried it, so no cell is
   left pointing at the neighbour. All six are listed in the report under
   `linkCorrected`.

## Image permission

`img.tatacliq.com` was added to `SUPPLIER_PERMISSIONS` (owner, 2026-12-11, same
vCommission publisher account). Only the listing CDN is granted:
`www.tatacliq.com` is a page host, not an image host, and the guard suite
refuses it. `src/lib/__tests__/tatacliq-images.guard.test.ts` pins the grant,
the lookalike refusal, and that adding it did not widen Ajio's.

## The image budget, and why it needs two runs

83 rows × 5 images = **408 distinct images**, against a 400-downloads-per-run
ceiling (`DEFAULT_MAX_DOWNLOADS`) and a 120 s time budget. That ceiling is
deliberate — one run must not burn unbounded bandwidth — and a second run
reuses everything already on disk and finishes the remainder. The guard test
runs both passes and asserts the settled file imports with **zero row errors**.
Practical consequence: import once, and if a handful of rows come back with an
image still named, import the same file again.

## Not done here

- **Multi-source sync is still not built.** The hourly pass fetches only the
  Ajio feed. These 83 products get `sync_source=tatacliq` and are tracked, but
  they will not auto-update until the tick is extended per source.
- **The 300 MB full Tata CLiQ feed was not used.** It is far more inventory than
  a first batch should carry, and it is over every download limit this
  environment has. This 83-row batch is the first import.
