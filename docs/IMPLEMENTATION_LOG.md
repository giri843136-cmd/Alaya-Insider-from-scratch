# Implementation log — ALAYA INSIDER

## 2027-01-02 · Supplier photo permissions

The owner confirmed that photos from four brands joined through Cuelinks may be used. Added the image hosts for Kama Ayurveda and Forest Essentials, and recorded STRCH and World of Asaya against the Shopify host already on the list. Photos are copied to this site on import. BIBA was added and removed the same day: its CJ programme terms allow only images supplied in the CJ account and no brand name in page addresses, so its 15 products were returned to draft.

## 2027-01-02 · Phone shopping path

The analytics choice bar covered the docked buy bar for every first-time visitor. The buy bar now sits above it, shows while the real button is off screen, and opens the same tracked link when a product has one shop. Image frames are white, "dress" no longer returns watches, and a seasonal announcement shows only in its season. No database, media or affiliate-parameter change. Full Jest: 3,976 passed before the identity bake; the 2 identity checks pass after it. Chromium at 320, 390, 768 and 1440px: one tap opens one tab and sends one click record. Rollback: revert the merge.

## 2027-01-02 · Live catalogue indexes

Removed the plain status index that stopped SQLite using the partial live indexes, and matched index order to the storefront sorts. Measured on a copy of the live database of 20,311 products: department check on every page 95 ms to about 4 ms, homepage department picks 478 ms to about 6 ms, fashion list 109 ms to under 1 ms, page 401 of fashion 288 ms to about 35 ms. Text search is unchanged. The admin draft count rises from under 1 ms to about 70 ms. The write-ahead log is now cut back to 64 MB after large writes. No product data changes. Rollback: redeploy the previous commit, which recreates its own indexes at start-up.
## 2027-01-02 · Brand pages, empty searches and shopper actions

Brand pages now state their live product count and departments in the title and description, link to each department and publish CollectionPage data for the products shown. A search with no results offers departments that hold products. Consented analytics now records add_to_wishlist, add_to_compare and newsletter_request, which means a form was accepted and not that a subscription was confirmed. No product, link or attribution change.

## 2026-12-26 · Catalogue photo matching

Prepared local subject-shape-63 vectors for 85 verified supplier photos. Resolve only on a matching published slug and source. Current cached vector takes priority.


## 2026-12-26 · Garment fit and catalogue review

Adjusted the verified green wrap revision and added general dress length bands, reversible foot poses, shoe lasts, inner layers and order-independent fashion search.


## 2026-12-26 · Default 3D outfit viewer

Reserve canvas space, show a loading state, retry a failed detailed download with the lighter body and provide a WebGL recovery action. Keep the photo gallery and existing selections.


## 2026-12-26 · Browser fabric sampling

Return the exact public supplier URL on a verified miss and match it to the current piece before anonymous image decoding.


## 2026-12-26 · Generated garment previews

Loft cross sections in the standing pose. Generate folds, sleeves, fasteners and accessory variations from product attributes. Use a conservative interior fabric sample when available.


## 2026-12-26 · Discovery schedule recovery

Stream catalogue rows, expire text search results after five minutes and share an expiring SQLite lease across cron, admin and recovery. Flush the final photo batch at the page limit.


## 2026-12-26 · Compact supplier lookup

Use short supplier-ID keys and row references. Validate the live source by rowid even on a warm cache. Withdrawn sources disappear immediately from a resolver.


## 2026-12-26 · Catalogue continuity

The photo resolver serves supplier jobs, ranking, outfit picks and product galleries. The R5 viewer now supports cursor zoom, double-click focus, panning and reset.


## 2026-12-26 · Discovery and Bordeaux R5

The optional 3D study uses the current selection and checks fitted inventory. Amazon India reconciliation now uses affiliate URLs like the price refresher. The regression fixture uses in-memory SQLite.
One manual slice replaces the browser retry loop. The runner saves the retry deadline and preserves the refused cursor. Scheduled photo processing stays independent.


## 25 December 2026 | Supplier photo indexing after 9d8fc71

Added a scheduled Node worker and a POST-only catalogue-photos route. Reuse of the same descriptor code keeps the vectors comparable with visitor queries.

## 25 December 2026 | Integrated wardrobe · 1f1b684

PR #441 integrates the photo collage and provider retry changes from c6893a8 with the Bordeaux viewer. The selected product list drives 3D style, Model image and Product photos. The search dialog preserves pins and undo. See FITTED_WARDROBE.md for the supplier file contract.

## 25 December 2026 | Catalogue fitting · fdcf9a7

Shared catalogue recognition now includes additional chain and footwear terms. Existing admin CSV and link imports invalidate the revision. A name or slug search reads the current database. The fitted viewer loads lazily for complete selections only.

## 24 December 2026 | Maison Edit · bf5d329

Served the fitting room as a separate HTML response with the existing proxy nonce. The response is private, uncached and marked noindex. Photos and fonts load from this site. A disclosure identifies demo pricing and fit. The sample bag opens an itemized preview and has no payment or retailer integration.

## 24 December 2026 | Atelier photographs · 08ae8ef · PR #438

Added shared garment and department photo selection, an accessible enlargement dialog and a portrait beside the selected product thumbnails. Model examples cover the ten starting pieces observed on the public atelier. Colour, garment and title cues choose reusable images for other items.

## 24 December 2026 | Occasion-mapped model photos from 618d18e

- Every female look now wears the owner's own calibrated photo: Everyday → `public/models/casual.webp`, Work → `public/models/kurta.webp`, Evening → `public/models/navy-dress.webp`, Festive → `public/models/saree.webp`. `photo-rig.ts` now exposes `PHOTO_RIGS` — one rig per occasion with its own calibrated regions (ears, neck, chest, waist, hem, ankle, feet, wrists, bag), and the renderer picks the rig via the occasion prop (`LookModel`), passed through `LookBoard` (occasion tabs) and `OutfitPreview` (active set). 21/21 photo-rig tests.
- The non-casual rigs carry no shoulder strap (the poses are handle bags / folded arms — a diagonal strap would be invented geometry). The multi-angle turnaround (`image-5.png`) stays deliberately excluded — it is not a single front-facing full-body portrait.
- Male looks keep the illustrated mannequin — no male-model photo exists; the UI never dresses the female silhouette with men's pieces.

