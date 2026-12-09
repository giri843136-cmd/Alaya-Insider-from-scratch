# Production preservation — restore verification and historical investigation

Status: **RESTORE VERIFICATION BLOCKED (no authorized backup bytes); historical investigation COMPLETED from independent evidence.** No production record was read from a database, modified or restored into. Nothing was deployed.

Date 2026-12-09. Branch `arena/cc60ef82-alaya-insider-from-scratch`, commits `57d18c0`, `fdc8d5e`, `46b804d` + this phase.

## 0. Bottom line

| Question | Answer |
| --- | --- |
| Can the backup be restored and audited? | **Not yet.** The archive exists and is current, but no authorized copy of its bytes is available to this workspace. |
| Is the SQLite file verified? | **No.** No database file has been inspected. |
| Are the 21 historical products still present? | **20 of 21 are explained by an authorized permanent purge.** The 21st (Kenhao) is absent from every public surface; whether its row still exists cannot be established without the snapshot. |
| Is preservation verified? | **No.** Three specific checks must still pass (section 8). |

## 1. Backup restoration — what was verified, and what blocks it

### 1.1 The archive is real, current and internally consistent

Read-only metadata from Supabase `storage.objects` (project `Alayainsider`, bucket `alaya-backups`, private):

```
db/2026-12-08T181510-0c7bd94d/catalogue.db.gz.part-01   2,559,649 B  gzip    etag 4821bead…
db/2026-12-08T181510-0c7bd94d/catalogue-seed.json       4,653,854 B  json
db/2026-12-08T181510-0c7bd94d/manifest.json                 1,524 B  json    etag 782c5623…
```

20 dated prefixes exist, 2026-11-27 → 2026-12-08. The part count and byte size agree with what `/api/version` reports (`parts: 1`, `bytes: 2559649`, `products: 786`). The single part means there is no split-join risk for this particular archive.

### 1.2 Why the bytes are still inaccessible

Every authorized store was checked, none holds a downloadable copy:

| Route | Result |
| --- | --- |
| Google Drive folder “Alaya production database backups” | exists, **0 files** |
| Google Drive search for `.gz` / `manifest` / `catalogue` / `sqlite` | no backup archive; one genuine admin export (`catalogue-2026-12-01.json`, used in section 3) |
| Dropbox (recursive account listing) | **empty** |
| Supabase connector | SQL and object **metadata** only; no object-download tool exists, and creating an API key or signed URL to move the bytes is not something I will do unilaterally |
| Direct HTTPS from this sandbox to `alayainsider.com` | blocked — TLS handshake closed by the egress proxy, so no script of mine can reach it |
| The object itself | contains the entire catalogue plus every admin field; the platform's warning about outputting credentials/data applies, and it is 2.5 MB of compressed database |

**Therefore: no manifest hash check against real bytes, no gunzip, no restore, no `integrity_check`, no row comparison.** Anything claimed otherwise would be fabricated.

### 1.3 The verifier is built, tested, and waiting

`scripts/verify-backup-restore.py` performs the exact chain requested, offline, on files:

1. manifest validation — format 1, part names matching `db/<date>-<hash>/catalogue.db.gz.part-NN`, gap-free sequence, one shared prefix, `sha256` shape, size bounds, `gzip_bytes` vs parts, `database_bytes` limit (same contract as `src/lib/backup-verify.ts`);
2. per-part SHA-256 and byte-size verification — a corrupt or missing part **stops before decompression**;
3. concatenate parts, then stream gunzip, checking the declared `database_bytes`;
4. restore into `tempfile.mkdtemp()` **outside the repository**, never production, removed afterwards unless `--keep-restore`;
5. `PRAGMA integrity_check`, `quick_check`, `foreign_key_check` (violations listed in full), `user_version` vs manifest `schema_version`, journal/page stats;
6. table-by-table restored counts vs the manifest's own counts;
7. per-slug investigation of all 21 historical products, plus a full Kenhao record;
8. media-reference reconciliation when given an `export-assets.py` manifest, and published-vs-public comparison when given a public observation.

