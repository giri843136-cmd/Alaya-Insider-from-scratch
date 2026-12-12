# Production preservation foundation — verification status and procedures

Status: **foundation tooling complete; production preservation NOT verified.** No production record was written, no deployment, no migration, no restart. This document records exactly what is verified, what is only self-reported, what remains blocked, and the procedures that will be used once host access is granted.

Date: 2026-12-09. Branch `arena/cc60ef82-alaya-insider-from-scratch`, base `02fa644aa1c3e3f5372e3edc1c37949ee64f0099`.

## 1. What is verified, and by whom

| Claim | Evidence | Strength |
| --- | --- | --- |
| A production instance is serving the reported build | `GET https://alayainsider.com/api/version` returned `sha`/source for `02fa644…` | Externally observed response. It is the app describing itself. |
| Production database backend is SQLite | Same endpoint reports `backend: sqlite`; `DB_BACKEND` is unset server-side, so the default `better-sqlite3` path is what serves traffic | **Application-reported, not independently inspected.** Consistent with code: `src/lib/db-path.ts` is the SQLite path and PostgreSQL is opt-in. Treated as verified enough to *plan* SQLite backup, not enough to declare preservation. |
| Database file is outside the deployment directory | `source: external` in the same payload | Application-reported. It matches the documented precedence in `src/lib/db-path.ts` (`DATABASE_PATH` → sibling `../alaya-data/alaya.db` → `./data/alaya.db`). |
| Uploaded media is on persistent storage | `media persistent: true` in the same payload | Application-reported; `src/lib/media-storage.ts` resolves `ALAYA_MEDIA_DIR` only when it is outside the deployment tree. |
| A private off-site bucket named `alaya-backups` exists and holds 60 objects in 20 dated prefixes (`db/<timestamp>-<hash>/`); newest prefix 2026-12-08T181510-0c7bd94d contains exactly three objects — `catalogue.db.gz.part-01` (2,559,649 B, gzip, ETag `4821bead…`), `catalogue-seed.json` (4,653,854 B) and `manifest.json` (1,524 B) — totalling 7,215,027 B | Read-only `SELECT` against Supabase `storage.buckets`/`storage.objects` (project `Alayainsider`); no object was downloaded, changed or deleted | Independently observed metadata: the archive is present, dated, gzip-complete for a single part and internally consistent in size. **It does not prove the bytes restore, that the manifest's hashes match, or that the database was taken at the reported point in time.** |
| An off-site backup was uploaded and restore-verified | `/api/version` reports one part of 2,559,649 bytes, `verified` at 18:15:12Z, manifest `db/2026-12-08T181510-0c7bd94d/manifest.json` — matching the object sizes observed independently | Application-reported verification, but the size and path now agree with an independent read of object metadata. Restorability is still unproven. |
| The public catalogue is 103 published products and every product URL is in the sitemap | `/api/products` (`total: 103`) and `/sitemap.xml`, 2026-12-09, read-only | Independently observed. Consistency between API and sitemap for all 103 is a genuine positive result. |
| Actual DB path and media path on the host | — | **Unverified.** The endpoint deliberately never returns paths. |
| Content of the production database | `/api/version` counts: 786 products (103 published), 453 categories, 110 brands, `product_images` 0, `affiliate_links` 0, `media` 3288; image check `checked=1413`, `missingCount=0` | Application-reported aggregate counts. Not a record-level baseline: no IDs, names, taxonomy, prices or links were observed. |
| The Drive prototype archive contains production products | Its own `PRESERVATION_REPORT.md` says 24 sample products, 15 departments, 22 categories, 4 demo retailers, no production DB | **Refuted.** It must never be used as a baseline. |

Consequences that must be stated plainly:

- **The database is SQLite, not PostgreSQL.** The Supabase project (`Alayainsider`, PostgreSQL 17, ACTIVE_HEALTHY) is a *storage and database service the account owns*; nothing observed shows the app's catalogue lives in it. Supabase is used here only as the off-site object store.
- `product_images` reporting 0 rows while `media` reports 3288 rows means image references are not where the preservation manifest previously assumed. The new baseline tool reads `product_images`, `media`, the products' `primary_image`/`thumbnail`/`gallery_images` JSON and category/brand image fields together, precisely because the reference location is now uncertain.
- Counts are not preservation. Until a byte-for-byte copy is restored and its rows are compared, every catalogue record, asset and SEO URL is **unverified**.
- The publicly visible image path is `/api/uploads/<file>`, while the application resolves the media directory to a persistent external root (`<persist>/uploads/images`). Both must be reconciled in the asset export: export the directory the running process uses, then verify that every public `/api/uploads/…` path maps to a file in it. A mismatch here would be a silent image loss that `/api/version`'s `missingCount=0` could not see.