## 24 December 2026 | Photoreal model image from 636eaa3

- Read the owner's casual model photo (`public/models/casual.webp`, 800×1200 2:3: white tee, denim, white sneakers, hoop earrings, watch, crossbody bag) and wired it in as the try-on model for every female look. The renderer now paints the real photo full-bleed and pastes every worn piece into its region: garments clipped to the photo's silhouettes (tee, jacket, kurta/long torso, dress/saree, skirt, denim, shoes, ankle socks), accessories via the transparent cutout pipeline (belt, necklace, shades, bag, earrings, watch, bracelet) with oversize-fit scaling.
- New pure rig `src/lib/photo-rig.ts` (+ tests): 800×1200 coordinate system, photo-calibrated garment/accessory region shapes, strap drawn behind the bag, stack order and dedupe shared from `model-rig.ts` via a parameterized `buildRenderPlan()`. The male path keeps the illustrated SVG mannequin (gender-aware 400×900 rig); the UI never dresses the casual female silhouette with men's pieces.
- LookModel now resolves female-with-photo (`photo-rig` + base image, `<svg viewBox="0 0 800 1200">`) vs male-or-missing-image (SVG mannequin) — male keeps the mannequin, female falls back to it if the photo is missing. The old illustrated SVG is unchanged and now only serves male looks; the shared `<defs>` holds only clip paths (gradients/filters live inside the mannequin group).
- LookBoard disclosure text updated: the model is illustrative; check the product photos for exact cuts, fabrics and prints.
- Visual verification via sharp rasterization of the SVG (base photo + clipped tee/jeans/sneakers/bag/watch/earring fixtures): all regions land where the body sits — strap, torso, legs, watch, bag, shoe band and ear clips all track the casual photo. Male path stays illustrated.

## 24 December 2026 | Image-intelligence outfit completion from 0e4461b

- Added the illustrated model for the outfit atelier: the customer clicks a shirt; the system finds a matching pair of trousers, shoes, socks, watch, belt and accessories and renders one model wearing the whole selection. The same selection drives the model, the product-photo strip and the 3D atelier, so every control — swap, remix, occasion change, personalize, pin — re-composes the model immediately.
- Added `src/lib/image-cutout.ts` — local-only near-white background removal for accessory photos (edge flood fill with interior-white preserved, ≤640px max side, q90/alpha92 webp output, 8MB source cap, 30-minute in-process cache, original-bytes fallback).
- Added `GET /api/looks/cutout?image=<local-path>` — transparent webp cutout, rate limited 120/min/IP, `Cache-Control: public, max-age=86400`, `nosniff`, same-site CORP, 404 for anything refused.
- Added `src/lib/model-rig.ts` — pure geometry and piece→region mapping (400×900 viewBox; gender-aware garment clips; accessory regions with oversize-fit scaling; `renderPlan()` returns stack-ordered boxes).
- Added `src/components/looks/LookModel.tsx` — SVG mannequin; garments clipped to their shape, accessories pasted from transparent cutouts, missing images skipped, gender-aware summary for assistive tech.
- `LookBoard`: Model image is now the default preview (3D and product photos stay behind toggles). `OutfitPreview`: the product page now renders the model above the matching picks (new `.tryOnModel` CSS). `/api/looks` carries `anchor` + `male` alongside the looks so one fetch powers every surface.
- Documented the model-image handover in `docs/MODEL-IMAGE-OUTFIT.md` (drop a full-body photo at `public/models/model.png`, point the renderer at it — rig unchanged).
- Visual verification rendered the completed male and female looks via sharp rasterization (male: white shirt / navy trousers / white sneakers / brown belt / silver watch / black shades / black socks; female: saffron dress / black heels / beige clutch / gold stud earrings). Full verification is pinned in `docs/TEST_RESULTS.md`.

## 24 December 2026 | Outfit announcements from 043c456

Retained the colour names from 043c456. Threaded garment choice through tailoring and used its current hemline and relevant fabric in the polite status region.

## 24 December 2026 | Alaya wardrobe from 1c476bb

PR #435 uses an on-demand GLB derived from the supplied studio model. Garments are generated on the shared body coordinates. An update sequence prevents obsolete loads replacing the selected outfit. The CPU renderer uses the texture orientation supplied by the GLB. The outfit board and showroom share the same silhouette rules. Existing seven-field showroom saves remain readable.

## 24 December 2026 | Complete saved outfits from e727113

Share the maximum selection count and slug length budget across the catalogue, page parser and closet. Only selected options count towards a successful restore. Give extra pieces an explicit photo row and scrollable 3D thumbnails.

## 23 December 2026 | Wardrobe and 3D styling from 5e34bbf

Added optional on-device affinity ranking within vetted choices, with pin and undo support. Resolve favourites from published products. Added reviewed transfer with duplicate suppression and a capacity check. Added profile, hem, sleeve, trouser, bag, wrist, metal and footwear hints to the existing 3D renderer. A separate rate-limited route powers room-specific suggestions.

## 23 December 2026 | Catalogue outfits from 41eebfc

Added wardrobe title and category classification, occasion scoring, market checks, a bounded per-subcategory sample and live finalist checks. Direct and saved listings are read individually. Added pin, swap, remix, undo, copy, save and remove actions. Retail buttons still live on individual product pages.

## 23 December 2026 | Shopping and search follow-up from f6293c7

Added six buying checklists, live-room navigation, saved jewellery and reference-based dress and shirt styling. Narrow filter requests now load full rows only for the displayed IDs. The filter menu uses a 30-second cache keyed by database and content revision.

## 23 December 2026 | Catalogue and showroom from aef40e6

Introduced title-based refinements, published-product collections, isolated comparison boards, a consent-gated view event and web vitals, shopping suggestions, catalogue health reporting and multi-angle model inspection.

## 23 December 2026 | Live verification of 11a7440

