# Product data map — CSV → database → frontend → admin

Written 2026-11-19 after reading the actual code paths, not from memory. Three
questions: what can the CSV set, what does the frontend render, and can an admin
change it afterwards. Where the three do not line up, the gap is named.

## 1. What the CSV can set (verified in `src/lib/product-import.ts`)

| CSV column | Stored in | Required | Notes |
|---|---|---|---|
| `name` | `products.name` | yes | also derives the slug |
| `category` | `products.category_id` | yes | must match an **existing** category; unknown is refused, never created |
| `brand` | `products.brand_id` | no | must match an existing brand; unknown is refused |
| `short_description` | `products.short_description` | no | 500 char cap |
| `why_we_recommend` | `products.why_we_recommend` | no | 1,000 char cap |
| `best_for` | `products.best_for` | no | 500 char cap |
| `pros` | `products.pros` | no | `\|` separated → JSON array |
| `cons` | `products.cons` | no | `\|` separated → JSON array |
| `buying_advice` | `products.buying_advice` | no | 2,000 char cap |
| `tags` | `products.tags` | no | `\|` separated → JSON array |
| `primary_image` | `products.primary_image` | no | **site-local path only**; an absolute URL is a row error |
| `image_source` | `products.image_source` | no | normalised provenance |
| `india_asin` / `us_asin` | used to build links | one required | 10-char ASIN; the links themselves are derived, never read from the file |
| `status` | `products.status` | no | defaults to `draft` |
| `seo_title` / `seo_description` | `products.seo_*` | no | 200 / 320 char caps |
| `current_price`, `currency`, `rating`, `review_count` | same-named columns | no | **deliberately absent from our CSVs** — Amazon product data may not be cached |

Everything else in a CSV header is reported as an unknown column and ignored.

## 2. What the product page renders

`src/app/(public)/product/[slug]/page.tsx` reads:
`short_description`, `why_we_recommend`, `best_for`, `pros`, `cons`,
`buying_advice`, `tags`, `image_alt`, `specifications`, `full_description`,
`benefits`, plus the brand and category relations.

The product card and rail read `primary_image`, `image_alt`, `name`,
`brand_name`, `category_name` and the ASIN-derived link.

## 3. What an admin can edit after import

`src/components/admin/ProductEditor.tsx` exposes: `name`, `short_description`,
`full_description`, `why_we_recommend`, `best_for`, `pros`, `cons`,
`buying_advice`, `benefits`, `tags`, `image_alt`, images, pricing, status,
SEO, and the affiliate destinations.

The admin API (`/api/admin/products` and `/api/admin/products/[id]`) accepts
`specifications` on create and update.

## 4. Gaps — closed this round

Every field the storefront renders can now be **set by CSV** *and* **edited in the
admin panel**, behind the admin gate. The three that were open are closed:

| Field | CSV column | Editor | Notes |
|---|---|---|---|
| `specifications` | `specifications` (`Label: value\|Label: value`) | Specifications block, add/remove rows, max 20 | parsed on the first colon only; blank label or value is dropped in the browser before save |
| `full_description` | `full_description` | Full Description textarea | stored as plain text, never injected as HTML |
| `benefits` | `benefits` (`;` or newline separated) | Key Benefits list | importer and editor share the same shape |

Remaining, and deliberately so:

| Limit | Why |
|---|---|
| `primary_image` must be site-local | Amazon CDN images cannot be imported — Amazon's licence, not just our rule. Generated tiles ship instead. |
| `brand` need not exist beforehand | Since the 2026-11-29 owner ruling a brand named in the file is created on import and reported (`brandsCreated`) — the master CSV no longer waits on 66 manual brand rows. Unknown **categories** are still refused. |
| `benefits` is **empty for all 86 rows** | No grounded benefit claims exist for these listings yet. A benefit is a claim; inventing one would break the no-fabrication rule. The column is there, the editor is there — the operator fills it per product. |
| `specifications` in the master are **row-derived only** | `Brand`, pack size parsed from the product name, `Category`. No spec was guessed. Richer sheets come from the listing or the editor. |

`review_basis` says, per row, exactly what the pros/cons were grounded in;
`AUDIT-REPORT.md` carries the count (currently 1/86 grounded in the Amazon
"Customers say" summary, the only review text reachable without an Amazon login).

## 5. Security position (unchanged, verified)

- Admin routes are role-gated; the importer is behind the same gate.
- The importer is a security boundary: off-site image URLs, `javascript:`/`data:`
  hrefs, path traversal and formula-injection cells are refused or neutered by name.
- No price, rating or review count is written from Amazon data.