## 2. Exact host metadata still required (no secrets)

The operator must provide these, from the host that serves `alayainsider.com`, with values of tokens redacted. Each line prints a path or a boolean, never a credential:

```sh
# 1. Which database file the process actually opened, and its size/mtime
# print only the resolved file path, then its metadata
node -e 'console.log(require("./src/lib/db-path").resolveDbLocation().path)' | xargs ls -l
# 2. Is the database outside the deployment directory?   expect: yes
readlink -f "${DATABASE_PATH:-../alaya-data/alaya.db}"
# 3. Media directory actually in use, and file count/bytes
ls -ld "${ALAYA_MEDIA_DIR:-../alaya-data/uploads/images}"
find "${ALAYA_MEDIA_DIR:-../alaya-data/uploads/images}" -type f | wc -l
du -sb "${ALAYA_MEDIA_DIR:-../alaya-data/uploads/images}"
# 4. Names (not values) of environment variables that are set
env | cut -d= -f1 | grep -E '^(DATABASE_PATH|ALAYA_MEDIA_DIR|ALAYA_BACKUP|SUPABASE|NEXT_PUBLIC_SUPABASE)' | sort
# 5. Confirm the running build and backend without exposing paths
curl -fsS https://alayainsider.com/api/version | head -c 2000
```

Also required: confirmation of which Hostinger plan/host directory holds the deployment, and whether the host provides filesystem snapshots. `docs/SNAPSHOT-ENABLEMENT-2026-11-27.md` and `docs/DB-PERSISTENCE-RUNBOOK-2026-11-27.md` describe historical arrangements; they are **not** evidence of the current one and some steps there restart the app.

**One authorized read is enough to unblock the rest:** a restore-verified off-site object (or a host-side consistent copy) delivered to a private location outside this repository. With that, everything in §4 runs offline.

## 3. Secure backup and export procedure (approved steps, not yet executed)

Rules: run everything as the host user; keep copies outside the application working directory and outside this checkout; never paste credentials or paths into chat or Git; never run these against the live directory non-atomically.

### 3.1 Consistent database backup (SQLite, live database)

`VACUUM INTO` is SQLite's own consistent snapshot and is safe against a live WAL database. It only reads.

```sh
mkdir -p /srv/alaya-preservation/2026-12-09 && chmod 700 /srv/alaya-preservation/2026-12-09
sqlite3 -readonly "$DATABASE_PATH_AS_CONFIRMED_IN_SECTION_2" \
  "VACUUM INTO '/srv/alaya-preservation/2026-12-09/catalogue.db'"
sqlite3 /srv/alaya-preservation/2026-12-09/catalogue.db 'PRAGMA integrity_check;'   # expect: ok
sha256sum /srv/alaya-preservation/2026-12-09/catalogue.db
```

The same result can be produced offline from that copy, without touching production, with the repository tool — it refuses to overwrite, refuses destinations inside this checkout, and integrity-checks the copy:

```sh
python3 scripts/catalogue-preservation.py backup /srv/alaya-preservation/2026-12-09/catalogue.db /srv/alaya-preservation/2026-12-09/catalogue-si.db
```

If the operator prefers the application's own path: the off-site job already uses `VACUUM INTO` + gzip + 32 MiB parts + a SHA-256 manifest (`docs/OFFSITE-BACKUP.md`). Its restore instructions are correct, but its statement that images are "files in `public/images` and `uploads/`" predates the persistent-media change and must not be relied on for asset location.

### 3.2 Original uploads and image assets

Copy, never move; from a quiesced moment or an immutable snapshot:

```sh
rsync -a --no-links --numeric-ids "$MEDIA_DIR_CONFIRMED_IN_SECTION_2/" /srv/alaya-preservation/2026-12-09/uploads/
```

Then build a verified, hash-per-file manifest with the repository tool. It refuses symlinks, refuses a destination inside the repository or inside the source, never overwrites, and verifies the source did not change mid-copy:

```sh
python3 scripts/export-assets.py export "$MEDIA_DIR_CONFIRMED_IN_SECTION_2" /srv/alaya-preservation/2026-12-09/asset-export
python3 scripts/export-assets.py verify /srv/alaya-preservation/2026-12-09/asset-export
```

Also inventory the original retailer/brand image sources still referenced by `primary_image`, `gallery_images`, `media.url` and category/brand image fields; §4's `asset-references.csv` lists every reference and classifies it as `present`, `missing`, `remote` or `unchecked-no-index`.

