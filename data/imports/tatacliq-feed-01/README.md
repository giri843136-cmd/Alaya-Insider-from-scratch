# Tata CLiQ feed 1 — import pack

Pick the best product out of feed 1 (79,639 rows, 56,771 products), researched and written up
rather than dumped.

## What is in this pack

| File | What it is |
|---|---|
| `alaya-tatacliq-feed-01-import.csv` | The import file. **One row**, status `draft`. |
| `RESEARCH-AND-REASONS.md` | The full research: what the feed contains, why this product, why not the others. |
| `IMAGES.md` | All six image URLs for the product, and where they came from. |

## The product

**Tommy Hilfiger Hampshire Navy Leather Solid Messenger Bag** — `MP000000020113395`
Rs 8,999 (MRP Rs 14,999, 40% off) · 6 images · stated 15.5-inch laptop fit · 1 compartment

## How to import

1. Admin -> Bulk import (the same page as before).
2. Attach `alaya-tatacliq-feed-01-import.csv`.
3. **Preview** first. You should see: 1 row read, 1 new, **0 errors**.
4. Apply.

You do **not** need the images zip for this one. The six pictures are fetched from
`img.tatacliq.com` (the permitted CDN) during import and stored locally.

## What it says, and what it refuses to say

- Written as **editorial desk research** — stated in the row itself, no hands-on testing claimed.
- **No prices are published on the site** (your standing policy). Rs 8,999 is in `current_price`
  for internal/sync use only; `previous_price` is deliberately empty.
- `rating = 0, review_count = 0` because this feed carries **no rating column**. Stated as
  unknown, never invented.
- `cons` says plainly that the marketing copy promises "spacious compartments" while the
  specification says **one** — treat it as a single-pocket bag.
- Status is `draft`. Nothing is published until you say so.

## Verified, not assumed

Run through the real import path before packaging: the six images fetched from the permitted
host only (`found 6, stored 6, failed 0`), then the parser returned **1 row, 0 errors, 0
warnings**. Pinned by `src/lib/__tests__/tatacliq-feed01.guard.test.ts`.
