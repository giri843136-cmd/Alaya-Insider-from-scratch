# Product research — verified batches for import

**Compliance first: read `AMAZON-COMPLIANCE.md` before importing anything.**

This folder is split in two, and the split is enforced by a test:

| Folder | What it holds | May it be imported? |
|---|---|---|
| `publish/` | ASIN, category, brand, our own copy | **Yes** |
| `internal/` | verification evidence — price and rating captured while checking, CDN image links | **No** — marked `not_for_publication` |

Amazon's terms do not allow us to store prices, star ratings, review counts or
images in our catalogue. Those come from the API at render time. What we may keep
is the ASIN and what we write ourselves.

## Affiliate links — in the CSV and on the site

Every publish row carries `affiliate_url_in` and `affiliate_url_com`, built with the
owner's tags (`alayainsider-21` / `alayainsider-20`). `com_link_type` says whether
the .com link is a **direct** product page (ASIN verified) or a tagged **search**
for that exact model (no .com listing confirmed) — both carry the tag, so both earn.

`AFFILIATE-LINKS.md` is the same data as clickable links.

The site does not read these columns — it builds the identical link from the ASIN at
render time (`amazonUrl()` / `inUrl()` / `usUrl()`), which is what earns commission
for a visitor who never sees this folder. `unit-amazon-affiliate-links.test.ts` pins
both halves: the tags, and the presence of a tagged link in every publish row.

## The rule this folder runs on

**One row = one listing opened on Amazon and read.** The ASIN and the specs came from the page; the price, rating and review count were captured as *evidence* and filed under `internal/`. A field that was not on the page is
blank, never guessed. A blank `us_asin` means *no .com listing was verified*, not
*it does not exist*.

Every row meets the owner's filter — `rating` ≥ **4.0** and `review_count` >
**1,000** — and the evidence for that is in `internal/verification.csv`, because
those numbers may not travel into the catalogue.

## Coverage — read this first

| Department | Rows |
|---|---|
| Electronics & Computing | 32 |
| Home, Furniture & Kitchen | 10 |
| Fashion & Apparel | 9 |
| Automotive & Mobility | 8 |
| Luggage & Travel | 7 |
| Beauty & Personal Care | 5 |
| Garden, Patio & Outdoor Living | 4 |
| Toys & Games | 3 |
| Appliances & Climate | 2 |
| Health & Wellness | 2 |
| Tools, Home Improvement & Industrial | 2 |
| Sports & Outdoors | 1 |
| Arts, Crafts & Sewing | 1 |

| Collectibles, Art & Handmade | 0 |
| Party, Seasonal & Gifts | 0 |

**86 rows, 13 of 15 departments.** The importable deliverable is
`alaya-products-final.csv` (see `FINAL-IMPORT.md`); the batch files below are its
sources. Everything below is
about why, and what changes it.

## Files

| File | What it is |
|---|---|
| `publish/electronics-batch-01.csv` | 32 rows — importer schema, parses with **0 row errors** |
| `publish/beauty-home-batch-02.csv` | 8 rows — parses with **0 row errors** |
| `publish/fashion-toys-batch-03.csv` | 8 rows — parses with **0 row errors** |
| `publish/mixed-batch-04.csv` | 9 rows — parses with **0 row errors** |
| `publish/tools-auto-batch-05.csv` | 13 rows — parses with **0 row errors** |
| `publish/depth-batch-06.csv` | 7 rows — parses with **0 row errors** |
| `*-batch-*.md` | The same data as readable tables with clickable amazon.in links |
| `internal/verification.csv` | ASIN → rating, review count, price, capture date. Evidence for the filter, never imported |
| `internal/image-sources.csv` | CDN links for a human to look at. Not an upload list |

## Two corrections this folder has already absorbed

**1. My first validation was wrong.** I checked a non-existent `errors` key on the
parser result and reported "0 errors". The real per-row errors live on
`row.errors`, and when I finally read them **all 40 rows were failing**. Fixed, but
worth recording: a green check that was never looking at the right field is worse
than no check.

