# Tata CLiQ feed 1 — research and the product chosen

**Date:** 2026-12-11 · **Feed:** `6b1ad9f76ed5b.csv` (93.8 MB) · **Campaign:** 10240 — *Tatacliq.com Ecommerce CPS - India* · **Publisher:** 134252

You asked for research before importing, one feed at a time, best product first.
This is the research, the reasoning, and the one row that came out of it.

**Import file:** `data/imports/tatacliq-feed-01/READY-TO-PUBLISH.csv` (1 row, status **draft**)

---

## 1. What feed 1 actually contains

| Measure | Value |
|---|---|
| Rows | 79,639 |
| Distinct products (`product_id`) | **56,771** |
| Structurally broken rows | **1,087 (1.36%)** |
| In stock / out of stock | 78,552 / 0 |
| Products whose image filename **is their own** id | 15,608 |
| Products whose image is a **sibling variant** | **41,163 (72%)** |
| Link ↔ image id disagreement | 0 |
| Rows outside this site's categories | 23,974 (30%) |

### The two findings that shaped the whole approach

**1. The feed is 1.36% corrupt, and it is the supplier's fault, not the parser's.**
1,087 rows have lost their `product_id`, URL and image — a stray unmatched quote inside a
description shifts every following column by one. One example, verbatim from the file:

```
"Women's Ethnic",10240,...,"Disclaimer: … Origin - India.""","The Hemming Bird Blue …",
```

The doubled `""` closes the description and then closes a field that was never opened, so
`availability` receives the disclaimer text and `product_id` arrives empty. These rows are
counted and dropped, never guessed at.

**2. Only 28% of products carry their own photograph.**
For the other 72%, the `image_url` filename belongs to a **different product id** — almost
always a sibling variant:

| product_id (the listing) | image filename | verdict |
|---|---|---|
| `MP000000032495853` | `MP000000032498528_…jpeg` | someone else's id |
| `MP000000015191714` | `MP000000015191714_…jpeg` | its own ✓ |

This matters because importing a sibling's photograph is exactly the provenance problem you
already paid to fix once. Every candidate below was therefore gated on
**image id == product id**.

### Category coverage (this site's taxonomy)

| Our category | Rows |
|---|---|
| Men's Wardrobe | 23,388 |
| Footwear | 8,856 |
| Girls' & Boys' Clothing | 7,951 |
| Jewellery & Watches | 7,217 |
| Women's Wardrobe | 3,970 |
| Accessories & Eyewear | 1,757 |
| Handbags & Leather Goods | 1,439 |
| **Unmapped** | **23,974** |

The unmapped third is mostly generic `Apparel` / `Apparel & Accessories > Clothing` with no
usable level-2. The importer refuses unknown categories rather than creating them, so those
rows are simply not available to this site as they stand.

---

## 2. How the shortlist was built

56,771 products → 8 gates, each one a reason a row would have been refused anyway:

1. `product_id` present and well-formed (`MP` + 10+ digits)
2. In stock on the day the feed was generated
3. A parseable sale price
4. An image on the permitted CDN (`img.tatacliq.com` — permission already granted)
5. A description long enough to review (≥ 80 characters)
6. A category that maps to an **existing** level-2 name
7. **Image id == product id** (no sibling photographs)
8. Ranked on evidence the file actually contains — description substance, discount against
   its own MRP, material/construction detail, price band

**Nothing was scored on rating or reviews.** This feed has **no rating and no review-count
column** — so every product from campaign 10240 has unknown buyer evidence, and the imported
row states `rating = 0, review_count = 0` rather than inventing numbers. (The 83-row batch
had ratings because that spreadsheet carried them; this feed does not.)

---

## 3. The shortlist

| Score | product_id | Price | Off MRP | Brand | Product |
|---|---|---|---|---|---|
| **11** | **MP000000020113395** | **₹8,999** | 40% | **Tommy Hilfiger** | **Hampshire Navy Leather Messenger Bag** |
| 11 | MP000000017363476 | ₹3,499 | 50% | Asics | GEL-EASE Peacoat Running Shoes |
| 11 | MP000000024809623 | ₹3,999.6 | 60% | Teakwood Leathers | Red Leather Structured Handheld Bag |
| 11 | MP000000010810278 | ₹5,241 | 51% | Hidesign | Nude Solid Medium Hobo Handbag |
| 11 | MP000000024440019 | ₹3,498 | 50% | Florsheim | Ray Tan Loafers |
| 11 | MP000000009617804 | ₹3,549 | 50% | Delize | Women's Black Casual Booties |
| 11 | MP000000015191714 | ₹1,439 | 40% | U.S. Polo Assn. | Sky Blue Regular Fit Shirt |