### 3.3 Separation from the application

Every artefact above lives in `/srv/alaya-preservation/…`, not in `/home/*/domains/alayainsider.com/…`, not in this checkout, and not in `data/` or `uploads/`. `.gitignore` already excludes `*.tar.gz`, `*.bak` and generated artefacts; the tools additionally refuse in-repository output as a code-level guard. A second, off-host copy of the backup and manifest belongs in the private `alaya-backups` bucket or an equivalent private store — never public.

### 3.4 Restore test (required before any acceptance claim)

Restore into an isolated temporary directory on a non-serving machine, open the restored file read-only, and confirm the integrity check plus row counts before comparing. A backup that has never been restored is a hypothesis, not a backup.

## 4. Baseline, comparison and reports (offline, on the authorized copy)

```sh
# 1. record-level baseline + asset reconciliation, from the private copy
python3 scripts/catalogue-baseline.py /srv/alaya-preservation/2026-12-09/catalogue-si.db \
  /srv/alaya-preservation/2026-12-09/baseline \
  --asset-manifest /srv/alaya-preservation/2026-12-09/asset-export/manifest.json

# 2. privacy-conscious row hashes for the before/after gate
python3 scripts/catalogue-preservation.py snapshot /srv/alaya-preservation/2026-12-09/catalogue-si.db \
  /srv/alaya-preservation/2026-12-09/before.json
# after the redesign is built and approved, on a later copy:
python3 scripts/catalogue-preservation.py snapshot /srv/alaya-preservation/2026-12-09/catalogue-after.db \
  /srv/alaya-preservation/2026-12-09/after.json
python3 scripts/catalogue-preservation.py compare /srv/alaya-preservation/2026-12-09/before.json \
  /srv/alaya-preservation/2026-12-09/after.json
```

`catalogue-baseline.py` writes (all private, none committed):

| File | Contents |
| --- | --- |
| `products.csv` | One row per product: id, name, slug, brand id/name, category and subcategory ids, resolved `category_path` and `subcategory_path`, sku, status, current/previous price and currency, gallery-image count, specification count, retailer/network/store labels, global and India destination **origins and paths with query strings stripped**, SEO title/description/canonical/focus keyword/schema type, flags, timestamps |
| `categories.csv` | id, name, slug, parent_id, resolved `hierarchy_path`, image, nav/featured flags, SEO |
| `brands.csv` | id, name, slug, logo, website, SEO |
| `product_images.csv`, `media.csv` | image table rows and the media library, exactly as stored |
| `affiliate_links.csv` | normalised links with destination stripped of query strings |
| `seo_metadata.csv` | page-level SEO overrides |
| `asset-references.csv` | every asset reference with `present` / `missing` / `remote` / `unchecked-no-index` and the path used for the check |
| `baseline-summary.json` | per-table row counts and columns, products by status, asset status counts, the missing list, and a SHA-256 of every CSV plus the source database |

Deliberate privacy decisions: affiliate query strings (`tag`, `utm_*`, tracking ids) are removed, so the baseline shows *where* traffic is sent without copying tracking credentials; full row payloads stay in the private database copy. Neither artefact is safe to publish.

## 5. Comparison against the historical preservation report

The only preservation report available from Drive is the Vite prototype's: 24 sample products, 15 departments, 22 categories, 4 demo retailers, explicitly "no production database". Comparing production against it would be meaningless and would invite importing demo rows. **It is excluded from the comparison, by design.**

A genuine historical production observation does exist in the repository: `docs/production-baseline-2026-11-27/live-products.json`, captured 2026-11-27 from the public read-only product API at served SHA `2642d48…`, listing the 21 product slugs that were live then, and singling out `kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a` as the only fully owner-authored row. `scripts/compare-historical-baseline.py` compares a snapshot's `products.csv` against it and fails on missing, unpublished, changed or duplicated historical slugs; every other row is counted as **unverified**, never as preserved.

### 5.1 Read-only public observation, 2026-12-09

Independent observation of what production currently publishes (public endpoints only, no authentication, no click on any retailer or affiliate URL, no state changed). Method available as `scripts/public-observation.py`; the ad-hoc capture used for this report is kept outside the repository.