Compare the final displayed paragraphs after HTML conversion, correct the In Ear Bubs typo and check department compatibility before promoting a new homepage item.

## 23 December 2026 | Shopping flow from decfbed

Added a bounded department selection, title-first search, filtered result navigation and context-specific scene tabs. Moved the retailer panel ahead of long copy. Filtered volatile statements at render time and scoped similar products to the same subcategory.

## 22 December 2026 | Studio storefront from 89a8b8c

Added editorial navigation, a panoramic three-scene cover with hotspots, a department gallery, linked lookbook, male and female meshes, local look save/restore and menswear title filters. The existing promotional artwork and category grid remain in the expandable index.

## 22 December 2026 | Outfit Atelier product matching

Use the same opt-in atelier query for drawer cards and paginated results. Limit style ordering to the default sort. Prefer the selected hemline and shades with a deterministic tie-breaker. Ignore stale preferences when the category or query changes.

## 22 December 2026 | 3D showroom from 0548ac5

Adapted Alaya’s original department geometry for the live application. Replaced the simple avatar with an original parametric fashion figure, including shaped garment panels and jewellery. Render only on changes and load the 3D engine asynchronously. Product cards use the existing public listing endpoint.

## 22 December 2026 | Shopper fixes from b7bacbbb

Replaced shared filter timers with form state, added explicit mobile submission, matched category descendants and exposed the full product results link. Bounded brand cards to 24 with a filtered catalogue link. Added comparison retries and visible storage warnings.

## 22 December 2026 | PR #419 verified live at fff340a4

PR #419 shipped 24-item SQL pagination and page-specific metadata, updated the test parser and isolated the scheduler test from external feeds. The next change reduces the homepage rail payload to its displayed fields and image fallback seed.

The uncompressed Fashion page fell from 405,825,450 to 282,904 bytes. Pages 1, 2 and 2,265 had 24, 24 and 13 distinct product links respectively with matching structured data. Page 2,266 returned 404.

## 22 December 2026 | Category pagination on a review branch

The new code renders 24 cards at most, with previous, next and jump links. It preserves geo selection and gives page-specific canonical URLs, Open Graph URLs and JSON-LD. Empty-category index rules stay in place.

Branch `alaya/category-pages-20261222` is based on `d3e983c4`. Implementation `0d10e138` and test `9f2079b6` are separate from main. The isolated `node testing/category-pagination-render.cjs` check passed on Node 22.22.0. No production release or complete application test is claimed.

**Updated:** 2026-12-20 · Branch `docs/r24-4855f79-live-verified-2026-12-20` (based on `origin/main` `4855f79df8a7054974d34f80e5d1a09bc6dbfd5e`)

## 2026-12-18 — Round 2 delivery & rebase onto `origin/main` (`9fe029be`)

- Fetched `origin/main` (`9fe029be`), preserving merged Dec 17–18 fixes (`PR #399` Next `16.5.3` / ESLint `10.17.0` security updates, `PR #400` font preload fix, `BibaStoreLink`, `admin-navigation-simplification.guard.test.ts`, empty-collection filter `ALY-014`, homepage rail dedup `ALY-016`, `docs/PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md`, and closed Supabase hardening `ALY-011` / `ALY-012`).
- Ported and merged all Round-1 backend, frontend, admin, automation, assistant, security, scalability, and Windows/CI test-portability fixes onto `repair/autonomous-platform-r2-2026-12-18`.
- Updated `src/components/admin/AdminShell.tsx` preserving `origin/main`'s `navGroups` structure while integrating `/admin/automations` inside `Automations`, `AdminWriteError` refusal surfacing in `LoginForm`, and layout-matched `checking` skeleton.
- Merged `src/app/(public)/page.tsx` keeping `BibaStoreLink` + `geo` + `offerNow` alongside empty-collection filtering (`product_count > 0`), `shownProductIds` rail deduplication, Trending link `/products?trending=true`, removed duplicate `home-shopping-tools`/`Edit 01`, and contrast fixes.
- Committed reproducible verification harnesses: `scripts/bench-200k-csv.ts` (`200,000`-row uninterrupted benchmark) and `scripts/cdp-full-qa.mjs` (`23`-route public + full admin + responsive CLS + affiliate journey QA harness).
- Ran uninterrupted `scripts/bench-200k-csv.ts` (`200,000` valid rows inserted in `104,530 ms`, `2` intentional invalid rows rejected, `5,000`-row retry in `4,685 ms` with `0` duplicates, `200,000`-row streaming export `8.8 MiB` in `797 ms`).
- Built Next.js `16.5.3` production bundle (`93` routes) and ran `scripts/cdp-full-qa.mjs` with `0` broken images, `0` console/network errors, `0` unlabelled inputs, `0` responsive overflow (`375`–`1440` px), `CLS <= 0.0583` (`CLS 0` on `/admin/products`), verified `ALY-014` empty-collection suppression, affiliate `302`/`307` + `+1` click increment, and admin SEO validation gate before publish.
- Updated `AGENTS.md`, `docs/SOURCE_INVENTORY.md`, `docs/MASTER_PROJECT_STATUS.md`, `docs/MASTER_AUDIT_REPORT.md`, `docs/BUG_TRACKER.md`, `docs/DATA_PRESERVATION_REPORT.md`, `docs/TEST_RESULTS.md`, and `docs/DEPLOYMENT_READINESS.md`.
- Round-3 fixes on PR #401 (`repair/autonomous-platform-r2-2026-12-18`):
  - Normalized CRLF -> LF line endings in `scripts/lib/source-identity.mjs` (`normalizeLineEndingsBuffer`, `fileIdentityEntry`) shared with `scripts/bake-committed-identity.mjs` and `scripts/make-deploy-archive.mjs`, plus regression guard in `src/lib/__tests__/committed-identity.guard.test.ts` so manifests baked on Windows verify without prior re-bake on Linux.
  - Added shared `U+FFFD` replacement-character guard (`findReplacementCharFieldErrors` in `src/lib/product-write-validation.ts`) across product create/update APIs, publish gate, `parseImportCsv` (`src/lib/product-import.ts`), and `insertProduct` (`src/lib/import-apply.ts`), with regression tests in `src/lib/__tests__/product-mojibake-guard.test.ts`.
  - Updated `docs/DEPLOYMENT_READINESS.md` with the ordered pre-merge backup/restore gate, Hostinger deploy trigger warning, exact post-deploy verification targets, and rollback sequence.
