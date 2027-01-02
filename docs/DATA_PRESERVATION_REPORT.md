# ALAYA INSIDER — Data Preservation & Recovery Verification Report

## 2026-12-26 · Catalogue photo matching

No database mutation, uploaded shopper data or supplier image bytes in this change. Existing photo sync remains active.


## 2026-12-26 · Garment fit and catalogue review

No schema or catalogue writes. Existing photo checks and fitted file priority retained. No new supplier photos stored in the repository.


## 2026-12-26 · Default 3D outfit viewer

No schema or catalogue changes. The read-only looks response includes fitted availability for the selected look options.


## 2026-12-26 · Browser fabric sampling

Browser sampling runs in memory only. No image is uploaded and no CSP or supplier permissions changed.


## 2026-12-26 · Generated garment previews

GET /api/looks/fabric reads published products and resolves approved media by slug. No original files or catalogue rows are changed. The process cache is bounded and expires.


## 2026-12-26 · Discovery schedule recovery

No product migration or deletion. Existing bulk_jobs JSON stores the lease and recovery timestamps. The catalogue photo worker reuses idempotent descriptor writes.


## 2026-12-26 · Compact supplier lookup

Read-only lookup with no schema change. The shared index stores no photo bytes or full URLs.


## 2026-12-26 · Catalogue continuity

No row, source URL or media rewrite. Published supplier links only, same permitted host and exact item ID. Catalogue revision invalidates the transient lookup.


## 2026-12-26 · Discovery and Bordeaux R5

The optional 3D study uses the current selection and checks fitted inventory. Amazon India reconciliation now uses affiliate URLs like the price refresher. The regression fixture uses in-memory SQLite.
Tests use disposable SQLite. No production migration or catalogue rewrite. Existing job state carries the retry time.


## 25 December 2026 | Supplier photo indexing after 9d8fc71

Only discovery_cache and discovery_supplier_retry receive supplier indexing writes. Product rows and original images remain untouched. Credentials are sent only to the fixed site endpoint.

## 25 December 2026 | Integrated wardrobe · 1f1b684

Verification used isolated SQLite files. No production imports, deletes or edits were issued by the test scripts. In production the automatic worker writes the local vector cache and discovery_photo_sync status table. It leaves product records and original photos intact. Keep backups of the persistent fitting directory separately from the database.

## 25 December 2026 | Catalogue fitting · fdcf9a7

Read-only catalogue integration. No migration, production writes or reseeding. Browser checks used a disposable SQLite catalogue and temporary fixture assets excluded from the release.

## 24 December 2026 | Maison Edit · bf5d329

No schema, migrations, seeding, administrator operations, backups, real prices or affiliate routing changed. The public version endpoint reported 57,636 products and a healthy external store on b572ecd before release. Local server tests used a temporary database. Sample selections stay in page memory.

## 24 December 2026 | Atelier photographs · 08ae8ef · PR #438

Presentation, tests and local WebP references only. The production database, original supplier images, retailer destinations, saved outfit format and market logic are unchanged. Local checks used disposable SQLite data.

## 24 December 2026 | Occasion-mapped model photos from 618d18e

Read-only preview code. No schema change, migration, catalogue write, import or publish. No media assets, uploads, affiliate destinations, saved looks or account data were changed; the model pipeline renders the owner's own four in-repo photos (`public/models/{casual,kurta,navy-dress,saree}.webp`) and reads only local accessory images — it never fetches external URLs, never writes, never touches disk beyond the in-process cache. The multi-angle turnaround (`image-5.png`) was never copied into `public/`; it stays in `/tmp` and is unwired.

## 24 December 2026 | Photoreal model image from 636eaa3

Read-only preview code. No schema change, migration, catalogue write, import or publish. No media assets, uploads, affiliate destinations, saved looks or account data were changed; the photo pipeline renders the owner's own photo from `public/models/casual.webp` (kept in-repo, one static asset) and reads only local accessory images — it never fetches external URLs, never writes, never touches disk beyond the in-process cache. Test-only scratch files (fixtures) were written and deleted inside one probe run (`src/lib/__tests__/__probe__.test.ts`, removed); no leftovers (verified by `git status` before commit). The casual photo is an in-repo static asset, not a scratch write. Preview data is derived per-request from published, non-deleted fashion rows exactly as the existing looks engine already does.

## 24 December 2026 | Image-intelligence outfit completion from 0e4461b

