# Amazon compliance — what binds this site, and what it means for product data

Written 2026-11-19, after the product-research batches made the risk concrete: the
research files contained scraped prices, ratings and Amazon image URLs, and every
one of those is a term the Associates Operating Agreement restricts.

**The short version:** we may keep and publish *our own words* about a product and
the *ASIN* that identifies it. Prices, ratings, review counts and images are
Amazon's data, delivered through the API on the page, and we may not store them in
our catalogue or republish them from a scrape.

This file records the rules, what the site already does right (verified in code,
not assumed), and the small number of things still to do.

---

## 1. Prices

| Rule | What it means here | Status |
|---|---|---|
| Prices must be current; stale prices may not be shown | Price is fetched through the API, cached for **1 hour** (`CACHE_TTL_OK_MS`), and rendered with an "as of …" stamp (`asOfLabel`) | **Done** — enforced by `amazon-compliance.guard.test.ts` (TTL ≤ 24h) |
| A failed refresh must not leave an old price on screen | Failed lookups cache for 60 seconds, and the product falls back to "Shopping links are temporarily unavailable" rather than a stale number | **Done** |
| Prices may not be stored in the product catalogue | `products.current_price` is *our* field, not a mirror of Amazon; scraped prices were removed from every publish CSV | **Done** |

## 2. Ratings and reviews

Amazon's star rating and review count are Amazon content. They may be shown on the
page as delivered by the API; they may not be scraped into our records and shown as
if they were ours.

The research batches originally carried `rating` and `review_count` per row. Those
columns are **gone from the publish files** and live only in
`product-research/internal/verification.csv`, marked `not_for_publication`, where
they exist for one purpose: proving the owner's 4-star / 1,000-review filter was
actually applied.

## 3. Images

An Amazon image URL pasted into `primary_image` is refused by the importer
("off-site absolute URL"). That refusal is correct and should stay: images come
from the API or from our own photography, never from a scrape and never hot-linked.

`product-research/internal/image-sources.csv` keeps the CDN links **only as a
reference for a human deciding which products to consider**. It is not an upload
list and nothing in it may be copied into a product row.

## 4. Links and disclosure

| Rule | Status |
|---|---|
| Affiliate links carry the tracking tag and go to the right marketplace (`.in` / `.com`) | **Done** — built from ASIN at render time, never pasted as a URL |
| Links open in a new tab with `rel="noopener noreferrer nofollow sponsored"` | **Done** — `CtaLink` / `DestinationSelector` |
| A clear, conspicuous disclosure near the links | **Done** — "As an Amazon Associate I earn from qualifying purchases" renders on product, comparison and guide pages (guard asserts ≥ 2 surfaces) |
| No implication of Amazon endorsement, no Amazon marks in the site's own branding | **Done** — the phrase appears only inside the disclosure sentence |
| No cloaking or redirect chains between the click and Amazon | **Done** — direct `amazon.<tld>/dp/<ASIN>` |

## 5. What is ours to publish

| Field | Ours? | Why |
|---|---|---|
| ASIN | identifier | Needed to build the link; not Amazon creative content |
| Product name | **caution** | Amazon titles are listings, not ours. Prefer a name in our own words, with the ASIN doing the identification |
| Brand | yes | A brand name is a fact |
| `short_description`, `why_we_recommend`, `seo_title`, `seo_description` | yes | Written by us, from spec sheets and our own judgement |
| Price, rating, review count, image | **no** | Amazon's data — API at render time, or nothing |

## 6. Extra care in regulated departments

Some departments carry obligations beyond Amazon's terms, and a bestseller list is a
bad way to fill them:

- **Health & Wellness** — supplements, medical devices and traditional medicines
  need FSSAI / CDSCO registration checks, and advertising claims are regulated in
  India. A product page must not imply a medical benefit. This is why Health &
  Wellness is still empty: adult diapers and digestive salts topped the Amazon
  bestseller list, and neither belongs on an editorial site with health claims
  attached.
- **Beauty** — cosmetic claims ("brightening", "anti-ageing") are restricted
  advertising language. Our copy must describe what a product *is*, never what it
  *does to the body*.
- **Toys** — age grading and BIS/ISI marking matter for children's products.
- **Electronics** — wattage and compatibility claims must match the manufacturer's
  published spec, not a marketplace title.

## 7. Open items

1. **Creators API keys.** Until they exist, prices cannot be displayed at all, and
   the compliant catalogue is a set of ASINs with our own copy. That is the honest
   state: a product page with no price is compliant; a page with a scraped price is
   not.
2. **Product names.** The current 48 rows use Amazon titles as names. Each should be
   rewritten in Alaya's voice before publishing — a title like "boAt Rockerz 255
   Pro+, 60H Battery, Fast Charge, IPX7, Dual Pair, Low Latency…" is a listing, not
   a name.
3. **Images.** None may be used until they come from the API or our own photography.

## 8. The guard

`src/lib/__tests__/amazon-compliance.guard.test.ts` fails the build if:

- a file under `product-research/publish/` gains a `current_price`, `currency`,
  `rating`, `review_count` or `primary_image` column;
- a publish file contains an Amazon-hosted media URL;
- a publish row lacks a valid ASIN or category;
- the internal verification file loses its `not_for_publication` marker;
- the price cache window exceeds 24 hours;
- the Associate disclosure disappears from the customer surfaces.

Rules that are mechanical belong in a test. A document is only read when someone
already suspects a problem.