| Observed | Value |
| --- | --- |
| Published products served by `/api/products` | 103 (matches the endpoint's own `total: 103`, `totalPages: 2` at `limit=100`) |
| Product URLs in `/sitemap.xml` | 103 |
| Slugs in the sitemap but not in the API, or the reverse | none |
| Category URLs in the sitemap | 11 (Fashion + 9 Fashion subpages + `category/fashion` root pair) |
| Brand URLs in the sitemap | 30 |
| Journal URLs | 3 |
| Brands appearing on published products | 25 |
| Product image locations | `/api/uploads/drive-*.webp` and `/api/uploads/supplier-*.jpg` — i.e. served from the media store under `/api/uploads/`, not `/images/` or `/uploads/images/` |
| Products with a public Amazon India field / Amazon US field | see `public-observation.json` (fields are allow-listed booleans; no URL is copied) |

**Finding that must be reviewed before any redesign work: none of the 21 slugs in the 2026-11-27 production baseline appears in the current public catalogue.** Not one of the 21 — including the genuine, owner-authored `kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a` — is in the 103 published rows or in the sitemap, and a direct request for the Kenhao product page returned an error while keyword queries for `kenhao`, `aesop` and `Bang & Olufsen` returned no matching row (the search endpoint falls back to fuzzy results, so it is **not** usable as proof of absence on its own).

Possible explanations, in the order they must be checked against a snapshot:

1. the owner-approved dummy cleanup (`docs/AUTHORIZED-DUMMY-CLEANUP.md`) permanently removed the 20 dummy rows with tombstones — expected and legitimate;
2. the 20 dummy rows could also have been left unpublished rather than purged — also acceptable;
3. **Kenhao disappearing is not explained by that cleanup**, which explicitly preserved it. It may have been unpublished, archived, replaced by a re-imported row with a different slug, or lost. **This is a potential preservation loss and must be resolved before the redesign replaces any product surface.**

The database rows, tombstones (`product_deletions`, `purged_products`), media files and SEO metadata for these slugs can only be checked in the authorized snapshot: the public API's allow-list hides status, price, retailers and links. Until then the status of all 21 historical products is **absent from the public catalogue, unverified in the database**.

## 6. Deliverables — honest status

| Requested deliverable | Status |
| --- | --- |
| Verified production database type | SQLite, application-reported and consistent with code; not independently inspected. **Partially verified.** |
| Backup procedure | Written and tool-enforced (§3). Not executed against production. |
| Database backup verification report | **Not possible yet** — no backup bytes have been accessed; the app's self-reported verification is recorded but not accepted as independent. |
| Original upload inventory | Tooling ready and tested; **inventory not produced** (media path and host access unavailable). Object-store metadata confirms a 3,288-row `media` claim is plausible but says nothing about the files themselves. |
| Product preservation comparison | **Partially possible and partly done.** Publicly: the 21 historical slugs are all absent from the current 103-product public catalogue (§5.1) — a finding requiring review, not a pass. Record-level: not produced; requires the authorized snapshot. Tools are ready. |
| Missing asset report | Tooling ready; **not produced**. Production self-reports `missingCount=0` for 1413 checked images, which does not establish that the original assets are complete or unaltered. Public observation does show every published product carries a `/api/uploads/…` image path, which narrows the check to one directory. |
| Before-and-after catalogue baseline | **Before baseline pending snapshot.** After baseline only exists once the redesign is built; the comparison gate is in place. |
| Staging preparation plan | §7. |

Nothing here may be described as "preservation verified". The gate remains **closed** until a restored production snapshot has been baseline-compared with the redesign output and the historical 21-slug baseline reconciled.

## 6.1 Next phase — integrating the approved Design Arena frontend (prepared, not started)

No redesign code has been written. The integration below is the *prepared* shape, deliberately additive and bound to real records.

**Surface mapping (prototype element → existing implementation):**

| Approved design element | Must be driven by | Existing code to reuse |
| --- | --- | --- |
| Editorial hero with search | Curated `hero_slides`/`homepage_sections` + real search endpoint | `src/app/page.tsx`, `src/components/…`, `src/app/api/search` |
| Department strip / mega-nav | Real `categories` hierarchy (`parent_id`, `show_in_nav`) | `getFilterFacets`, `/api/categories` |
| Product cards | `products` published rows + `media`/`primary_image` | `products-page-data.ts`, `public-product.ts` |
| Product detail layout | Full row incl. specifications, gallery, global/India destinations | `src/app/product/[slug]`, `structured-data.ts` |
| Brand/collection rails | `brands`, `collections`, `collection_products` | existing collection routes |
| Journal module | `articles` + `article_categories` | existing journal routes |
| Search | current search/fuzzy libs | `src/lib/search-*` |

**Hard rules carried forward:** no sample catalogue or demo rows from the prototype; no generated replacement product imagery; no invented prices, retailers, brands, affiliate URLs or taxonomy; keep every existing slug and canonical URL byte-identical; both destination links preserved verbatim (never rebranded to one retailer); components read from the database, with the design expressed in layout/typography/colour only.

**Sequencing once the snapshot lands:** staging restore → baseline capture → design port on a branch → staging verification (row compare + historical 21-slug reconciliation + asset manifest compare + sitemap/redirect check + functional and mobile checks) → approval → deployment discussion with rollback.

## 7. Staging preparation plan (no production change)

1. **Isolated staging data.** Restore the authorized snapshot into staging as a *copy* (`catalogue.db` + media directory) on a separate host/directory; never point staging at production, never let staging write to the production database, media path or bucket. Keep the production backup bucket read-only for staging needs.
2. **Record the baseline in staging.** Run §4 immediately after restore and archive `baseline/` with its `baseline-summary.json` hashes. This is the "before".
3. **Design integration, dynamically bound.** Port the approved Design Arena presentation into the existing App Router pages and database-backed components — homepage sections, category navigation, product cards, search — reading from `products`, `categories`, `brands`, `media` and the existing global/India destination fields. No hardcoded product lists, no fabricated prices, retailers, brands or affiliate URLs, no generated replacement imagery, no invented taxonomy. Where a prototype element has no production equivalent (e.g. a curated editorial module with no rows), omit it or label it a labelled placeholder rather than inventing content.
4. **Preserved surface checklist per page.** Existing product IDs and slugs, canonical URLs, metadata, taxonomy labels and hierarchy, prices/currencies, both destination links, category↔product relationships, and image paths must be identical before and after. Differences are bugs, not design decisions.
5. **Verification in staging.** `catalogue-preservation.py compare` on before/after copies, plus `catalogue-baseline.py` on the after copy with the media manifest, plus the historical 21-slug reconciliation, plus sitemap/redirect checks for every slug, plus functional checks of search, product pages, destination clicks in dry-run mode and admin read screens. Type-check, build, full test suite, and desktop/mobile visual QA.
6. **Review gate.** Publish the diff summary (added/removed/changed counts per table, missing assets, changed URLs) for approval. Only then discuss deployment, with a documented rollback (restore the pre-change copy and the previous release) and a post-deploy preservation comparison.

## 8. Tooling added in this phase

| File | Purpose | Tests |
| --- | --- | --- |
| `scripts/catalogue-preservation.py` | Offline SQLite consistent backup, hashed row manifest, before/after comparison; refuses destinations inside the checkout | `tests/test_catalogue_preservation.py` (5) |
| `scripts/export-assets.py` | Non-following, no-overwrite asset export with per-file SHA-256 manifest and verification; refuses symlinks, mid-copy changes and in-repo destinations | `tests/test_export_assets.py` (4) |
| `scripts/catalogue-baseline.py` | Record-level catalogue and asset baseline (products, hierarchy, prices, retailers, query-stripped destinations, media, SEO) with missing-asset classification; resolves `/api/uploads/`, `/uploads/images/` and `/images/` against the media store root | `tests/test_catalogue_baseline.py` (4) |
| `scripts/compare-historical-baseline.py` | Compares a snapshot baseline with the 2026-11-27 historical production observation; fails on missing/unpublished/changed/duplicate historical slugs, counts everything else as unverified | `tests/test_compare_historical.py` (4) |
| `scripts/public-observation.py` | Read-only capture of the public catalogue and sitemap with provenance and explicit limits; never authenticates or follows retailer links | exercised manually (§5.1) |

All 17 fixture tests pass offline (`python3 -m unittest discover -s tests -p 'test_*.py'`). They exercise synthetic data only; no production database, asset or bucket was read or written by the tests.

Environment note: this sandbox's direct HTTPS clients are blocked for `alayainsider.com` (TLS closed at handshake), so `scripts/public-observation.py` could not be run from here; the 2026-12-09 observation was made with the agent's page-fetch tool instead, and the script is provided for an operator environment that has network egress. Nothing in the script writes to production.

## 9. Standing non-negotiables for the next phase

- No production record may be created, edited, renamed, merged or deleted by this work; no reset, re-seed, migrate or redeploy.
- No development or staging process may point at the production database, media directory or backup bucket for writes.
- No credential, token, key or affiliate parameter may appear in Git, logs, reports or chat.
- Preservation is declared only after an authorized snapshot is restored and compared. Public counts, plausible-looking sitemaps and the application's own backup verification are evidence, not proof.
- The prototype archive is design reference only; it is never a data source.