Read-only preview code. No schema change, migration, catalogue write, import or publish. No media assets, uploads, affiliate destinations, saved looks or account data were changed; the model pipeline reads only local `public/` files and never fetches external URLs. Test-only scratch files (`public/__cutout-test-tmp.png`, `public/__route-cutout-test-tmp.png`) are written and deleted inside each test run; no leftovers (verified by `git status` before commit). The cutout cache is in-process per server instance and never touches disk. Preview data is derived per-request from published, non-deleted fashion rows exactly as the existing looks engine already does — no new persisted state.

## 24 December 2026 | Outfit announcements from 043c456

Only presentation and test logic changed in this follow-up. No catalogue writes, assets, credentials, saved look format changes or migrations.

## 24 December 2026 | Alaya wardrobe from 1c476bb

Read public catalogue and sitemap responses and tested against a temporary local SQLite database. No schema, production data, original uploads, affiliate destinations, backup settings or credentials were changed. The derived GLB has a new filename. The existing showroom storage key remains in use.

## 24 December 2026 | Complete saved outfits from e727113

No migrations, inventory changes, imports or edits to merchant destinations. The transfer format and local storage key remain unchanged. Existing valid saved outfits require no conversion.

## 23 December 2026 | Wardrobe and 3D styling from 5e34bbf

No schema changes, imports, inventory writes, affiliate destination changes or media replacements. Preferences use local browser lists. Transfer is a user-selected snapshot of public slugs and occasion in a URL fragment. Anyone receiving the link can view those combinations. The browser checks current public display details before import.

## 23 December 2026 | Catalogue outfits from 41eebfc

Read-only catalogue queries. No schema change, media write, import, partner URL rewrite or new credential. QA uses disposable local SQLite databases, placeholder retailer URLs and local image substitutes. Browser saves use alaya.looks.v1 with a maximum of 40 combinations. Only public slugs and the occasion go into shared links.

## 23 December 2026 | Shopping and search follow-up from f6293c7

No catalogue migrations, product deletions, new imports, price updates, file replacements or shopping link changes. Original canonical fields stay intact. Settings > Product search visibility can restore the supplier preference. Never publish unverified drafts to fill sparse departments.

## 23 December 2026 | Catalogue and showroom from aef40e6

The SQLite repair transaction records original category IDs before changes in catalogue_repairs_dec23. Only reviewed slug and source category pairs are eligible. restoreCategories reverses matching assignments while preserving subsequent editorial changes. No product deletion, media replacement, price or affiliate edits.

## 23 December 2026 | Live verification of 11a7440

Before and after #425, the public catalogue returned 56,954 products, the deployment endpoint reported 57,636 total records and all sampled affiliate hrefs were unchanged. Follow-up is also display-only.

## 23 December 2026 | Shopping flow from decfbed

Live checks used public pages only. All database writes for testing used temporary SQLite fixtures. No production catalogue, affiliate URL, schema, credentials or media changes.

## 22 December 2026 | Studio storefront from 89a8b8c

Static assets, presentation and read-only catalogue filtering only. Local testing used isolated synthetic SQLite fixtures. No import, production record edits, media replacements or affiliate destination changes.

## 22 December 2026 | Outfit Atelier product matching

9b2d552 verified on both hostnames with 57,636 records, healthy media and a verified backup status. Atelier filtering is read-only. No records, assets, tracking settings or affiliate URLs changed.

## 22 December 2026 | 3D showroom from 0548ac5

No catalogue imports, database changes, affiliate edits, or overwritten uploads. The original prototype is unchanged. The scene models and their colours are illustrations. No prototype product entries, prices or links are published.

## 22 December 2026 | Shopper fixes from b7bacbbb

No schema, product data, media, affiliate targets or stored list keys changed. Fixtures run in disposable SQLite. The public sitemap check used read-only requests. Browser storage failures fall back to page memory with a warning.

## 22 December 2026 | PR #419 verified live at fff340a4

After release both domains reported 57,636 database products, catalogue revision 1012, persistent external SQLite, a successful media check and verified backup status. The application reported backup verification on 22 December at 06:27 UTC. No database, upload or provider edits were part of PR #419.

The uncompressed Fashion page fell from 405,825,450 to 282,904 bytes. Pages 1, 2 and 2,265 had 24, 24 and 13 distinct product links respectively with matching structured data. Page 2,266 returned 404.

## 22 December 2026 | Category pagination on a review branch

The audit used public category HTML and both sitemaps. The test used a new SQLite database in memory. No production database, uploaded file, private backup, marketplace record or credential was written. There was no backup restore or host verification in this run.