**2. The importer refuses off-site images — correctly.** `primary_image:
https://m.media-amazon.com/...` is rejected ("refused; upload the image or use a
site-local path"). So `primary_image` is blank in both files, and the CDN URLs live
in `image-sources.csv` instead. Blank means the storefront draws its branded
placeholder plate, not a broken image. To finish a row: download the image, upload
it, then set `primary_image` to the local path.

**3. Chasing the name.** The two kettles moved from *The Kitchen Table* to *Kitchen Appliances*: they are appliances, and a kettle filed under tableware would have been the wrong shelf for a customer browsing.

**4. One ASIN cannot fill both columns.** The SanDisk Cruzer Blade exists at
`amazon.com/dp/B005FYNT3G` (verified — same drive, `SDCZ50-032G-B35`), but the
importer refuses one ASIN claimed twice in a file. So `us_asin` is blank there and
the verified .com URL is recorded below instead.

## Verified .com links

| Product | amazon.in | amazon.com |
|---|---|---|
| SanDisk Cruzer Blade 32GB | `B005FYNT3G` | `https://www.amazon.com/dp/B005FYNT3G` — verified, same product |

Everything else: **not verified**. ASIN parity between marketplaces is real for some
global SKUs and absent for others, so it has to be checked per ASIN — one fetch per
row. Twelve products here are India-only brands (boAt, Noise, Portronics, Zebronics,
Ambrane, Fire-Boltt, Pikkme, Dyazo, Ant Esports, Presto, Milton, Pigeon); the .com
marketplace does not carry them.

## Why not 450 rows in one go

Each row costs a page fetch, a filter check, and original copy. Measured:

- 40 rows ≈ 7 Amazon pages read (4 Electronics subcategories, Beauty, Home & Kitchen,
  plus two dead-end department paths) — **one working session**.
- 450 rows ≈ **14 more sessions** at this rate.

That is the honest arithmetic, and padding the count is not an option: an invented
ASIN ships a broken link to a customer, and an invented review count is a lie in
the marketing.

Two changes make it fast, and both need the owner:

1. **Amazon Creators API keys** (`/admin/amazon` already has the integration).
   ASINs, prices and availability come from Amazon directly; collection stops being
   manual and prices stop going stale.
2. **An owner-decided model list** — 30 named products per department. Verification
   becomes one fetch per model instead of browsing bestseller pages, roughly
   tripling the rate.

## Import order

1. Import a batch CSV (`status=draft`, so nothing publishes).
2. Upload images from `image-sources.csv`, set `primary_image` per row.
3. Publish only after the category page has its own copy — the taxonomy rule for
   indexable categories is a real product selection plus unique text.

## Where the bestseller method runs out

Node-by-node record of pages read and what they actually yielded. "Saturated" means
every qualifying product on the page was already in the file.

| Node | Result |
|---|---|
| Electronics (root) | saturated |
| Electronics → Accessories | saturated |
| Electronics → Wearable Technology | saturated |
| Electronics → Audio Headphones | saturated |
| Home & Kitchen (root) | saturated |
| Home & Kitchen → Cookware | +4 (batch 09) |
| Home & Kitchen → Small Kitchen Appliances | saturated at the top |

The pattern: department front pages are exhausted; the remaining depth is one or two
levels down, and each level costs a page read to yield 0–4 products. At that rate the
bestseller method tops out near 115–120 verified products, not 450.

Getting to 450 needs named products supplied by the owner — 10 model names per turn
verifies 10 products, against 3–5 from a page read, and produces a shelf somebody
chose rather than one Amazon's sales rank chose.

## Reading reviews — what is reachable, and what is not

Tried 2026-11-19: `…/product-reviews/<ASIN>/?filterByStar=critical` returns Amazon's
**sign-in wall** to an unauthenticated fetch. No review text can be read that way, so
no row may claim what reviewers wrote on the strength of it.

What *is* readable without signing in is the **"Customers say" summary on the product
page** (`/dp/<ASIN>`) — Amazon's own aggregation of the review corpus, e.g. for
Cetaphil: *"Customers appreciate … though sentiments on value for money are mixed."*

So the method for a department is:

1. fetch `/dp/<ASIN>`, read the `Customers say` paragraph and the `About this item` bullets
2. rewrite `pros` / `cons` from those two, in our words
3. record the exact sentence and date in `review_basis` — a row with an empty
   `review_basis` has NOT been through this, and its pros/cons are spec-derived only

Cost: one page per product, roughly a minute each. Five products a turn is realistic,
which is why departments get finished in order rather than in parallel.

## Columns the admin editor also owns (29-column master)

The master CSV carries `specifications`, `full_description` and `benefits` in
addition to the original 26 columns, so a row imported from CSV arrives with the
same fields an admin can edit afterwards in the product editor.

- `specifications` — `Label: value|Label: value`. In the shipped master these are
  derived only from facts already in the row (brand, pack size parsed from the
  product name, category). Nothing was guessed.
- `full_description` — composed from the row's own approved copy; no new claims.
- `benefits` — **blank on purpose**. No grounded benefit claims exist for these
  listings yet, and a benefit is a claim. The operator fills it in the editor.

Import is non-destructive: leaving a cell empty keeps the stored value; writing an
explicit empty value clears it.