- Round-4 production-gate tooling on PR #401 (`repair/autonomous-platform-r2-2026-12-18`):
  - Added `lfs: true` to `actions/checkout@v7` in `.github/workflows/ci.yml` and `.github/workflows/deploy-archive.yml`, plus explicit Git LFS pointer diagnostics in `scripts/lib/source-identity.mjs` & `src/lib/__tests__/committed-identity.guard.test.ts`.
  - Added read-only snapshot verifier `scripts/verify-production-snapshot.mjs`, dry-run-default `ALY-015` cleanup tool `scripts/cleanup-mojibake-titles.mjs` (`--apply` gated behind `ALAYA_SNAPSHOT_VERIFIED=1` + automatic pre-apply backup), and read-only post-deploy verifier `scripts/verify-live-deploy.mjs`.
  - Updated `docs/DEPLOYMENT_READINESS.md` runbook linking exact operator commands cleanly to the three new scripts while keeping all external gates marked `BLOCKED`.
- Round-5 post-merge audit & restore prep (`repair/round5-postdeploy-2026-12-18` off `main` `e0e2a77b`):
  - Verified live `https://alayainsider.com/api/version` and `scripts/verify-live-deploy.mjs --sha e0e2a77b...`: Hostinger still serves `561bced03ba342660de8ef2c821d2ea9f38622fb` (`2026-12-12`) with failing `413` single-object backup at `2026-12-18T19:05:18Z`.
  - Audited `src/lib/offsite-backup.ts` seed-parts split fix on `main` and passed all 3 backup guard suites (`70/70` tests).
  - Checked GitHub Actions runs on `e0e2a77b` (`50359560286`, `50359560363`, `50359560513`): confirmed billing failure annotation verbatim (`ALY-017` remains owner-blocked).
  - Inspected `storage.buckets` / `storage.objects` metadata for `db/2026-12-11T160509-be1924e9/`; confirmed `SUPABASE_SERVICE_KEY` absent locally so private bucket bytes remain blocked (`ALY-001/013`). Built & tested reusable `scripts/restore-offsite-backup.mjs` + `src/lib/__tests__/restore-offsite-backup.test.ts`, and updated `docs/DEPLOYMENT_READINESS.md`, `docs/MASTER_PROJECT_STATUS.md`, and `docs/BUG_TRACKER.md`.
- Round-6 post-merge verification (`repair/round6-evidence-2026-12-19` off `main` `dd3769e3`):
  - Observed PR #402 (`79b4e3da`) and PR #403 (`dd3769e3`, tmpdir restore CI fix + serial Jest exit-code guard) merged on `main`.
  - Verified GitHub Actions CI passed end-to-end on `main` (`dd3769e3`): `Lint, tests, types and production build` (`50384717242`), `Pack the deployable tree` (`50384716821`), `Semgrep` (`50384716763`), and `CodeQL` (`50384716729`) — clearing `ALY-017`.
  - Re-checked live `https://alayainsider.com/api/version` and ran `scripts/verify-live-deploy.mjs --sha dd3769e3...` (`2026-12-19T04:10Z`–`04:15Z`): Hostinger still serves `561bced03ba342660de8ef2c821d2ea9f38622fb` (latest restart `04:10:26Z`), reporting `413 Payload too large` on `db/2026-12-19T040146-9cb1f68f/` (`04:01:46Z`, zero `manifest.json`).
  - Audited environment variable names (`[Environment]::GetEnvironmentVariables().Keys` & workspace `.env*`): confirmed `SUPABASE_SERVICE_KEY` and session signed URLs are unavailable locally (`ALY-001`, `ALY-013`, `ALY-015` remain externally blocked). Verified `docs/DEPLOYMENT_READINESS.md` runbook flags against CLI implementations and refreshed status ledgers.
- Round-7 post-merge gate & Hostinger build-log diagnosis (`repair/round7-postdeploy-2026-12-19` off `main` `842e0f11`):
  - Observed PR #404 (`842e0f11`) merged on `main` and all four hosted CI/Security/Archive workflows passing on `842e0f11` (`50443847530`, `50443847495`, `50443847478`, `50443847473`).
  - Task 0 deploy gate (`GET https://alayainsider.com/api/version`) + `scripts/verify-live-deploy.mjs --sha 842e0f11f52b5821153a5aa7dfd2d6f9720e847f`: Hostinger still serves `561bced03ba342660de8ef2c821d2ea9f38622fb` (restarted `2026-12-19T04:30:50Z`, `backup.lastRun.at: 04:38:30Z` `413`, `backup.verification.verified: false` at `04:38:23Z`).
  - Read-only Hostinger API inspection of `alayainsider.com` revealed the root cause blocking deployment: Hostinger **is** auto-building `main` pushes (`e0e2a77b` -> `01a28a63`, `79b4e3da` -> `01a28ab0`, `dd3769e3` -> `01a28ae6`), and each build fails inside `node scripts/predeploy-backup.mjs` because build-time `account-home` SQLite has `sourceHasProductsTable: false` (`sourceTables: []`) while live `561bced0` fails `413` (`offsite-backup-not-verified`, `additionalNotInspected: 97`).
  - Checked scheduled workflows (`Central Automations Cron` `50427105542` exit `22`, `Marketplace sync` `50424458890` `HTTP 503`, `Discovery index` `50413664952` `HTTP 307 -> /api/cron/discovery`) and verified `RELEVANT_ENV_NAMES=none` / `local_lighthouse=false`. Finalized `docs/DEPLOYMENT_READINESS.md` owner copy-paste sequence for `842e0f11`.
