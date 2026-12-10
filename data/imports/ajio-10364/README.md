# Ajio / vCommission campaign 10364 — ready to publish

89 products, converted from Ajio's own product feed, placed on real taxonomy
nodes, carrying permissioned images, and finished so each one passes the same
publish gate the admin's Publish button runs.

## Upload this file

`READY-TO-PUBLISH.csv` — 89 rows, `status=published`.

Leave **image fetching ON** when you upload it. Each row carries its Ajio photo
as a SOURCE plus `image_source=supplier-permissioned`; the importer downloads
each one once, checks it is a real image, stores it in the media library and
rewrites the cell to `/api/uploads/…`. Nothing is hot-linked.

| File | What it is |
| --- | --- |
| `READY-TO-PUBLISH.csv` | **Upload this.** 89 rows, finished copy, `status=published` |
| `alaya-import-89-with-images.csv` | The same rows before the editorial pass (drafts) |
| `alaya-import-89.csv` | The same rows with no image cells |
| `source-feed-ajio.csv` | The supplier's feed, unmodified (92 rows) |
| `images-to-review.csv` | The 89 supplier image URLs, for the record |

## Regenerate

```bash
# 1. Convert: place every row, keep the paying link, carry the image source.
npm run import:admitad -- data/imports/ajio-10364/source-feed-ajio.csv \
  --map scripts/vcommission-maps/ajio-10364.json \
  --network vCommission --store-label Ajio --cta-label "Shop on Ajio" \
  --tracking-id 134252 --supplier-images \
  --out /tmp/base.csv --images data/imports/ajio-10364/images-to-review.csv

# 2. Finish the copy: descriptions, Why We Recommend, benefits, specs, SEO.
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/enrich-product-copy.mjs \
  --in /tmp/base.csv \
  --out data/imports/ajio-10364/READY-TO-PUBLISH.csv \
  --status published
```

`ajio-publish-ready.guard.test.ts` runs the committed file through the whole
pipeline with the network stubbed — image intake, parse, then `applyRowLoop` at
`status=published`, which runs `validateProductPublish` on every row — and fails
if a single one is refused. Current result: **89 images stored, 0 parse errors,
0 refusals, 89 published.**

## What was actually wrong, and what fixed it

The feed gave each product one sentence and a pile of columns:

```
Yellow, Women Floral Print Straight Kurta & Palazzos Set Kurta Suit Sets
perfect for Occasion occasion.  Suggested care is to Machine wash.
```

Converted as-is it produced publishable-looking rows that the gate refused or
that read like a spreadsheet. Four separate defects:

| Defect | Fix |
| --- | --- |
| Colour and size were in the feed's own columns and never read — so specs, buying advice and meta descriptions lost them | The converter reads `color`/`size` and folds them into the specification cell |
| `perfect for Casual occasion.` and `Suggested care is to …` are the supplier's template, printed verbatim on the page | Stripped; the care fact is kept as `Care: Machine wash.` |
| The supplier's category is typed again at the end of its own description | Removed — segment by segment, from the end only, so a label that is also part of the name is never mangled |
| With all that gone, the description was the product's title again — a thin page | A description is composed from the row's stated facts (colour, sizes, audience, care, usage). Nothing is described that the row does not state |

Also: "Profusion … Palette **Ultimate Collection**" could not publish, because the
bare word "ultimate" was read as a superlative and the remedy on offer was a
comparative test_method nobody can produce for a supplier's product name. The
gate now treats "Ultimate Collection/Edition/Pack" as a bin label and still
refuses "the ultimate palette" — the same distinction "top" already taught it.

## The honest limit

Every word on these pages comes from the row: the supplier's name, colour,
sizes, audience, care, and its own usage instruction where it wrote one. There
is **no hands-on verdict, no pros and cons, and no "we tested"** — nobody has
held these products. The copy says what the product is, not what we thought of
it, and the claim gate would refuse the difference.

If you want the pages to carry a verdict, that needs a person and the five
review-basis fields (`test_period`, `test_method`, `reviewer_name`,
`reviewer_date`, `verdict`). The importer accepts them in the file today.

## Categories — two judgement calls to confirm

The map refuses to invent a category, so two placements use the nearest real
node:

- **Kurta suit sets → Co-ords & Matching Sets** (a matched two-piece; a kurta on
  its own would be Tops, Shirts & Blouses)
- **Women's jumpsuit → Dresses & One-Pieces** (there is no jumpsuit node)

If either deserves its own branch, add it to `seeds/alaya-taxonomy-v1.csv`
first — an importer never creates a category.

## Kept up to date automatically (2026-12-10)

Importing a file once leaves the site frozen on import day. So every row in
`READY-TO-PUBLISH.csv` now carries two more columns:

| column | value | why |
|---|---|---|
| `sku` | the campaign's `product_id` (e.g. `466776843_blue`) | the key the hourly sync matches on |
| `sync_source` | `ajio` | which marketplace's feed may update this row |

All 89 rows are tracked, each with a distinct id. They were attached by
`scripts/attach-sync-ids.mjs`, which matches the store page inside each row's
tracking link against the feed's own `url` column — the supplier's identity, not
a title guess (89/89 matched that way; titles were only a fallback). A row that
cannot be matched, or whose title and link disagree, is left **untracked** and
printed rather than guessed.

From then on, hourly:

- a price change updates the row, and a **drop** records the old price as
  `previous_price` so the page can say "reduced" without printing a number;
- a sold-out product shows **"Out of stock at the retailer"** on its page and a
  **"Sold out"** badge on its card — it is never unpublished, because the review
  is ours and the shelf is theirs;
- a product that disappears from the feed is **left exactly as it was** (a
  missing row is not a price of zero).

Nothing here is ever approved, published or rewritten by the sync. See
`docs/MARKETPLACE-SYNC-2026-12-10.md` for the full design, what it refuses to do,
and the Environment secrets it needs (`VCOMMISSION_FEED_URL`, `CRON_SECRET`).

**Operator check:** Admin → Marketplace Sync → *Preview only* runs a real diff and
writes nothing. If the numbers look right, *Run now*.