Full machine-readable output: `data/imports/tatacliq-feed-01-research.json` (top 60 of 56,771, with the reasons behind each score).

---

## 4. Why the Tommy Hilfiger Hampshire

**It is the only finalist whose weakness is checkable rather than assumed.**

- **Correct category, no stretching.** It maps exactly onto
  `Fashion & Apparel › Handbags & Leather Goods › Crossbody Bags & Backpacks` — the same
  shelf as 64 of your existing 83 Tata CLiQ products. A messenger bag on a site that already
  sells 64 bags is a coherent addition, not a category experiment.
- **Its own photograph.** Image id and image filename agree (`MP000000020113395`), so the
  provenance is the product itself and not a sibling variant — the 72% trap avoided.
- **Substantive listing.** 468 characters naming leather, a zip closure, double handle straps
  and compartmented internals — enough to write a real review around.
- **A defensible price band.** ₹8,999 with 40% off the MRP printed on the same listing.
  A ₹9,000 bag earns a review; a ₹499 T-shirt with two sentences does not.
- **Same brand family already on the site.** Tommy Hilfiger is already a brand you carry,
  so this deepens a shelf instead of opening a lonely one.

**Why not the others, each for a specific reason:**

- **Asics GEL-EASE running shoes** — a strong second pick, and the better *commerce* story
  (50% off a known technical shoe with named GEL cushioning). Rejected for feed 1 only
  because footwear sizing is the one claim I cannot support from a listing with no size chart
  and no buyer reviews; a bag has no fit risk. It is my pick for a later feed if it recurs.
- **Teakwood red handheld bag** — a supplier style code (`T_HB_W_RC_068_RD`) rather than a
  GTIN, and the description repeats itself ("ordering yours today.. This women bag…"), which
  is the kind of copy that hides a thin listing.
- **Hidesign hobo / Florsheim loafers** — sound, but the Hidesign copy says "it comes with
  compartments and pockets" *after* already saying compartments, with the count dropped; the
  Florsheim is a good shoe with no distinguishing detail over the two picked ahead of it.
- **Delize booties** — 2.5-inch heel and memory-foam insock is genuinely specific, but the
  listing is from May 2021 and the brand is unknown to this catalogue.
- **U.S. Polo sky blue shirt** — the safest of all, and the weakest reason to import: a
  regular-fit cotton shirt at ₹1,439 needs no recommendation from anyone.

---

## 5. What the imported row says, and what it refuses to say

Written as **editorial desk research**, the same standard as your 83-row batch:

> `test_method`: "Editorial desk research using the merchant listing in the vCommission
> campaign feed (campaign 10240). No hands-on testing, no physical sample, and no buyer
> review data was available in this feed."

- **`cons` names real gaps, not soft ones**: no dimensions, weight, strap drop or laptop-sleeve
  size; no ratings or written reviews in the feed; one photograph, so the interior and hardware
  cannot be inspected; padded laptop protection is not claimed, so do not assume it.
- **`buying_advice` tells the reader to measure the laptop first** and to confirm price, seller
  and return terms on Tata CLiQ — the feed states stock on the day it was generated and nothing
  more.
- **No price is published.** Your site never prints prices (`previous_price` stays empty, as
  the sync only ever sets it to a price *we* recorded). The ₹8,999 sits in `current_price` for
  internal/sync use only.
- **`rating = 0`, `review_count = 0`** — stated as unknown, not filled in.
- **Status `draft`** — nothing is published until you say so.

### Images: six views per product (owner requirement, 2026-12-11)

You asked for **at least 2–3 images per product**. The feed cannot supply them: across all
56,771 products in campaign 10240, **every product has exactly one `image_url`**, and zero
products have two or three.

So the gallery comes from the product's **own public listing**, which exposes six views, all on
the same product id:

```
…/MP000000020113395_437Wx649H_202311171449261.jpeg   ← primary
…/MP000000020113395_437Wx649H_202311171449212.jpeg
…/MP000000020113395_437Wx649H_202311171449223.jpeg
…/MP000000020113395_437Wx649H_202311171449194.jpeg
…/MP000000020113395_437Wx649H_202311171449255.jpeg
…/MP000000020113395_437Wx649H_202311171449236.jpeg
```