- Round-9 predeploy deadlock repair & cron root-cause audit (`repair/round9-predeploy-deadlock-2026-12-19` off `main` `062dce3e`, PR #405 merged):
  - Verified Task 0 live gate (`https://alayainsider.com/api/version` still `561bced0`, `2026-12-19T04:38:30Z` `413`, `products=57636`, `categories=453`, `brands=1231`, `verified=false`, `backup=null`).
  - Reproduced Task 1 Catch-22 deadlock fixture in `src/lib/__tests__/predeploy-backup.guard.test.ts` (`exit 1`, `stage=source-validation`, `sourceHasProductsTable=false`, `liveApp.reason=offsite-backup-not-verified`, `storageProven=false`).
  - Fixed `scripts/predeploy-backup.mjs`: added bounded `MAX_SUPABASE_MANIFEST_SCAN = 250` newest-first `HEAD` scan stopping at the first manifest-bearing archive (never falling through on a failed newest manifest archive), narrow `staleWaived=true` path requiring exact live parity on `products`/`categories`/`brands` + `archiveAgeHours` + failed latest run or missing backup ref (`reason: external-database-healthy-and-stale-offsite-backup-verified-with-exact-live-count-parity`), and truthful `ALAYA_PREDEPLOY_STRICT=1` hint; added 5 regression tests (`36/36` passing in `predeploy-backup.guard.test.ts`).
  - Completed Task 3 cron classifications comparing `561bced0` vs `main` + live probes, and added diagnostics-only HTTP status + truncated body capture to `.github/workflows/automations-cron.yml`.
- Round-10 post-merge Task 0 check, credentialed `ALY-001` drill, and Supabase list pagination follow-up (`fix/predeploy-list-pagination-2026-12-19` off `main` `598f30e8`):
  - Verified Task 0 live gate on both `https://alayainsider.com/api/version` (`04:30:50Z`) and `https://www.alayainsider.com/api/version` (`05:10:39Z`): both still serve `561bced03ba342660de8ef2c821d2ea9f38622fb` (`products: 57636`, `categories: 453`, `brands: 1231`, `catalogueRevision: 954`).
  - Inspected Hostinger build `01a28cb4-5a64-7c56-bc16-78a4c49a96a0` (`598f30e8` at `05:09:19Z`, `failed` in `32.9s`): `predeploy-backup.mjs` emitted `newestManifestCandidate: null` because Supabase Storage `alaya-backups` holds `677` `db/` folders ahead of `db/2026-12-11T160509-be1924e9/` (`idx 653`), beyond the single-page `250` list cap.
  - Executed complete Task 4 isolated restore drill (`ALY-001`) on `db/2026-12-11T160509-be1924e9/` in `os.tmpdir()`: `restore-offsite-backup.mjs` verified `3/3` parts (`71,611,488` B gz -> `427,147,264` B SQLite, `integrityCheck: ok`), `verify-production-snapshot.mjs` confirmed exact parity with live (`57636` alive products, `453` categories, `1231` brands, `0` dup slugs, `23` `U+FFFD` products), `cleanup-mojibake-titles.mjs` dry-run produced `totalAffected: 23` / `safeStripCount: 21` / `needsManualReviewCount: 2` / `appliedCount: 0`, isolated Next `598f30e8` smoke returned `200` on `/`, `/collections`, `/product/...`, `/admin/login`, and temp files were deleted (`SMOKE_TMP_EXISTS_AFTER_CLEANUP=False`).
  - Implemented paginated Supabase list scanning in `scripts/predeploy-backup.mjs` (`SUPABASE_LIST_PAGE_SIZE = 200`, `MAX_SUPABASE_MANIFEST_SCAN = 2000`, `MAX_SUPABASE_HEAD_CONCURRENCY = 16`, preserving stop-at-first-manifest and no-fallthrough) and added `>250`-missing-folders fixture tests in `src/lib/__tests__/predeploy-backup.guard.test.ts` (`38/38` passing).
- 2026-12-19 — Round 12 post-deploy confirmation, `ALY-013` verification, and Discovery cron 307 matrix (`fix/round12-cron-recovery-2026-12-19` off `main` `33857ab6`):
  - Verified Hostinger deploy of `33857ab650a4c1dd137445c525fbd3a09a8b6eb0` (build `01a28cc3-cda9-7d6c-baaa-76bc5cd749c3` passed `predeploy-backup.mjs` via `staleWaived: true` + `pagesListed: 4`) on both `https://alayainsider.com/api/version` and `https://www.alayainsider.com/api/version` (`products: 57636`, `categories: 453`, `brands: 1231`, `stale: false`), plus `scripts/verify-live-deploy.mjs --sha 33857ab650a4c1dd137445c525fbd3a09a8b6eb0` (`6/7 PASS`; `railsChecked=3 repeatedSlugs=none`, `zeroProductLabels=0`, `hasFFFD=true` pending `ALY-015`).
  - Verified `ALY-013` live: first boot under `33857ab6` uploaded split seed (`db/2026-12-19T052838-b9575ec4/` in `alaya-backups`: `3` db parts + `10` seed parts + `manifest.json` `4,356` B) and `/api/version` on both hosts reports `backup.lastRun.ok: true` (`05:28:38.726Z`, `97,301,230` B, `57,636` products) and `backup.verification.verified: true` (`05:30:06.494Z`).
  - Audited post-deploy cron dispatches on `main` (`33857ab6`): `Central Automations Cron` (`50449052415`, `HTTP 200`, `success`), `Marketplace sync` `source=amazon` (`50449054316`, `HTTP 200` job `success`), and full `Marketplace sync` (`50449102742`, `HTTP 503` — `tatacliq` requires hPanel `VCOMMISSION_TATACLIQ_FEED_URL` and `ajio` hit vCommission sign-in page).
  - Parameterized `.github/workflows/discovery-index.yml` (`workflow_dispatch` `method` & `base_url` preserving schedule defaults `POST` + `secrets.SITE_URL || 'https://alayainsider.com'`) and executed the 4-cell `Discovery index` experiment (`POST apex` `50449364647`, `GET apex` `50452987936`, `POST www` `50453240910`, `GET www` `50452995851`): all 4 failed at `~55–61s` with `hcdn`/`nginx` `HTTP/2 307 location: /api/cron/discovery`, while `/api/version` recorded `discovery.lastRunAt: "2026-12-19T06:13:38.727Z"` and `instance.startedAt: "2026-12-19T06:14:51.849Z"`. Updated `src/lib/__tests__/cron-verbs-are-not-ambiguous.guard.test.ts` to match parameterized `--request "${METHOD}"` with `POST` default, verified `Get-ChildItem Env:` / `.env*` confirms Dec-19 bucket creds remain absent locally (`ALY-015` Dec-19 dry-run blocked; host `--apply` owner-only), and updated project docs.
- 2026-12-19 — Round 13 Discovery 20s deadline enforcement (`fix/round13-discovery-deadline-2026-12-19` off `main` `2a29354d`):
  - Threaded an `AbortController` timed to `TIME_BUDGET_MS` (`20_000`) from `backfillEverything(opts)` (`src/lib/discovery/backfill-runner.ts`) through `drainText`/`drainImage`, `backfillIndex`/`backfillImageIndex` (`src/lib/discovery/vector-index.ts`), and `embedTextBatch`/`embedImage` (`src/lib/discovery/provider.ts`).
  - Added signal-aware `sleepWithSignal` inside `pace()` and `combineWithTimeout(20_000, opts.signal)` per batch fetch, returning retryable `budget_deadline_exceeded` items without writing local fallback vectors (`complete: false` while items remain), preserving all 429 `blockedUntil`/RPM pacing and error reporting when not aborted.
  - Added two runtime deadline tests in `src/lib/__tests__/embed-quota-is-per-text.guard.test.ts` (`429 retryDelay ~47s` + `300ms` signal -> resolves `<3s`, `1` fetch; `backfillEverything({ budgetMs: 400 })` -> bounded `elapsedMs`, `complete: false`, `getJob('text-index')` state persisted) and verified `14/14` discovery/provider/gateway Jest suites (`102/102` tests passing).
  - Re-checked local env (`only .env.example`; `ALY-015` Dec-19 dry-run locally blocked), documented both owner hPanel env vars (`VCOMMISSION_FEED_URL`, `VCOMMISSION_TATACLIQ_FEED_URL`) and host `--apply` runbook (`src/lib/db-path.ts` precedence), and updated docs. Live Discovery cron verification remains `IMPLEMENTATION PENDING VERIFICATION` until owner merges PR.
- 2026-12-19 — Round 15 post-merge verification (`docs/r15-discovery-verified-2026-12-19` off `main` `5f48b36a`):
  - Verified PR #409 (`5f48b36a0bc13aa472e6b5efc68f8154f0af8ef9`) deployed live on both `https://alayainsider.com/api/version` (`startedAt: 2026-12-19T07:09:48.218Z`) and `https://www.alayainsider.com/api/version` (`startedAt: 2026-12-19T07:09:54.561Z`, `builtAt: 07:08:41.804Z`, `stale: false`, `ALY-013` `verified: true` on `db/2026-12-19T052838-b9575ec4/manifest.json`).
  - Verified `3/3` manual Discovery dispatches on `main` (`5f48b36a`): `POST` #1 (`50458298896`, `HTTP/2 200`, `elapsedMs: 20310`, `rounds: 2`, `scanned: 40000`, `missingFound: 200`, `throttled: 200`), `POST` #2 (`50458823368`, `HTTP/2 200`, `elapsedMs: 20304`, `rounds: 1`, `scanned: 20000`, `missingFound: 100`, `throttled: 100`), and `GET` #1 (`50458987623`, `HTTP/2 200`, `elapsedMs: 20314`, `rounds: 1`, `scanned: 20000`, `missingFound: 100`, `throttled: 100`), advancing `/api/version` `discovery.lastRunAt` to `2026-12-19T07:18:08.944Z` with zero 307s or server restarts.
  - Observed `7,37 * * * *` scheduler through `08:08:53Z`: GitHub Actions had not queued a `schedule` event on `5f48b36a` yet, so `ALY-018` remains `IMPLEMENTATION PENDING VERIFICATION` pending 1 green automatic `schedule` trigger. Checked Task 3 local env (`only .env.example`; `SUPABASE_SERVICE_KEY` / signed URLs absent) and updated project docs cleanly.
- 2026-12-19 — Round 17 docs close-out & cron observation window (`docs/r17-cron-closeout-2026-12-19` off `main` `fe191775`):
  - Confirmed PR #410 (`fe19177569f015f3e39b85979e7a2a336d52e519`) deployed cleanly on both apex (`startedAt: 08:16:28.930Z`) and `www` (`startedAt: 08:17:43.685Z`, `builtAt: 08:15:12.716Z`, `stale: false`, `ALY-013` `verified: true`).
  - Observed `discovery-index.yml` (`state: "active"`, `id: 450912027`) across `07:37Z`, `08:07Z`, `08:37Z`, `09:07Z`, and `09:37Z` through `09:55:44Z`: `SCHEDULED TRIGGER NOT DELIVERED BY GITHUB` across all 3 workflows (`discovery-index.yml` since `07:18Z` manual runs, `marketplace-sync.yml` since `50462444860` at `07:56:45Z`, `automations-cron.yml` since `50457570373` at `07:02:31Z`). Kept `ALY-018` at `IMPLEMENTATION PENDING VERIFICATION (scheduled)` with manual-dispatch recovery active and recorded telemetry update at `09:22:46.286Z` (`51,951` waiting).
  - Inspected `Marketplace sync` scheduled failure `50462444860` (`07:56:45Z`, `HTTP 503`): confirmed `ajio` hit `network.vcommission.com` sign-in page (`VCOMMISSION_FEED_URL`) and `tatacliq` failed on unset `VCOMMISSION_TATACLIQ_FEED_URL`, plus Amazon leg `"products table is not readable yet"`. Checked Task 3 local env (only `.env.example`) and updated all 5 project docs.
- 2026-12-19 — Round 18 scheduled Discovery verification & `ALY-018` close-out (`docs/r18-aly018-verified-2026-12-19` off `main` `3b6d0a7d`):
  - Verified `3b6d0a7de3698bf1c72c5052dd27df233390e7e7` live on both apex (`startedAt: 11:39:08.093Z`) and `www` (`startedAt: 12:08:58.363Z`, `builtAt: 11:22:55.755Z`, `stale: false`, `57636/453/1231`, `ALY-013` `verified: true`).
  - Inspected scheduled `Discovery index` run `50477457158` (`event: "schedule"`, `fe191775`, `10:40:59Z -> 10:42:02Z`, `completed/success`, ~34m GitHub lag): Round 1 `HTTP/2 200` (`elapsedMs: 20276`, `embedded: 100`, `throttled: 100`, `scanned: 40000`, `missingFound: 200`, `coverage.text.indexed: 5103`), Round 2 `HTTP/2 200` (`elapsedMs: 20305`, `embedded: 0`, `throttled: 100`, `scanned: 20000`, `missingFound: 100`), correlating with live `/api/version` (`lastRunAt: 10:41:39.486Z`, `51,851` waiting under provider quota). Marked `ALY-018` `COMPLETED AND VERIFIED` with manual (`50458298896`/`50458823368`/`50458987623`) + scheduled (`50477457158`) evidence, noting `11:37Z` unqueued as of `12:09Z` and search index not yet complete.
  - Confirmed Task 3 local env unchanged (only `.env.example`), kept `Marketplace sync` `BLOCKED BY EXTERNAL RESOURCE (VCOMMISSION_FEED_URL, VCOMMISSION_TATACLIQ_FEED_URL)` and `ALY-015` Dec-19 creds/host apply blocked, and updated all 5 project docs.
- 2026-12-20 — Round 22 Dec-20 backup renewal & overnight cron continuity verification (`docs/r22-dec20-verification-2026-12-20` off `main` `e870a471`):
  - Verified `e870a471f6ba8ffefa4ae332fe95a6ac7ba098df` live on both apex (`startedAt: 2026-12-20T10:00:01.015Z`) and `www` (`startedAt: 2026-12-20T09:56:31.689Z`, `builtAt: 2026-12-19T12:16:30.771Z`, `stale: false`, `catalogueRevision: 986`, counts `57636`/`453`/`1231`), and ran `scripts/verify-live-deploy.mjs` (`6/7 PASS`; `railsChecked=3 repeatedSlugs=none`, `zeroProductLabels=0`, `hasFFFD=true` pending `ALY-015`).
  - Verified Dec-20 offsite backup renewal (`ALY-013`) identically across both hosts and Supabase `storage.objects`: `db/2026-12-20T060954-984253f3/manifest.json` (`3` db parts + `10` seed parts + `manifest.json` `4,358` B, `100,047,706` B, `products: 57636` == live `57636`), `lastRun.ok: true` (`06:09:54.871Z`), `verification.verified: true` (`06:11:16.605Z`, `30h` freshness horizon `~2026-12-21T12:11:16Z`; trigger path not distinguishable from `/api/version` alone).
  - Audited overnight scheduled workflow runs on `e870a471`: `Central Automations Cron` `5/5` green (`50494064275`..`50587347628`, `05:43:09Z` `HTTP 200` `"ok":true`); `Discovery index` `4/5` green (`50507327323`, `50531665441`, `50550790272`, `50599088571` `07:57:35Z` `HTTP/2 200` `20332ms`/`20374ms`, advancing waiting count `51,851 -> 51,451` and `text.indexed` `5103 -> 5503`) + `1` transient 120s curl timeout (`50567069573` `01:50:35Z`, `HTTP 000000`, not `307`, auto-recovered); `Marketplace sync` `5/5` failure (`50497511746`..`50590724782` `06:22:18Z`, `HTTP 503` — `ajio` vCommission sign-in page, `tatacliq` unset `VCOMMISSION_TATACLIQ_FEED_URL`, Amazon diagnostic `HTTP 200 ok:false` `"products table is not readable yet"`).
  - Checked local env names (`only .env.example`, zero `SUPABASE|ALAYA|BACKUP` env vars), kept `ALY-015` Dec-20 dry-run & `Marketplace sync` externally blocked, and updated all 5 project docs without code changes.
- 2026-12-20 — Round 23 `admin-revenue.guard.test.ts` date-bomb fix (`fix/r23-admin-revenue-datebomb-2026-12-20` off `main` `e870a471`):
  - Replaced hardcoded `2026-11-20` / `2026-11-01` fixture timestamps in `src/lib/__tests__/admin-revenue.guard.test.ts` with runtime-relative UTC timestamps (`utcAtDaysAgo(4, ...)`, tombstone `utcAtDaysAgo(20, 0, 0)`) and dynamically computed IST calendar day keys (`expectedIstDay`, `+330 minutes` shift) without weakening assertions or touching `src/lib/admin-revenue.ts` (pre-existing `revenueSummary(3650)` / `90` / `30` arguments preserved as-is).
  - Re-baked `.build-identity.json`, verified `npx jest --runInBand admin-revenue.guard`, `committed-identity.guard`, `build-identity-baked.guard`, `npx tsc --noEmit`, `npx eslint`, and full Jest regression.
- 2026-12-20 — Round 24 deploy confirmation for `4855f79d` (`docs/r24-4855f79-live-verified-2026-12-20` off `main` `4855f79df8a7054974d34f80e5d1a09bc6dbfd5e`):
  - Verified PR #414 + PR #413 merge `4855f79d` live on both apex (`startedAt: 2026-12-20T10:58:27.578Z`) and `www` (`startedAt: 2026-12-20T10:58:39.794Z`, `builtAt: 2026-12-20T10:56:13.692Z`, `stale: false`, `catalogueRevision: 986`, counts `57636`/`453`/`1231`), and ran `scripts/verify-live-deploy.mjs --sha 4855f79df8a7054974d34f80e5d1a09bc6dbfd5e` (`6/7 PASS`; `railsChecked=3 repeatedSlugs=none`, `zeroProductLabels=0`, `hasFFFD=true` pending `ALY-015`).
  - Re-confirmed Dec-20 backup renewal `db/2026-12-20T060954-984253f3/manifest.json` (`lastRun.ok: true` `06:09:54.871Z`, `verification.verified: true` `06:11:16.605Z`, next renewal `~2026-12-21T06:10Z`, freshness horizon `~2026-12-21T12:11:16Z`), unchanged workflow baselines (`discovery-index.yml` `50599088571` `07:57:35Z` `51,451` waiting; `automations-cron.yml` `50587347628`; `marketplace-sync.yml` `50590724782`), and empty local credential env (`only .env.example`).

---

## 2026-12-17 — source-only repair and validation (`origin/main` `9fe029be` history preserved)

- Read Phase 1 preservation inventory. Continued without waiting on production access; kept all changes confined to source, tests and docs.
- Installed lockfile dependencies with lifecycle scripts disabled.
- Stabilized the search effect's request-gate reference so cleanup cancels the request owned by that effect.
- Corrected the admin login input mismatch: it now accepts a username or email as promised by its label, with username autofill semantics.
- Corrected logout navigation to perform a real route/document transition instead of changing the address bar with History API alone.
- Reorganized the admin sidebar from a flat list of 25 peer links into Overview plus eight expandable business groups. Existing operational destinations remain reachable; no backend operation was removed.
- Removed stale/unused ESLint suppressions and corrected the actionable React navigation warnings. Retained a narrowly documented exception for a native anchor that downloads a CSV attachment.
- Added `admin-navigation-simplification.guard.test.ts` to ensure group labels and existing route destinations remain present.
- Built optimized app and exercised routes against an isolated SQLite path in `/tmp`; no repo or production DB was used.
- Verified redirect contract after build: 8 tests passed, covering live, tombstone and missing product URL variants.
- Verified the committed identity against a clean temporary `git archive HEAD`: 2,248 files passed.

## 2026-12-17 — read-only external preservation/deployment discovery (`origin/main` baseline preserved)

- Inspected Google Drive, Google Sheets, Dropbox and Vercel using connected-app read operations only; no external records/configuration were changed.
- Verified `supabase/migrations/20261217135614_restrict_public_api_roles_20261217.sql` & `20261217135749_disable_public_api_schema_access.sql` (`ALY-011`) and Supabase Auth `site_url=https://alayainsider.com` (`ALY-012`), recorded in `docs/PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md`.

## Constraints

The local synthetic database, `bench-200k-csv.ts` isolated benchmark, and `cdp-full-qa.mjs` Chromium QA suite are isolated local verification, not production telemetry. Hostinger live DB (`ALY-001`), live `/uploads` (`ALY-002`), live runtime secrets (`ALY-003`), remote Supabase backup bytes (`ALY-013`), live mojibake title cleanup (`ALY-015`), GitHub Actions CI billing (`ALY-017`), affiliate provider keys, field CWV/INP, and live deployment remain external blockers.

## 2026-12-26 | Shopping quality on 5b094c1

See [release scope and checks](SHOPPING-QUALITY-DEC26.md).


## Insider Letter · 2026-12-31 · PR #489

Added a five-minute process timer with database claims, a 30-second initial delay and a weekly limit. Only confirmed subscriptions are eligible. The protected cron route is optional.

## Product discovery · 2027-01-01 · base 752fadd

Grouped accessory candidates in one query, applied store preference to dual-market products and gated availability and price reductions on recent matching retailer evidence.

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

### 2027-01-02 | Pre-deploy copy retention on 0a1aab2

Read-only Hostinger listing: 67 uncompressed database copies, 37.6 GB, written by builds on 31 December and 1 January. The plan allows 50 GB. `scripts/predeploy-backup.mjs` now reports the total on every build and, only when the owner sets `ALAYA_PREDEPLOY_KEEP` to 3 or more, keeps that many newest copies after verifying the new one. Nothing was deleted on the host. First cleanup needs owner approval.

### 2027-01-02 | Off-site snapshot compression on 0a1aab2

Inventory of the private bucket (read-only): 36 backups, 4,637 MB, newest 2026-12-26T07:29Z. The newest holds about 112 MiB of compressed database and 302 MiB of uncompressed snapshot JSON. New uploads gzip the snapshot from disk instead of buffering and storing plain JSON. Database parts, verifier and existing backups are unchanged. This does not restore service by itself: the project is still over its storage and egress allowance, and old backups need an owner decision.

### 2027-01-02 | vCommission product sub-ID on 0a1aab2

Flagged and off by default. `withAffiliateTracking` appends `p1` (the GA4 `funnel_item_id`) to exact-shape vCommission links when the build sets `NEXT_PUBLIC_VCOMMISSION_SUBID=p1`. Unknown or signed formats stay as stored. Agent Markdown now uses the same helper, which also repairs a missing Amazon tag there. Commission import resolves the sub-ID. Offline dry run on 93 links stored in the repository: 0 changed with the flag off, 93 appended with the flag on, original text preserved in all. No database, catalogue or live change. The Facebook `cid` tag is untouched pending vCommission confirmation. See docs/VCOMMISSION-SUBID.md.

### 2027-01-02 | vCommission panel check on the sub-ID branch

The panel's SubID Report groups by `source`, so the setting now accepts `source` as well as `p1`. Added a separate, off-by-default setting to remove Tata CLiQ's Facebook remarketing tag after reading the campaign's validation terms. Both wait for vCommission's confirmation.

### 2027-01-02 | Approved removal of 62 old pre-deploy copies

The owner approved deleting the 62 oldest files in `alaya-data/predeploy`. The six kept copies passed `quick_check`; the newest held 61,437 products, 19,586 published, equal to live. The folder went from 36 GB to 3.2 GB. The live database, uploads and the snapshots folder were not touched. Hostinger also builds a preview for each pull request into `main`, and every preview writes another copy, so set `ALAYA_PREDEPLOY_KEEP` in hPanel.

## Storefront presentation | 2027-01-02 | 60309348e81c

Simplified hero and card metadata, tightened catalogue and consent layouts, preserved consent choices and retailer links.
