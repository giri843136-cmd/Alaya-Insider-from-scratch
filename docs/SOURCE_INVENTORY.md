# ALAYA INSIDER — First-Party Source File Inventory

## 2026-12-26 · Catalogue photo matching

Base 22755bd. Added src/lib/discovery/atelier-photos.ts and updated discovery search, vector index and auto-sync tests.


## 2026-12-26 · Garment fit and catalogue review

Base b1b6a5d. Added src/components/looks/footwear.ts and src/lib/dress-profile.ts. Updated outfit rendering, catalogue search, fabric endpoint and tests.


## 2026-12-26 · Default 3D outfit viewer

LookBoard, LiveReference, FittedView, OutfitPreview, Looks styles, public looks and product routes, looks API and catalogue preview regression tests.


## 2026-12-26 · Browser fabric sampling

Fabric GET response headers, textile material client and swatch route regression test.


## 2026-12-26 · Generated garment previews

New tailor.ts and textile.ts in components/looks, lib/fabric-sample.ts, api/looks/fabric and associated regression tests.


## 2026-12-26 · Discovery schedule recovery

Discovery workflow, catalogue photo script, bulk job helpers, vector index, backfill runner, init, recovery timer, admin response and tests.


## 2026-12-26 · Compact supplier lookup

Based on 338b3a3. Updated supplier-photo-lookup.ts, vector-index.ts and the catalogue auto-sync regression fixture.


## 2026-12-26 · Catalogue continuity

Based on 0d39a03. Changed supplier photo lookup, index readers, ranking, outfit backend, product gallery and R5 controls.


## 2026-12-26 · Discovery and Bordeaux R5

The optional 3D study uses the current selection and checks fitted inventory. Amazon India reconciliation now uses affiliate URLs like the price refresher. The regression fixture uses in-memory SQLite.
Based on 3a79d31. Updated Discovery admin, API, provider, vector index, backfill runner, guards, FittedView and Bordeaux assets. R5 Pro is losslessly gzipped.


## 25 December 2026 | Supplier photo indexing after 9d8fc71

scripts/catalogue-photos.mjs, .github/workflows/catalogue-photos.yml, src/app/api/cron/catalogue-photos/route.ts and src/lib/discovery/supplier-index.ts implement the scheduled supplier pass.

## 25 December 2026 | Integrated wardrobe · 1f1b684

public/studio/bordeaux holds the supplied Lite and Pro assets. src/components/looks/style-forms.ts builds illustrative accessories. src/lib/atelier-assets.ts and src/app/api/looks/asset/route.ts resolve and serve fitted files. src/lib/catalogue-photo.ts selects verified photo addresses. src/lib/discovery/photo-sync.ts handles indexing and retries. See src/lib/__tests__/catalogue-auto-sync.test.ts for regression cases.

## 25 December 2026 | Catalogue fitting · fdcf9a7

See docs/FITTED_WARDROBE.md for asset naming. LiveReference, FittedView and FashionSearch are in src/components/looks. src/lib/fitted-outfit.ts resolves selected GLBs. No new body or product geometry is bundled.

## 24 December 2026 | Maison Edit · bf5d329

The standalone route and template are in src/app/(public)/looks/maison-edit. Public assets in public/studio/maison include nine 1000 × 1506 WebP model images, the product sheet, fitting room and five fonts. Eight original PNG masks are embedded in the template. The controls simulate depth and room previews. No camera access, body measurement or new model generation is involved.

## 24 December 2026 | Atelier photographs · 08ae8ef · PR #438

The src/components/showroom/catalogue-photos.ts registry maps AI style references in public/studio/looks, the existing menswear portrait and department stills. ReferencePhoto.tsx is shared with LookBoard.tsx. The storefront no longer imports the interactive viewer.

## 24 December 2026 | Occasion-mapped model photos from 618d18e