It writes `report.json` + `report.md` and exits non-zero on any failure. Nine offline fixture tests cover a two-part archive round trip, a corrupted part, a missing part, soft-deleted Kenhao, manifest gaps/bad names, an in-checkout output refusal, public divergence, and one thing that matters commercially: **an affiliate `tag=` appearing in the input never appears in the report**.

One real bug was found and fixed by those tests: the archive is a *single gzip stream split into byte-range parts*, so opening each part as its own gzip member fails. The verifier now concatenates first, decompresses second — the same mistake would have made a legitimate multi-part backup look corrupt.

### 1.4 What the operator must provide

One of these, delivered to a private location outside this repository:

- **A. The archive** — `catalogue.db.gz.part-01` and `manifest.json` for `db/2026-12-08T181510-0c7bd94d/` (2.5 MB + 1.5 KB), or
- **B. A host-side snapshot** — `sqlite3 -readonly "$DB" "VACUUM INTO '/srv/alaya-preservation/catalogue.db'"` plus `PRAGMA integrity_check`, or
- **C. A read-only `SELECT` export** via the Supabase SQL tool, if the catalogue is ever mirrored there.

Then: `python3 scripts/verify-backup-restore.py <dir> /srv/alaya-preservation/reports/2026-12-09 --asset-manifest … --public-observation …`

## 2. SQLite integrity report

**Not produced — there is no database to check.** The application self-reports `recovery: "ok"`, `counts` for 39 tables, `catalogueRevision: 618`, and an image check `checked=1413, missingCount=0`. These are the application describing itself and are **not** accepted as verification. The only integrity statement I can stand behind is that the verifier above will produce a real `integrity_check` the moment a file is supplied.

## 3. Historical comparison — completed against two independent historical records

Two record-level historical sources exist. Neither is a database snapshot; together they bound the question tightly.

**Source A — `docs/production-baseline-2026-11-27/live-products.json`:** 21 slugs read from the public product API on 2026-11-27, served SHA `2642d48…`.

**Source B — `catalogue-2026-12-01.json` (Drive file id `1fdhWUP9wmUcqPRnie5kpPJ-n3od-3Kg3`, `source: admin-panel`, 425 KB):** a real in-app export written four days later: 52 products (43 published, 9 draft), 47 brands, 3 collections, 3 articles, 2 comparisons, and the private fields the public API hides (status, both destinations, gallery references, deletion timestamps). It is **not** the shipped seed: the seed has 21 products, this has 52, and only one slug is shared. It is a genuine historical observation, not a prototype artefact.

The file was downloaded only to compare, and **is deliberately not committed**: it carries private commercial fields and affiliate tracking ids. `/google_drive/` is git-ignored for that reason; re-fetch it by file id when the comparison must be repeated.

### 3.1 Source A — the 21 products

| Outcome | Count | Slugs |
| --- | --- | --- |
| Present in the catalogue today | 0 | — |
| Permanently purged by the authorized cleanup, with tombstones | 20 | all except Kenhao |
| Absent **without** a tombstone in the same ledger | 1 | `kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a` |

The 20 are a documented, owner-approved action: `/api/version → authorizedDummyCleanup` reports `state: completed`, `completedAt: 2026-11-27T18:42:04Z`, and lists all 20 slugs with their IDs, with `counts: { products: 1, categories: 452, brands: 6, collections: 3, tombstones: 20 }` — one product left, and it is Kenhao. **That is not a loss, and no information was invented to explain it.**

### 3.2 Source B — the 52 products

| Outcome | Count |
| --- | --- |
| Slug still resolvable today | **0** |
| Content survived under a **changed slug** | 1 (`air-curvey…modal-black-xxl` → `aircurvey-tank-top-4-pack`) |
| Brand row still exists but publishes nothing | 45 of 47 brands |
| Brand still publishes something | 2 (Air Curvey, Lock and Love) |
| Deleted/renamed rows with no `redirects` entry | all of them (`redirects: 0`) |