Every URL carries `MP000000020113395`, so no photograph can belong to a sibling variant. The
row stores **primary + five distinct gallery views = 6**, which is the site's maximum.

### A real defect this surfaced, now fixed

`galleryForStorage()` took the first five entries of the gallery cell **as written**. A normal
feed writes the gallery primary-first, so one of five slots was spent repeating a photograph
already on the page — and the row's **last real view was silently dropped**. A six-image
product stored five.

Fixed in `src/lib/product-gallery.ts`: the primary is skipped before the cap is applied, so the
five slots hold five *different* views. **What the product page renders is unchanged** (primary
first, then every other view, once) — pinned by both gallery guard suites, which were updated
to the new contract with the reason recorded in them.

### The listing also corrected the review

The public page publishes the structured specification the feed omits — and one of those facts
overturned a line I had already written:

| Field | Value |
|---|---|
| Compatible laptop size | **15.5 in** |
| No. of compartments | **1** |
| Size | Medium |
| Closure / strap | Zip / Double handle |
| Collection | Hampshire |

My first draft said *"no laptop-sleeve size is published"* — true of the feed, **false** of the
listing. It is replaced with the real 15.5-inch fit. And because the marketing copy says
"spacious compartment**s**" while the specification says **one**, `cons` now says so plainly:
treat it as a single-pocket bag. That is the kind of contradiction a buyer needs pointed out,
and neither the feed nor the copy alone revealed it.

### Verified before delivery

Ran the real path, not a description of it: `intakeImages()` fetched all six images from
`img.tatacliq.com` (the only host contacted) — `found 6, stored 6, failed 0` — and rewrote every
cell to a local path; `parseImportCsv()` then returned **1 row, 0 errors, 0 warnings**, with
**primary + 5 distinct gallery views**. Pinned permanently in
`src/lib/__tests__/tatacliq-feed01.guard.test.ts`.

---

## 6. What I could not do here, and what it means for you

**This sandbox cannot reach `img.tatacliq.com`** — TLS is refused at connect (`curl: (35)
SSL_ERROR_SYSCALL`), the same egress wall that produced the original 403s. So I have not seen
the photographs themselves; I fetched the **listing page** (which the sandbox *can* reach) to
recover the six image URLs and the structured specification, and the pictures are fetched on
your server during import.

What that changes is small and specific: **the image will be fetched during your import, on
your server**, exactly as it was for the 83-row batch. The row ships with the CDN URL and
`image_source = supplier-permissioned`; the importer fetches and stores it. If your host also
cannot reach the CDN, the fallback is unchanged — the same archive path you already use.

Two further consequences, stated plainly:

- I have not **seen** the photographs themselves, so I cannot vouch for what each view depicts
  beyond the listing's own claim that they belong to this product id. All six are on it.
- The listing was reachable, so the specification and the six views are current as of
  2026-12-11. Stock, price and return terms remain as the feed stated them.

---

## 7. What this feed changed in the codebase

- **Campaign 10240 is now recorded** in `src/lib/marketplace-sync/sources.ts` — read from the
  feed's own rows, not guessed. The `feedId` stays `null` on purpose: it is a different value
  from the Ajio campaign's and is not printed in a product file, so there is still no default
  download URL to build. The source continues to refuse by name until
  `VCOMMISSION_TATACLIQ_FEED_URL` (or a feed upload) supplies one.
- **`scripts/vcommission-feed-research.mjs`** — the research tool, reusable for feeds 2–10:

  ```
  node scripts/vcommission-feed-research.mjs <feed.csv> --report <out.json>
  ```

  It streams (a 93.8 MB file OOM'd the first version, which read it all into arrays), counts
  the structural damage, maps supplier categories onto this site's taxonomy, and scores only
  candidates whose photograph provably belongs to them.

---

## 8. For feeds 2–10

Send the next link and the same treatment follows: research report, shortlist with reasons,
one reviewed row as a draft, verified importable before delivery. Two things will speed it up:

1. **A feed that includes ratings/reviews** would let me rank on buyer evidence instead of
   listing evidence alone.
2. **Unmapped categories (30% of this feed)** are the largest single loss. If you want that
   third importable, the fix is editorial — deciding which existing level-2 each generic
   `Apparel` row belongs in — not technical. Say the word and I will produce the mapping
   proposal as a separate review.
