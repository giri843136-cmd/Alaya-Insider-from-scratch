# Audit — 86 products

Generated 2026-11-19 by a rule-by-rule pass over `ALAYA-PRODUCTS-MASTER.csv`
and the live database. Machine-checked, not eyeballed.

## Result

| Check | Result |
|---|---|
| Rows | **86** |
| Duplicate ASINs | **0** |
| ASIN format (10 char, A-Z0-9) | **86/86 pass** |
| Category exists in `data/alaya.db` | **86/86 pass** |
| `amazon.in` link carries tag `alayainsider-21` | **86/86** |
| `amazon.com` link carries tag `alayainsider-20` | **86/86** |
| Rating >= 4.0 and reviews > 1,000 | **86/86** |
| Tile image rendered + on disk | **86/86** |
| Row rewritten from a review source | **1/86** |

**Hard failures: 0.** None.

## The one number that is not finished

**1 of 86 rows have `review_basis` filled.** The rest carry
pros and cons derived from the product's own specification: capacity, materials,
what is in the box, and the rating profile that qualified it.

They are NOT derived from customer reviews, because Amazon returns a sign-in wall
for `/product-reviews/<ASIN>` on an unauthenticated fetch (verified 2026-11-19).
Writing "customers complain the cap leaks" on the strength of a guess would be
invented testimony — the one thing this catalogue has never done.

`review_basis` is the audit trail: a filled cell quotes the exact source sentence and
date. An empty cell means: spec-derived, not review-derived.

## Images

All 86 products now have `primary_image` pointing at
`/images/products/tiles/<slug>.svg` — generated artwork, unique per ASIN,
deterministic, drawn by the site, referencing no Amazon asset. The importer accepts
these because they are site-local paths, which is exactly what its rule requires.

---

## Addendum — 29-column master (editor parity)

`specifications`, `full_description` and `benefits` were added to the master so a CSV
import lands the same fields the admin editor can edit. Re-checked with the real
parser (`src/lib/__tests__/master-csv-import.guard.test.ts`, 5 tests):

- 86 rows parsed, **0 row errors**
- every row carries a spec table and a full description
- `benefits` blank on all 86 — no grounded benefit claims exist yet; stated, not filled
- every `primary_image` points at generated artwork under `/images/products/tiles/`
- no unknown column beyond the documented record-only extras