Branch `alaya/category-pages-20261222` is based on `d3e983c4`. Implementation `0d10e138` and test `9f2079b6` are separate from main. The isolated `node testing/category-pagination-render.cjs` check passed on Node 22.22.0. No production release or complete application test is claimed.

**Branch:** `docs/r24-4855f79-live-verified-2026-12-20` (based cleanly on `origin/main` `4855f79d`)
**Date:** 2026-12-20

---

## 1. Authoritative Local Paths & Phase-1 Preservation Baseline

- **Phase-1 Preservation Inventory (`docs/PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md`):** Present and preserved verbatim from `origin/main` (`9fe029be`). Note that Supabase `anon`/`authenticated` privilege revocation (`ALY-011`) and Supabase Auth `site_url` / allow-list updates (`ALY-012`) are recorded and verified therein. Supabase holds 51 sample catalog rows and backup object metadata, but **is not the authoritative live production catalogue**.
- **Database Resolution (`src/lib/db-path.ts` & `src/lib/db.ts`):** When `DATABASE_PATH` is unset, production resolves outside the deploy bundle (`../persistent-data/alaya.db` on Hostinger or persistent root) to survive deploys; local verification uses isolated temporary databases under `os.tmpdir()`.
- **Media Storage (`src/lib/media-storage.ts` & `src/app/api/uploads/[filename]/route.ts`):** Enforces persistent storage containment and path traversal rejection (`400`/`404`); `DELETE /api/media` returns `409 Conflict` for referenced `in_use` assets unless `force: true` is confirmed.
- **Seed Snapshot (`src/lib/persisted-seed.ts`):** `queueSeedRefresh()` debounces (`clearTimeout` + 3s quiet window) catalogue snapshot exports without mid-import memory spikes (`src/lib/__tests__/import-leak.guard.test.ts`).

---

## 2. Production Assets Remaining Blocked (`BLOCKED BY EXTERNAL RESOURCE`)

| Asset / System | Current State | Status |
|---|---|---|
| Hostinger live SQLite DB (`alaya.db`) snapshot | Absent in local workspace (`ALY-001`) | **BLOCKED BY EXTERNAL RESOURCE** |
| Hostinger `/uploads` binary assets inventory | Absent in local workspace (`ALY-002`) | **BLOCKED BY EXTERNAL RESOURCE** |
| Production `.env`, `AUTH_SECRET`, `CRON_SECRET` & affiliate API keys | Absent in local workspace (`ALY-003`) | **BLOCKED BY EXTERNAL RESOURCE** |
| Supabase `alaya-backups` live backup & restore (`ALY-001`, `ALY-013`) | `ALY-001`: Round-10 drill restored `db/2026-12-11T160509-be1924e9/` cleanly in `os.tmpdir()` (`3/3` parts SHA-256 + byte verified = `71,611,488` B gz -> `427,147,264` B SQLite, `integrityCheck: ok`, parity `57636`/`453`/`1231`, `0` dup slugs, temp bytes deleted). `ALY-013` Dec-20 renewal: `db/2026-12-20T060954-984253f3/manifest.json` (`3` db parts + `10` seed parts + `manifest.json` `4,358` B, `100,047,706` B, `57,636` products == live `57,636`) with `lastRun.ok: true` (`2026-12-20T06:09:54.871Z`) and `verification.verified: true` (`2026-12-20T06:11:16.605Z`, horizon `~2026-12-21T12:11:16Z`) on both apex & `www` | **COMPLETED AND VERIFIED** (`ALY-001` & `ALY-013` Dec-20 renewed) |
| Live product title mojibake cleanup (`U+FFFD`) | Dec-11 dry-run executed on `db/2026-12-11T160509-be1924e9/` (`totalAffected: 23`, `safeStripCount: 21`, `needsManualReviewCount: 2`, `appliedCount: 0`); fresh Dec-20 (`db/2026-12-20T060954-984253f3/`) dry-run locally blocked (`only .env.example`, no `SUPABASE|ALAYA|BACKUP` env vars in session); owner host `--apply` awaits execution under `ALAYA_SNAPSHOT_VERIFIED=1` (`ALY-015`) | **BLOCKED BY EXTERNAL RESOURCE** (Dec-11 dry-run complete; Dec-20 creds & host apply pending) |

No live production database, live media, or production deployment was mutated or fabricated.

---

