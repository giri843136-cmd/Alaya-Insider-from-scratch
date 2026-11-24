# Product research — verified batches for import

This folder holds real, checked product data for `Admin → Products → Import`. It
exists because the storefront is empty and the honest way to fill it is from
listings someone actually opened, not from memory.

## The rule this folder runs on

**One row = one listing I opened on Amazon and read.** ASIN, title, price, rating,
review count and image come from Amazon's page. If a field was not on the page, it
is blank — never guessed. A blank `us_asin` means *I did not verify a .com
listing*, not *it does not exist*.

Every row also meets the owner's filter:

- **4.0★ or better**
- **more than 1,000 reviews**

Both are checked per row; the CSV carries the rating so the rule is auditable, and
the review counts are in the `.md` companion file.

## What is in here

| File | What it is |
|---|---|
| `electronics-batch-01.csv` | 32 rows, importer schema, validated by the site's own `parseImportCsv` — 0 errors |
| `electronics-batch-01.md` | The same batch as a readable table with clickable amazon.in links |

```bash
# re-run the validation any time
npx jest src/lib/__tests__/unit-product-import*.test.ts
```

The batch splits as: Audio & Listening 10, Personal Tech & Mobile 10,
Computers & Work 9, Home Tech & Entertainment 3.

## Columns

```
name, category, brand, india_asin, us_asin, current_price, currency, rating,
short_description, why_we_recommend, primary_image, seo_title, seo_description, status
```

- `category` must name an **existing** taxonomy node — unknown categories are
  refused at import (never auto-created). Batch 01 uses four second-tier nodes
  under Electronics & Computing.
- `india_asin` / `us_asin` are 10-character ASINs. The importer builds the
  affiliate links from them; never paste a rendered URL.
- `status` is `draft` for every row, deliberately: publish after the category page
  has its own copy.
- `why_we_recommend` is original editorial copy. It states a fact from the listing
  and one honest caveat; it does not invent test results, awards or comparisons.

## The .com question, measured

ASINs are sometimes shared between marketplaces and sometimes not. Tested:

| Product | amazon.in | amazon.com/dp/B005FYNT3G |
|---|---|---|
| SanDisk Cruzer Blade 32GB | resolves, `B005FYNT3G` | **resolves to the same drive** (`SDCZ50-032G-B35`) |

So parity is real for global SKUs — but it has to be checked per ASIN. One row in
batch 01 carries a verified `us_asin`; the rest are blank on purpose. Budget one
fetch per row to fill them.

## Throughput, honestly

Collecting this batch — four bestseller pages plus filter, copy and validation —
cost one working session for **32 rows in 1 department**. The taxonomy has **15
departments**, so 30–50 rows each is roughly **450 rows, i.e. 14 more batches** at
this rate.

Two faster paths exist, and both need the owner:

1. **Amazon Creators API** — the site already has the integration
   (`/admin/amazon`). With real keys, prices and availability come from Amazon and
   the ASIN collection stops being manual.
2. **A decided product list** — if the owner names the 30 models per department,
   verification is one fetch per model instead of exploratory browsing.

## What this folder does not do

- It does not publish anything. Rows are drafts and importing is a manual step.
- It does not claim these are the "best" products — they are the best-selling
  listings that clear the rating floor.
- It does not carry affiliate tags; the site adds them at render time.
