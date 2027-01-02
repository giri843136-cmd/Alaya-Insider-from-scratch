# Capacity — this site at two lakh products

Owner (2026-11-27): *"i cant keep on edit code. because in feature we will add products upto 2L it should handle everything perfectly."*

So the catalogue was built at that size and measured. Nothing here is a projection: every
number below comes from a 200,000-product database on this codebase, before and after the
repairs in this change.

## What broke at 200,000 products (and why)

| Surface | Before | Cause |
|---|---|---|
| Homepage `/` | **20.8 s** | the hero gate rebuilt the promotion predicate **per slide**, and the showcase rebuilt it **per subcategory** |
| Any page (`/about`) | **2.6 s** | the layout asks the promotion predicate once per request; it was a correlated `EXISTS` scan over 200,000 rows × 452 categories |
| `/products` | **2.87 s** | same predicate + unindexed sorts |
| `/search?q=` | **2.7 s** | same |
| `/sitemap.xml` | **13.4 s, 34 MB, 200,013 URLs** | one file — the protocol allows 50,000 URLs and 50 MB; Google would silently truncate the catalogue |
| `/api/version` | **1.38 s** | loaded every product row, stat'ed every image, walked the whole image directory |

## What it is now

| Surface | After |
|---|---|
| Homepage `/` | **0.21 s** |
| `/about` | **0.038 s** |
| `/products` | **0.28 s** |
| `/products?page=3900` | 0.64 s (deep `OFFSET`; see the honest limits) |
| `/search?q=` | 0.05 s |
| `/sitemap.xml` | **0.42 s** (index) → **0.004 s** cached; each shard 0.07 s |
| `/api/version` | **0.47 s** |
| Single product page | 0.056 s |

## What changed

1. **One predicate, one pass** (`src/lib/category-promotion.ts`).
   `getLiveCategoryIndex()` reads every category holding a live product in a single `UNION`
   pass and answers the promotion predicate with set lookups. Every surface that used to
   re-ask the question now receives the same index for the whole request.
   *The predicate itself is unchanged* — an empty department still disappears the moment its
   last product is unpublished, and reappears on the next request.

2. **Partial indexes** (`src/lib/schema.ts`) — `idx_products_live_category`,
   `_subcategory`, `_brand`, `_newest`, `_listing`, `_editors`, `_clicked`, `_slug`, `_updated`: each covers only live published rows,
   so the catalogue's own queries are index-only instead of sorting the whole table.
   Do not add a plain `products(status)` index: SQLite prefers it to all of these and
   then reads every live row (`live-catalogue-indexes.guard.test.ts`).

3. **Sitemap that can grow** (`src/lib/sitemap-xml.ts`, `src/app/sitemap.xml/route.ts`,
   `src/app/sitemap/[id]/route.ts`, `src/lib/sitemap-entries.ts`).
   ≤ 45,000 URLs → one file, exactly as before. Above that → a sitemap **index** plus
   shards of 45,000. `/sitemap.xml` stays the one URL in `robots.txt`.

4. **A health endpoint that stays a health endpoint** (`src/app/api/version/route.ts`).
   Counts in SQL; images checked on a 400-row sample spread across the table
   (`sampled: true` when it is a sample); `?full=1` for an exhaustive audit; the image-file
   walk caps at 5,000 and says `productImageFilesAtLeast`.

5. **Fingerprint that streams** (`src/lib/content-revision.ts`) — hashed row by row instead
   of building three arrays and `JSON.stringify`-ing 200,000 objects.

## Measured ceilings

| Thing | Number |
|---|---|
| Insert throughput (one transaction) | ~**40,000 rows/s** → 200,000 products ≈ 5–10 s of SQL |
| Identity maps built per import at 200,000 products | 223 ms, ~57 MB heap |
| Import chunk size | from `IMPORT_MEM_BUDGET_MIB`; at 512 MB ≈ 35,000 rows per chunk |
| Catalogue file | 200,000 rows ≈ 125 MB (SQLite, with indexes) |

## Honest limits (no code change hides these)

- **Deep pagination.** `/products?page=3900` is 0.64 s: `OFFSET 93,600` still walks rows.
  Normal browsing (first pages) is 0.28 s. Keyset pagination would fix it but changes the
  URL contract, so it stays until the owner asks for infinite scroll.
- **RAM.** SQLite holds a page cache (`cache_size = -8000` = 8 MB), so the database is not
  the memory cost — Node is. Budget **512 MB** for the app at this size; imports reserve
  their own budget.
- **Image files.** 200,000 products × 2 images = 400,000 files in `public/images/`. That is
  fine for SQLite but not for a git repository: at that size images belong in object storage
  or an uploads volume, not in the deploy. The purge, the integrity check and the serving
  route all work the same either way.
- **One writer.** SQLite allows a single writer; concurrent edits queue on `busy_timeout`
  (5 s). At this size the panel's writes are rare, so this is the right trade — but a
  scheduled bulk import and an operator saving at the same moment will serialise.

## The rule this change protects

Nothing above requires a per-product code edit. Adding 200,000 products is an import and a
deploy; the site scales by shape, not by patch.


## Admin changes are authoritative across workers

The persistent database is the source of truth. Product creation, edits, publishing, unpublishing, disabling, archiving and deletion are normal database writes; none requires a code edit or redeploy per product. The shared `catalogue_revision` value is incremented by the common revalidation path after an admin content write. Each worker checks that value before reusing its local autocomplete or sitemap snapshot, so a save made by another worker invalidates those caches on the next request instead of waiting for a process-local TTL. The `/api/version` response exposes the revision for operational checks.

The documented and measured capacity baseline is **200,000 products**. The 500,000-product target is not yet independently benchmarked on the live Hostinger memory/CPU plan. It must be validated with a production-shaped 500,000-row database and concurrent traffic before calling it proven capacity; the import memory budget must be set from the real host limit, never guessed.