So the 2026-12-01 catalogue of 52 records was, in effect, **replaced** rather than extended: 103 published products today, of which just one traces to that export by content and none by identifier.

### 3.3 Live catalogue, measured today

| Measure | Value | How |
| --- | --- | --- |
| Row counts | 786 products, 453 categories, 110 brands, 3 collections, 3 articles, 2 comparisons | `/api/version` (self-reported) |
| Published | 103 | `/api/products` `total`, matching 103 sitemap product URLs exactly |
| Brands carrying published products | 31 of 110 | `/api/brands` `product_count` |
| Brands publishing nothing | 79 | same |
| Category images | real, shipped under `/images/categories/…` | `/api/categories` |
| Product images | `/api/uploads/drive-*.webp`, `/api/uploads/supplier-*.jpg` | `/api/products` |
| `product_images` table | **0 rows** | `/api/version` |
| `media` table | **3,288 rows** | `/api/version` |
| `affiliate_links` table | **0 rows** | `/api/version` |

Two structural facts follow, and both must shape the design phase: **gallery images live in the `products.gallery_images` JSON column**, not in `product_images`; and **affiliate destinations live on the product row** (`global_affiliate_url` / `india_affiliate_url` / legacy `affiliate_url`), not in a normalised links table. A redesign that reads `product_images` or `affiliate_links` for galleries or links would render nothing and look like data loss.

## 4. Kenhao investigation

Slug `kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a`. Historical facts from Source B (2026-12-01), which is the last record-level view of this row:

```
status              published
name                KENHAO 67W 3-Port Car Charger (Dual USB-C & USB-A)
brand_slug          kenhao            category_slug  automotive-mobility
current_price       0                 currency       USD
primary_image       /images/products/kenhao-67w-3-port-car-charger/kenhao-67w-car-charger-angle.jpg
gallery_images      [ …side.jpg, …ports.jpg ]
global_affiliate_url   https://www.amazon.com/dp/B0CRY1MG68 (query string omitted here)
india_affiliate_url    (empty)
published_at        2026-11-26T12:28:20.245Z
```

Answers to the seven requested questions, separating what is **verified** from what is **not yet verifiable**:

| # | Question | Answer | Basis |
| --- | --- | --- | --- |
| 1 | Exists in the restored database? | **Unknown** — no restored database exists. | blocked |
| 2 | Published or unpublished? | **Not published.** Not among the 103 published products, not in the sitemap, and `GET /api/products/<slug>` fails while a published slug and a nonexistent slug both behave as the code dictates (the route 404s anything `status != 'published'` or `deleted_at` set). | verified |
| 3 | Soft-deleted or deleted? | **Unknown at row level.** `product_deletions` has 0 rows, so it was not deleted through the ordinary delete path; `purged_products` holds 972 rows of a different population and the authorized ledger does not include it. Whether its row was later purged cannot be seen from outside. | blocked |
| 4 | Valid product images? | **Original files exist and are intact** in the repository build: `angle.jpg` 194,792 B, `side.jpg` 180,949 B, `ports.jpg` 291,041 B, `front-500.jpg` 23,926 B — each a well-formed JPEG (SOI + EOI), unchanged since the base commit. Whether the *live* row still references them needs the snapshot. | files verified |
| 5 | Valid worldwide destination? | **Historically yes** — `https://www.amazon.com/dp/B0CRY1MG68` with a tag this document deliberately omits. Current value unknown. | historical |
| 6 | Valid India destination? | **Historically empty** (`india_affiliate_url: ""`). Current value unknown. | historical |
| 7 | Deletion or modification history? | **Unknown.** `activity_logs` has 10,490 rows; reading them needs the database. | blocked |

**No inference is drawn from search.** Keyword queries were treated as unreliable because this endpoint deliberately falls back to fuzzy results — `search=muji` returned women's dresses, which is proof the search response is not evidence of absence. The conclusions above rest on exact-slug behaviour, the published inventory and the sitemap, not on search.

