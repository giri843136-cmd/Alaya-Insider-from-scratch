# `import/` — single listings, ready for the admin importer

Files here use the **exact column contract of the importer** (`IMPORT_COLUMNS` in
`src/lib/product-import.ts`), so one file = one paste into
**Admin → Products → Import**, or the same CSV through `/api/products/import`.

They are not the same thing as `publish/`:

| Folder | Shape | Who reads it |
|---|---|---|
| `publish/` | the 13-column research shape, amazon.in rows only | the owner, by hand |
| `import/` | the 26-column importer contract | the app |
| `internal/` | prices, ratings, review counts, CDN images | nobody — evidence only |

## Files

| File | Product | Notes |
|---|---|---|
| `kenhao-67w-3-port-car-charger.csv` | KENHAO 67W 3-Port Car Charger, ASIN `B0CRY1MG68` (amazon.com) | US listing only; brand must be created first; no price/rating by Amazon policy |

## What is deliberately blank, and why

* **`rating`, `review_count`, `current_price`, `currency`** — Amazon-owned data.
  It is displayed from the API and must not be stored in the catalogue
  (`amazon-compliance.guard.test.ts`). The numbers captured while reading the
  listing live in `internal/verification-us.csv`, marked not for publication.
* **`brand`** — P4: unknown brands are refused, never auto-created. `KENHAO` is
  listed in `alaya-brands-to-create.csv`; create it in Admin → Brands, then put
  `KENHAO` in the cell and re-import (the same ASIN updates the row in place).
* **`primary_image` / `image_source`** — no owner photograph exists, so the card
  shows the site's own generated artwork. An Amazon CDN URL is never uploaded.
* **`india_asin`** — no amazon.in listing for this ASIN was seen, so the .com link
  is the only destination. The site builds both links from the ASIN
  (`https://www.amazon.com/dp/B0CRY1MG68?tag=alayainsider-20`); expecting a
  hand-pasted short link to survive is not how the link is produced.

## Verified

The row was dry-run through the real importer (`parseImportCsv` + `insertProduct`)
against a **copy** of `data/alaya.db`: 0 unknown columns, 0 row errors, 0 warnings,
category resolved, draft status, `?tag=alayainsider-20` on the outbound link.