## 3. Isolated Backup, Restore & 200k Preservation Verification (`os.tmpdir()`)

- **SQLite `VACUUM INTO` Corruption & Restore Test (`src/lib/__tests__/e2e-synthetic-catalogue.test.ts`):** Copied populated temporary SQLite DB via `VACUUM INTO`, corrupted target DB bytes, restored from backup, and verified read-only `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check` (`0` violations), and exact product row count parity.
- **200,000-Row CSV Safety (`scripts/bench-200k-csv.ts`):** Uninterrupted benchmark inserted `200,000` valid rows cleanly (`41` batched slices, `104,530 ms`), rejected `2` invalid rows without silent sibling loss, executed a `5,000`-row idempotent retry with `0` duplicate creations (`4,685 ms`), and streamed `200,000` CSV rows (`8.8 MiB`) in `797 ms` (`+0.1 MiB` RSS).

## 2026-12-26 | Shopping quality on 5b094c1

See [release scope and checks](SHOPPING-QUALITY-DEC26.md).


## Insider Letter · 2026-12-31 · PR #489

The application creates insider_delivery if missing and keeps existing newsletter rows. No historical list is automatically enrolled. Local mail tests used in-memory SQLite.

## Product discovery · 2027-01-01 · base 752fadd

No database, product, image or affiliate record writes in the shopping changes. The live backup monitor reported storage and egress quota restrictions.

Follow-up to 57cd982 (local build passed). Reproduced sandals for “power bank” on production. Added compound noun and accessory filtering in product-search-relevance, with 73 cross-department tests passing on isolated data. Targeted lint and type check passed. No catalogue writes. Live verification pending.

## Department discovery and feed safety · 2027-01-01 · base 043e622

Header and category pages distinguish empty departments and link to populated alternatives using the live index. The offline vCommission converter maps AJIO and Tata CLiQ to India drafts, checks link identity and rejects uncertain rows. Local checks passed TypeScript, scoped lint and 112 focused tests (15 skipped). Archived AJIO feed produced 92 draft candidates offline. No product imports or media changes. Recheck backup health before bulk changes.

## Search and outfit eligibility · 2027-01-01 · base b4d4973

Search cards receive the recorded availability and a positive outfit flag from the existing wardrobe lookup, bounded to 24 search results. Removed camera-bag fallback after fashion handbags surfaced for camera searches. Local TypeScript and targeted lint passed. 348 search, outfit and product-card tests passed in 27 suites, including sold-out and non-fashion exclusions. No migration or production catalogue changes. Verify a saree search and a non-fashion query after deployment.

## Bounded catalogue reads · 2027-01-01 · base 861c379

Source-only patch: SQLite ordinary newest catalogue pages select compact IDs before loading wide rows and retain the same count, ordering, page clamp and all product links. Brand slug/name filtering resolves matching brand IDs without the per-product count join; homepage reuses its category promotion index and existing clicked rail before querying a fallback. Synthetic 57,678-record medians: listing SQL 137.8 → 26.4 ms, brand count 61.6 → 22.6 ms; 200,000-record listing 387.6 → 96.0 ms. Equivalent rows/ordering and brand selection checked in isolated fixtures; no live speed or Core Web Vitals claim. No migration, product, offer, media or settings change. Exact-head CI and approved backup-gated deployment still required.

### 2027-01-01 | Reversible photo review on 861c379

Admin Analytics now includes PhotoHoldControls and the owner-only catalogue/photo-hold endpoint. The queue excludes usable gallery evidence. Preview the 25-item pilot and verify rollback before holding up to 41,160 conflicts. Only status and update time change on products. The SQLite ledger and separate private recovery file on the same persistent volume are not offsite backups. Preview all to find rollback batches. Edited timestamps and slugs are skipped. Three focused suites passed (11 tests), including failed file writes and stale plans. Release and live execution require separate verification.

### 2027-01-01 | Owner review for unresolved photo drafts on efbb992

PhotoHoldControls and the photo-restore route use photo-recycle.ts to preview verified holds in ranges of up to 1,000. Signed ranges are rechecked inside each transaction. Recycle records include tombstones, a private receipt and audit log. Only unchanged draft conflicts qualify. Standard recycle recovery is available for 90 days. No automatic move on deploy. TypeScript, targeted lint and 16 focused tests passed. Live use requires a separate owner action.

## Storefront presentation | 2027-01-02 | 60309348e81c

UI-only change. Local verification used disposable SQLite data in /tmp. No migrations, production data writes or upload changes.
