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
| `kenhao-67w-3-port-car-charger.csv` | KENHAO 67W 3-Port Car Charger, ASIN `B0CRY1MG68` (amazon.com) | **imported 2026-11-26** — published, in `data/seed/catalogue.json`, no price/rating by Amazon policy |

## What is deliberately blank, and why

* **`rating`, `review_count`, `current_price`, `currency`** — Amazon-owned data.
  It is displayed from the API and must not be stored in the catalogue
  (`amazon-compliance.guard.test.ts`). The numbers captured while reading the
  listing live in `internal/verification-us.csv`, marked not for publication.
* ~~`brand`~~ — done: `KENHAO` was created (2026-11-26) and the cell now carries
  it. P4 still applies to the next brand: unknown names are refused, never
  auto-created.
* **`primary_image` / `image_source`** — no owner photograph exists, so the card
  shows the site's own generated artwork. An Amazon CDN URL is never uploaded.
* **`india_asin`** — no amazon.in listing for this ASIN was seen, so the .com link
  is the only destination. The site builds both links from the ASIN
  (`https://www.amazon.com/dp/B0CRY1MG68?tag=alayainsider-20`); expecting a
  hand-pasted short link to survive is not how the link is produced.

## Verified

1. Dry-run through the real importer (`parseImportCsv` + `insertProduct`) against a
   **copy** of `data/alaya.db`: 0 unknown columns, 0 row errors, 0 warnings.
2. Then imported for real: the row was built in a scratch copy and the single
   product row was copied into `data/alaya.db` — no throwaway admin account was
   ever written to the catalogue database. Result: 21 products, 6 brands,
   `status = published`, `current_price`/`rating`/`review_count` NULL,
   `https://www.amazon.com/dp/B0CRY1MG68?tag=alayainsider-20`.
3. Rendered: `/product/kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a` → 200,
   correct `<h1>`, the tagged .com link, the Associates disclosure, generated
   artwork in place of a missing photograph, and **no price in the JSON-LD**.
   It also appears on `/products`, on
   `/category/automotive-mobility/in-car-tech-navigation/gps-roadside-electronics`,
   on `/brand/kenhao`, and in `/api/search/suggest?q=kenhao`.
4. Shipped: the row and the brand are in `data/seed/catalogue.json` (the snapshot a
   fresh host loads), and `shipped-catalogue.guard.test.ts` now pins 21 products /
   6 brands — re-measured, not loosened.

## If the admin import refuses the file

Both refusals below were reproduced by driving the real route
(`POST /api/admin/products/import`) with this exact file. Neither is a bug in
the CSV — the importer is refusing on purpose, and each refusal says why.

| What the panel says | What it means | Fix |
|---|---|---|
| `Import refused: the host memory limit is unknown — IMPORT_MEM_BUDGET_MIB is not set` (HTTP 413, Preview blocked, Apply disabled) | The importer will not write into a database whose memory ceiling nobody measured. It is an **hPanel environment variable**, not a file. | hPanel → Advanced → Environment Variables → add `IMPORT_MEM_BUDGET_MIB` (MiB of total process RSS, **below** the host's real limit, e.g. `512`), then restart the app. This is a one-time host setting; every import needs it. |
| `Unknown brand "KENHAO" — create it in the admin first (importers never auto-create brands)` (1 row, `unknown-brand`) | P4 owner ruling: a brand page anchored on a name nobody chose is a thin page, so unknown brands are refused. Your host's catalogue came from the seed snapshot and never had KENHAO created. | Either **Admin → Brands → add `KENHAO`** (slug `kenhao`), then re-import the original file; **or** import `kenhao-67w-3-port-car-charger-no-brand.csv`, which leaves `brand` empty and imports cleanly anywhere. Create the brand afterwards and re-import the original — the ASIN match attaches it without a duplicate. |

Verified on a fresh catalogue with zero brands: the no-brand file returns
`imported=1, failed=0`, stores the product as `published` with
`current_price`/`rating` NULL and `?tag=alayainsider-20`, and a second run
reports `updated in place, no new row created`.
