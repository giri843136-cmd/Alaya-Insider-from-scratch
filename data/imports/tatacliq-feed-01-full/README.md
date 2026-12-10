# Tata CLiQ feed 1 — the whole feed, converted and import-ready

**56,769 products** out of the feed's 56,771. Every row verified through the real
import path, not described.

---

## What you now have

| File | Rows | What it is |
|---|---|---|
| `READY-TO-PUBLISH.csv` | 56,769 | The whole feed, 62 columns, header identical to the file you already import. |
| `chunks/` — 150 files | 380 each | The same rows cut into import-size batches. |
| `research.json` | — | Counts, category spread, and the two exclusions with reasons. |

Generation is reproducible: `scripts/vcommission-feed-to-import.py`, and
`scripts/split-import-chunks.py` for the chunks.

---

## Verified, and how

This is the part worth reading, because the numbers above are only true if the
importer accepts them.

**Parsed:** all 56,769 rows through `parseImportCsv` — **0 errors, 0 warnings.**

**Applied:** all 56,769 rows through `applyRowLoop` into a real seeded database —
**56,769 products created**, all `status=ready`, all 56,769 categorised, all
56,769 images stored locally, **1,125 brands created**, **39 categories used**.

Getting to that took fixing five real problems, each caught by testing rather
than by reading the code:

1. **Names over 200 characters** were refused outright. Now trimmed to the cap.
2. **597 products arrive with an empty name cell.** Every one of them has a full
   canonical URL (`/the-hemming-bird-blue-cotton-silk-kurta-set/…`), so the name
   is read from the supplier's own slug — not invented.
3. **Those recovered names collide**, because several nameless products share one
   generic URL. Names are now de-duplicated *after* recovery, using the supplier's
   `product_code`, which is what actually varies between variants.
4. **My first duplicate rule was too blunt** and would have deleted two real
   products: three supplier codes are shared by two product ids, but only one of
   those pairs is genuinely the same product. The rule now requires the same name
   *and* the same code.
5. **My hand-typed header was 61 columns, not 62** — it silently dropped seven
   alias columns (`affiliate_url`, `tracking_id`, `cta_text` and four more). It is
   now byte-identical in order to `tatacliq-83/READY-TO-PUBLISH.csv`.

---

## The two exclusions, named

| Product | Why |
|---|---|
| `MP000000025271832` ("Simond - Black Extra Large") | No name, no category, no recoverable noun — nothing in the row says what it is. |
| `MP000000024800838` | The feed lists the identical Daniel Wellington watch twice, same name, same code, same price, under two ids. Kept once. |

Nothing else was dropped. The feed's 1,087 corrupt rows (no `MP…` id) and 21,781
duplicate rows were already folded into the 56,771 distinct products.

---

## Images: one per product, and that is the feed's limit

Every one of the 56,771 products carries **exactly one** `image_url`. There is no
second photograph anywhere in this feed — not for one product, let alone 56,771.

So each row carries its single real photograph. **The gallery is empty, not
padded.** During import the site fetches that one image from `img.tatacliq.com`
(the permitted CDN) and stores it; every row above ended up with its image
localised.

I could not produce three images per product for the full feed from this data
without inventing URLs, and an invented gallery is a photograph of nothing.

**What would change that:** the 83-product gallery archive in your Drive
(`all-gallery-images-83-FLAT-WEBP.zip`) proves the 3–4 view galleries exist on
Tata CLiQ's side for a small set. For 56,771 products those views would have to
be collected from each product page, which this sandbox cannot reach. If you can
supply such an archive in the established shape (`manifest.csv` with
`flat_file_webp` + `source_url`), it is matched to rows by product id and the
galleries fill in with provenance recorded as `owner-supplied-archive`.

---

## Honest fields

| Field | Value | Why |
|---|---|---|
| `status` | `ready` | Ready to go live; going live stays your click. |
| `current_price` | the selling price | The feed's sale price, e.g. `759.00`. |
| `previous_price` | **empty** | The site publishes no prices; MRP is not a previous price. |
| `rating` / `review_count` | `0` / `0` | The feed carries no rating column. Unknown, never invented. |
| `image_source` | `supplier-permissioned` | Your granted Tata CLiQ permission. |
| `test_method` | states it is the supplier's listing | No hands-on testing is claimed. |
| `tags` | the supplier's own category path | Provenance, so you can see how it was filed. |
| `india_active` | `no` | Links go through the vCommission tracking URL in `global_affiliate_url`. |

---

## How to import it

**A chunk at a time, in order.** 150 files, ~380 rows each. That is not
arbitrary: image intake downloads at most **400 images per submission**, and any
row whose image is still an external URL is refused on apply. A 380-row chunk
fits under that ceiling with room to spare.

For each part: Admin → Bulk import → attach → **Preview** (expect e.g. `380 rows,
380 new, 0 errors`) → Apply.

One more gate to set first: `IMPORT_MEM_BUDGET_MIB` must be set, or the panel
refuses every import on purpose ("a limit nobody has read is not a limit"). Each
380-row submission projects well under 100 MiB, so a value like `512` is ample —
it must sit below the host's real memory limit.

**If you would rather do 3 uploads than 150:** raise `--rows` to about 22,000
(`python3 scripts/split-import-chunks.py … --rows 22100`) and raise the image
ceiling. The 400-image cap is `imageCap` on the import route, capped at 400 in
code, so 22,000-image chunks are not possible without a code change. Raising that
cap is a change to the importer's safety envelope, so it is your call, not a
default I should quietly pick.

---

## What this is not

It is not research. You asked for every product, and every product is what you
got: the supplier's own title, description and category path, mapped onto this
site's taxonomy, with the honest empty fields above. The one-product research
piece from before is still there at
`data/imports/tatacliq-feed-01/READY-TO-PUBLISH.csv`, unchanged.

Two things worth knowing before you publish 56,769 pages at once:

- **5,802 groups of products share a title**, because a variant's size or fit is
  only in the supplier's code, not in the name. They now carry that code in
  parentheses (e.g. `… Self Shirt (8905600883379)`), so they are distinct pages —
  but the titles read like catalogue SKUs, not editorial copy.
- **`rating` is 0 on every row**, so anything that sorts or filters by rating will
  bury this catalogue until real reviews exist.