**The one thing that must not be lost:** the purge preserved Kenhao by design and the resulting count was `products: 1`. The most likely current state is therefore *present but unpublished or archived*, which is legitimate editable content. But "most likely" is not "verified", and this product is the only fully owner-authored row in the catalogue. It must be confirmed from the snapshot before any product surface is rebuilt.

## 5. Media and assets

| Scope | Status |
| --- | --- |
| Repository-bundled product originals (22 entries incl. Kenhao's 4) | **Inventoried and verified** as intact JPEG/WebP files |
| Repository-bundled category imagery | present, one directory per department, with an `aly…` naming series |
| Production media store (3,288 `media` rows) | **Not inventoried.** Requires the media directory or a DB copy; `/api/uploads/…` paths cannot be listed publicly |
| Missing image references | **Not determinable.** The application's own `missingCount=0` over 1413 checks is not accepted; the public observation shows every published product has a plausible `/api/uploads/…` path, but that is a path string, not a file |
| Export process | `scripts/export-assets.py` (no symlinks, no overwrite, per-file SHA-256, refuses in-repo output) — tested, waiting for the directory |

Note for the design phase: the **bundled** originals are served from `/images/products/…`, while **live** rows point at `/api/uploads/…`. Both routes must keep working; neither may be rewritten to the other without a redirect and an asset check.

## 6. Missing records and assets — summary

- **20 dummy products:** intentionally purged, tombstoned, documented. Not missing.
- **Kenhao:** absent from every public surface; row-level status unverified; original images intact. **Open.**
- **51 of 52 records from the 2026-12-01 export:** no longer identifiable by slug; content survives for one under a new slug. No `redirects` rows exist, so any indexed URL from that period is dead. **Open, and a design-phase constraint about link identity.**
- **79 of 110 brands** publish nothing, including four featured ones (Aesop, Away, Bang & Olufsen, Le Creuset, Muji) described as "luxury"/"minimalist" — brand pages that existed on 2026-12-01 now show empty catalogues. **Open, product decision, not a code bug.**
- **Assets:** unknown volume until the media store is exported.

## 7. Definitive preservation status

**NOT VERIFIED.** What is verified is narrower and precise: the backup archive exists, is current, is internally consistent in size and part count, its manifest path matches what the application reports, 20 historical products were purged through a documented authorized action with tombstones, and the published catalogue is internally consistent (103 in API = 103 in sitemap).

What is **not** verified, and cannot be until a snapshot exists: the database's existence, integrity and content; the Kenhao row; every price, currency, destination and SEO field; the 3,288 media files; and any record outside the published projection.

## 8. Exit criteria for this phase

All three must pass on the same authorized snapshot before frontend integration begins:

1. `verify-backup-restore.py` exits 0: parts hash-match, gunzip succeeds, `integrity_check`/`foreign_key_check` clean, counts match the manifest.
2. Kenhao resolves in the restored rows with a known `status`/`deleted_at`, its images resolve against an exported media manifest, and its destinations are intact.
3. The restored published set equals the 103 public products, and the 2026-12-01 export comparison accounts for all 52 rows as present or tombstoned.

If criterion 1 cannot be met because no copy of the archive can be supplied, the honest fallback is a **host-side `VACUUM INTO` snapshot plus a `SELECT` export of `products`, `categories`, `brands`, `media`, `purged_products` and `product_deletions`** — smaller, still sufficient for criteria 2 and 3, and it never exposes credentials.

## 9. Safe staging preparation

Ready now, no production touch:

1. create `/srv/alaya-staging` (outside every deployment tree) and restore the snapshot there as `catalogue.db`;
2. copy the media store into `/srv/alaya-staging/uploads/images` and build its hash manifest with `export-assets.py`;
3. run `catalogue-baseline.py` to freeze the “before” record set;
4. run the three exit checks above;
5. only then branch for the frontend port, bound to `products`, `categories`, `brands`, `media` and the **row-level** destination fields.

Rollback for staging is deleting the staging directory; nothing outside it is modified.