Base `618d18e`. New first-party files since `636eaa3`: `public/models/kurta.webp`, `public/models/navy-dress.webp`, `public/models/saree.webp` (owner's own model photos, 800×1200 2:3, in-repo), and the occasion-mapped rigs inside `src/lib/photo-rig.ts` (`PHOTO_RIGS`, per-occasion region geometry + clip paths). Modified: `LookModel.tsx` (occasion prop + per-rig photo/strap), `LookBoard.tsx` and `OutfitPreview.tsx` (pass the active occasion), `photo-rig.test.ts` (+10 occasion-mapped tests). No runtime dependency changes; no external downloads. The multi-angle turnaround is not shipped.

## 24 December 2026 | Photoreal model image from 636eaa3

Base `dfdd995` plus `636eaa3`. New first-party files: `public/models/casual.webp` (owner's casual model photo, 800×1200 2:3), `src/lib/photo-rig.ts` (photo-calibrated region geometry for the female model), `src/lib/__tests__/photo-rig.test.ts` (11 tests). Modified: `src/components/looks/LookModel.tsx` (female photo path + male mannequin fallback; deduped defs), `src/lib/model-rig.ts` (shared parameterized `buildRenderPlan` + exported `Region`), `src/components/looks/LookBoard.tsx` (disclosure text — illustrative model). The other owner photos (navy dress, teal saree, pink anarkali, multi-view) are NOT shipped — they await a second rig + occasion mapping; documenting them here so the inventory matches the tree. No runtime dependency changes. No external downloads; the model asset is in-repo.

## 24 December 2026 | Image-intelligence outfit completion from 0e4461b

Base `f975005` plus `0e4461b`. New first-party files: `src/lib/model-rig.ts`, `src/lib/image-cutout.ts`, `src/components/looks/LookModel.tsx`, `src/app/api/looks/cutout/route.ts`, `docs/MODEL-IMAGE-OUTFIT.md`, and three test suites (`model-rig.test.ts`, `image-cutout.test.ts`, `cutout-route.test.ts`). Modified: `src/app/api/looks/route.ts` (carries `anchor` + `male`), `src/components/looks/LookBoard.tsx` (Model image is the default preview), `src/components/looks/OutfitPreview.tsx` (model render on the product page), `src/components/looks/Looks.module.css` (model stage styles + `.tryOnModel`), `src/lib/__tests__/api-authorization.guard.test.ts` (written reason for the new public GET). No runtime dependency changes.

## 24 December 2026 | Outfit announcements from 043c456

The preview cut and description originate in src/lib/look-preview.ts, with fabric names supplied by Showroom.tsx and regression checks in garments.test.ts.

## 24 December 2026 | Alaya wardrobe from 1c476bb

The user-supplied Alaya-Studio.glb is the source for public/studio/alaya-v1.glb. It keeps the head, hair and limb geometry and omits the fixed camisole and shorts. This base is a component of the renderer. src/components/showroom/garments.js builds the dressed figure. src/lib/look-preview.ts, fitting.ts and wardrobe.ts resolve style cues. No new runtime dependency or external model host is required.

## 24 December 2026 | Complete saved outfits from e727113

Based on e72711374bd6633a1a3d517e9d3aecab648f2127, following the merge of the wardrobe upgrades in #430 and subsequent #431 through #433. Only the looks route, CSS, wardrobe, closet, outfit query and regression coverage change.

## 23 December 2026 | Wardrobe and 3D styling from 5e34bbf

Base 5e34bbf8eb4573a0bbfe0fe41308ed3ba35f8c57. Changed the looks board, saved library, homepage, showroom, wardrobe types and public look projection. Added the closet utilities, 3D styling adapter, device transfer, personal rail, room pick query, shelf and tests. No dependency changes.

## 23 December 2026 | Catalogue outfits from 41eebfc

Base 41eebfc2db87234bd808881f34c92552a07fa5af. Added the looks page, loading state and API, components/looks, wardrobe, outfits, shopping-markets and outfit tests. Updated the public route guard, sitemap, product and saved views, showroom and navigation, card actions and complements.

## 23 December 2026 | Shopping and search follow-up from f6293c7

The sample includes 15 published Tata CLiQ listings with matching product IDs. Nine of their canonical values carried a campaign parameter. The showroom uses existing studio portraits and procedural meshes. Listing images are visual references, not measurements or individual garment scans.

## 23 December 2026 | Catalogue and showroom from aef40e6

Added verified-categories, shop-filters, shopping-guides, complements, catalogue-health, ShoppingMetrics and isolated regression tests. Existing affiliate href resolution and saved comparison basket remain in use.

## 23 December 2026 | Live verification of 11a7440

Follow-up touches catalogue-selection, rail-product, shopper-copy, the product detail page and regression coverage. All source imports remain unchanged.

## 23 December 2026 | Shopping flow from decfbed

New storefront helpers in src/lib/catalogue-selection.ts and src/lib/shopper-copy.ts, with shopper-copy regression tests. Public audit baseline included 16 browse routes and 12 product routes. No retailer purchases or affiliate clicks.

## 22 December 2026 | Studio storefront from 89a8b8c

Owner reference showroom revision 6f1b082 supplied the cover, fifteen room images, two original model portraits, DM Sans and Newsreader fonts with licenses. Assets live in public/studio. Studio.tsx, editorial.css, couture.js and atelier-matches.ts implement the production integration. No prototype listings shipped.

## 22 December 2026 | Outfit Atelier product matching

Added src/lib/atelier-matches.ts and its SQLite test. Connected the shared products query, public products route, paginated products page and Showroom drawer. Base 9b2d552.

## 22 December 2026 | 3D showroom from 0548ac5

Added src/components/showroom, src/app/(public)/showroom/page.tsx, public/atelier-view.webp and src/lib/__tests__/live-showroom.test.ts. The transparent poster is a direct render of the same original model. Objects and the software fallback adapt Alaya’s private scene source at 6f1b082. Three.js is bundled locally.

## 22 December 2026 | Shopper fixes from b7bacbbb

Shopper release based on b7bacbbb. New modules include src/lib/catalogue-controls.ts, src/lib/__tests__/catalogue-controls.test.ts and src/components/public/useListWarning.tsx. Other changes are limited to public display, filtering, local lists, comparison lookup, tests and documentation.

## 22 December 2026 | PR #419 verified live at fff340a4

The main tree at fff340a4 matched the tested PR #419 head 18f371c0. The release manifest verified 2,293 source files. No runtime database or environment file was packaged.

The uncompressed Fashion page fell from 405,825,450 to 282,904 bytes. Pages 1, 2 and 2,265 had 24, 24 and 13 distinct product links respectively with matching structured data. Page 2,266 returned 404.

## 22 December 2026 | Category pagination on a review branch

Changed src/app/(public)/category/[...slug]/page.tsx. Added testing/category-pagination-render.cjs. The separate design preview contains no production runtime changes.

Branch `alaya/category-pages-20261222` is based on `d3e983c4`. Implementation `0d10e138` and test `9f2079b6` are separate from main. The isolated `node testing/category-pagination-render.cjs` check passed on Node 22.22.0. No production release or complete application test is claimed.

**Branch:** `repair/autonomous-platform-r2-2026-12-18` (based cleanly on `origin/main` `9fe029be`)  
**Updated:** 2026-12-18  

---

## Repository Directory Map

All counts below cover tracked and new first-party source files in the authoritative Next.js `16.5.3` / React `19` application (`node_modules`, `.next`, and build artifacts excluded; experimental Vite prototype directory excluded from runtime).

| Directory / Root | File Count | Responsibility & Critical Files |
|---|---:|---|
| `src/app/(public)/` | 38 | Storefront App Router pages & client controls: `/` (`page.tsx` with `BibaStoreLink`, empty-collection guard `ALY-014`, rail dedup `ALY-016`), `/products`, `/categories`, `/category/[...slug]`, `/collections/(index)` & `[slug]`, `/brands`, `/brand/[slug]`, `/product/[slug]`, `/compare`, `/compare/[slug]`, `/discover`, `/journal`, `/journal/[slug]`, `/search`, `/saved`, `/about`, `/contact`, `/privacy-policy`, `/terms`, `/affiliate-disclosure`, `/cookie-policy` |
| `src/app/admin/` | 33 | Business Command Centre UI (`Overview`, `Products`, `Categories & Collections`, `Affiliate Links`, `Media Library`, `Content & SEO`, `Analytics`, `Automations` (`/admin/automations`), `Settings`, `Hero`, `Homepage`, `Comparisons`, `Users`, `Login`) |
| `src/app/api/` | 130 | REST endpoints for storefront, auth (`/api/auth/login`, `/api/auth/logout`, `/api/auth/change-password`, `/api/auth/me`), admin CRUD (`/api/admin/products/*`, `/api/admin/products/export`, `/api/admin/affiliate-links/[id]`, `/api/admin/comparisons/[id]`, `/api/admin/article-categories`, `/api/admin/automations`, `/api/admin/assistant`), cron (`/api/cron/automations`), clicks (`/api/clicks`), media (`/api/media`, `/api/uploads/[filename]`), and redirects (`/go/[slug]`) |
| `src/components/` | 67 | Shared public storefront components (`Header.tsx`, `Footer.tsx`, `CollectionCard.tsx`, `DestinationSelector.tsx`, `ProductGallery.tsx`) and admin shell (`AdminShell.tsx` preserving `Overview` + 8 collapsible `navGroups`, `ProductEditor.tsx`) |
| `src/lib/` (excl. `__tests__`) | 208 | Core business logic: SQLite/PG data access (`db.ts`, `schema.ts`, `pg/db-shim.ts`, `pg/sql-to-pg.ts`, `pg/sync-bridge.ts`), auth (`auth.ts`, `proxy.ts`, `login-lockout.ts`), product lifecycle (`product-purge.ts`, `feed-import.ts`, `import-apply.ts`, `csv-escape.ts`, `persisted-seed.ts`, `catalogue-snapshot.ts`), affiliate safety (`outbound-url.ts`, `affiliate-health.ts`, `remote-fetch-guard.ts`, `click-integrity.ts`, `creators-api.ts`), media (`media-storage.ts`, `media-usage.ts`), SEO (`seo.ts`, `structured-data.ts`, `sitemap-entries.ts`), automation engine (`automation-engine.ts`), and grounded assistant (`admin-assistant.ts`) |
| `src/lib/__tests__/` | 369 | Jest unit, integration, contract, and repository guard test suites (388 `*.test.*` files across `src/` total) |
| `scripts/` | 84 | Build, release, database, verification & benchmark scripts including `bake-committed-identity.mjs`, `make-deploy-archive.mjs`, `ci-failure-annotations.mjs`, `export-pg-schema.mjs`, `bench-200k-csv.ts`, `cdp-full-qa.mjs`, `verify-production-snapshot.mjs`, `cleanup-mojibake-titles.mjs`, `verify-live-deploy.mjs`, and `restore-offsite-backup.mjs` |
| `db/` | 3 | PostgreSQL DDL (`db/postgres/schema.sql`) and SQL schema utilities |
| `testing/` | 8 | Isolated Jest sandbox helpers (`jest-home-sandbox.js`), portable Python resolver (`find-python.ts`), and synthetic storefront fixture seeder (`seed-synthetic-preview.mjs`) |
| `supabase/` | 7 | Supabase config & migrations (`20261217135614_restrict_public_api_roles_20261217.sql`, `20261217135749_disable_public_api_schema_access.sql`) |
| `.github/` | 14 | GitHub Actions workflows (`.github/workflows/ci.yml`, `.github/workflows/automations-cron.yml`) |
| `docs/` | 72 | Engineering audits, preservation inventory (`docs/PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md`), bug tracker, test results, implementation log, and deployment readiness docs |
| Root configuration | — | `package.json`, `package-lock.json`, `next.config.*`, `tsconfig.json`, `eslint.config.*`, `jest.config.*`, `AGENTS.md`, `src/proxy.ts`, `.build-identity.json` |

---

## Authoritative Verification & Harness Scripts Committed in R2

1. `scripts/bench-200k-csv.ts`: Self-contained isolated SQLite benchmark running `200,000` valid CSV imports + `2` invalid rows + `5,000`-row idempotent retry + `200,000`-row streaming CSV export.
2. `scripts/cdp-full-qa.mjs`: Portable Chromium CDP end-to-end QA harness running against the built Next.js `16.5.3` server + isolated SQLite synthetic catalogue (`testing/seed-synthetic-preview.mjs`).

## 2026-12-26 | Shopping quality on 5b094c1

See [release scope and checks](SHOPPING-QUALITY-DEC26.md).


## Insider Letter · 2026-12-31 · PR #489

Newsletter routes live under src/app/api/newsletter and src/app/api/cron/insider. The backend uses src/lib/insider-mail.ts, src/lib/init.ts and src/lib/insider-origin.json. Run node scripts/test-insider-mail.mjs for the isolated checks.

## Product discovery · 2027-01-01 · base 752fadd

Purchase checks and retailer evidence live in src/lib/purchase-checks.ts. The related accessory query is in src/lib/complements.ts. Tests use isolated fixtures.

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

Public home, product catalogue, product detail, editorial CSS, Header, ProductCard, Studio and ConsentAnalytics.
