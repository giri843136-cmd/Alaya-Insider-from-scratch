# Bug Tracker — ALAYA INSIDER

## 2026-12-26 · Catalogue photo matching

A live search for bag brown women also matched baggy trousers. Recognize complete nouns and handbag compounds while retaining reordered terms.

Exact catalogue upload of the green wrap returned unrelated merchandise. Preserve near-identical local descriptor ties without adding weaker neighbours.


## 2026-12-26 · Garment fit and catalogue review

Corrected a short default wrap dress, tiptoe flats, rear sleeve clipping, missing shirt under jackets, cropped catalogue images and inaccessible single-option swaps. Procedural studies remain approximations.


## 2026-12-26 · Default 3D outfit viewer

Default and legacy links used the old image collage. The product detail section had no interactive model. Both now use the same 3D viewer.


## 2026-12-26 · Browser fabric sampling

Five dresses produced no server swatch on 5e22ccd. Permit a CORS-enabled browser retry for the exact approved supplier image.


## 2026-12-26 · Generated garment previews

The original satin mesh persisted under unrelated catalogue pieces. Hide it for generated outfits, build independent garments and cancel stale fabric requests when swapping.


## 2026-12-26 · Discovery schedule recovery

An external connection timeout could skip the whole indexing interval. Retry before send only. The production server covers missed text runs after 35 minutes.


## 2026-12-26 · Compact supplier lookup

Production served 338b3a3 then reverted on disk to 0d39a03. The underlying host event is unconfirmed.


## 2026-12-26 · Catalogue continuity

Partial remote results could hide new imports. Keyword matches now participate during indexing and serve queries directly through cooldowns.


## 2026-12-26 · Discovery and Bordeaux R5

The optional 3D study uses the current selection and checks fitted inventory. Amazon India reconciliation now uses affiliate URLs like the price refresher. The regression fixture uses in-memory SQLite.
Repeated zero-progress manual requests after HTTP 429 now defer to the persisted cooldown. Quota availability and supplier image eligibility remain external limits.


## 25 December 2026 | Supplier photo indexing after 9d8fc71

A production search found only 123 usable local image vectors for 56,954 published listings. Keep the verified-image restriction. The second worker covers accessible supplier links and reports its actual progress.

## 25 December 2026 | Integrated wardrobe · 1f1b684

The thumbnail rail could collapse the model column after the photo preview integration. A bounded vertical rail restores space for both renderers. Keep photo-only checks for ordinary catalogue pages and verify lazy renderer loading for the outfit board. Local image imports must use /images/ or the served uploads route. A styling illustration in /studio/ is outside the catalogue index.

## 25 December 2026 | Bordeaux and discovery · baeb89a

Selecting a search result now retains remix locks and undo. Embedded GLB images use the CSP-compatible image decoder. Image queries reject out-of-date source addresses. Conflicting supplier photos use a matching gallery image or a labelled pending state. Open dependencies include missing fitted geometry, inaccessible supplier images, same-URL photo replacements and device testing.

## 25 December 2026 | Catalogue fitting · fdcf9a7

Swapping sandals or necklaces previously left the main reference unchanged. The selected product now drives the inset, placement and available fitting assets. Searches bypass the recommendation limit and archived items remain excluded.

## 24 December 2026 | Maison Edit · bf5d329

The cream bag retained a dark handle and both replacement bags showed the original hem. Extended mask coverage at the fingers and hem and excluded the bag from shoe blending. Rapid swaps now interrupt stale price and score animations, and undo cancels pending stylist steps. The internal link audit now recognizes GET handlers that return HTML.

## 24 December 2026 | Atelier photographs · 08ae8ef · PR #438

Replaced the rotating preview and corrected department thumbnail mismatches using stable slug mappings. Model images are curated examples. An accessory swap changes the product strip and shopping list, while the portrait represents the garment family.

## 24 December 2026 | Occasion-mapped model photos from 618d18e

- Outstanding (from the 636eaa3 entry): the other owner photos awaited a second rig + occasion mapping. Fixed: `photo-rig.ts` now ships one calibrated rig per occasion (kurta = Work, navy-dress = Evening, saree = Festive) and `LookModel` selects the matching rig by occasion. Honest non-claims: no strap on the non-casual rigs (poses are handle bags / folded arms); turnaround excluded (not a full-body portrait); poses with folded hands keep clips inside garment areas so the pose reads as worn.

## 24 December 2026 | Photoreal model image from 636eaa3

- The model was an illustrated mannequin — a 2D sticker arrangement that could never honestly read as a real person wearing pieces. Fixed: the female try-on path renders the owner's casual photo and composites pieces into the photo's geometry. Male looks keep the illustrative mannequin (no male-model photo exists; pretending otherwise would misrepresent the body).
- The old rig drew flat garment images in narrow rectangles; the new photo rig clips garments to the actual silhouette of the model photo, keeps the strap diagram consistent, and places the neck/collar, eyebrow, ear, wrist and shoe regions against measured landmarks.
- Duplicate SVG gradient/filter IDs were emitted on the photo path; defs now hold only clip paths (shared) and the mannequin renders its own defs — no collisions, no re-declaration of ids on every swap.
- Outstanding: the casual photo is the female everyday model — the other owner photos (navy dress, teal saree, pink anarkali) are not wired in; they await a second rig + occasion mapping. Promote an occasion-photo pair only when it gets its own calibration.

## 24 December 2026 | Image-intelligence outfit completion from 0e4461b

- Accessories were rendered as boxed stickers (the photo with its white background composited as one opaque rectangle). Fixed with server-side transparent cutouts plus oversize-fit scaling (`neck` ×2.0, `shades` ×1.7, `belt` ×1.25, `bag` ×1.35, `ears` ×2.6, `wrists` ×2.6, `socks` ×1.4, `feet` 1.0) and accessory clip paths.
- Shoes/feet cropped a thin mid-band of wide shoe photos (oversize 1.5 against a 120×50 clip). Simplified the feet region to clip = box with no oversize; the shoe reads as one silhouette.
- `/api/looks/cutout` was initially missing from the API authorization allowlist — the `api-authorization.guard.test.ts` failure was caught by the full suite and fixed with a written reason (`rate-limited read-only local-image GET`, no catalogue data), matching the `/api/looks` entry.
- Outstanding: the mannequin has not been visually verified against real product photos in a browser — a synthetic fixture rendered it under sharp. The fake fixture (and its test images) were removed after verification; the mannequin stays a labelled illustrative stand-in until the owner supplies the model image.

## 24 December 2026 | Outfit announcements from 043c456

The generic dress and midi/maxi narration introduced in 043c456 conflicted with the 13 garment choices from 1ab01fa. The shared style now carries its actual cut, hem and separate colours for the spoken label.

## 24 December 2026 | Alaya wardrobe from 1c476bb

A garment type was discarded before rendering. CPU swaps could disappear because transparent objects were skipped. Compound colours displaced the hem in catalogue matching. Some journal cards sent permitted retailer images through an optimizer that returned 400. The fixes also remove unnecessary full related-product rows from the client rail and resolve missing audience labels using the wardrobe category. A 120-character card title limit was also applied to full product copy. Only labels now use that limit. The catalogue sample also exposed missed tees, sarees supplied with an unstitched blouse, singular watches and single-legwear terms. Added matching cases while preserving exclusions. Check unusual layered and asymmetrical cuts against the retailer photos.

## 24 December 2026 | Complete saved outfits from e727113

Four-pick validation could hide saved combinations with five to eight supporting pieces. The page also cut off later swaps and the original grid lacked a third row. Valid larger entries still present on a device can display again. Already overwritten local entries cannot be recovered.

## 23 December 2026 | Wardrobe and 3D styling from 5e34bbf

The old 3D handoff discarded the selected accessories. Preview rendering now consumes the current outfit. Unsupported shapes keep the original photos. Limited departments can borrow related listings from elsewhere. No automatic import or invented inventory. During baseline checks some public reads timed out. Avoid treating application-only tests as a mobile speed benchmark.

## 23 December 2026 | Catalogue outfits from 41eebfc

The previous clothing rail could suggest accessories without a coordinating garment. Outfit assembly now prioritises missing garments, screens incompatible audiences and retail regions and rechecks availability before display. Added a public route exemption after a local /looks request returned the generic 404. Unrecognised products and sparse categories can still have fewer than four supporting pieces.

## 23 December 2026 | Shopping and search follow-up from f6293c7

The admin measurement ID was unused by the layout, SKU-matched imported canonical links credited the retailer, and midi styling exposed skirt pixels on the legs. Fixes include settings validation, reversible canonical handling and per-leg texture coordinates.

## 23 December 2026 | Catalogue and showroom from aef40e6

Checked the six non-toy products, three kitchen grinders, three football boots and two umbrellas against the catalogue. Wonderchef title and listing wattages conflict. Alert the shopper. Never infer the model rating. Keep AJIO links in the India market.

## 23 December 2026 | Live verification of 11a7440

Five of 12 pages repeated the same introduction in different markup. A decorative box appeared under toys, and football shoes were assigned to racket sports. Filter promotion only. Catalogue classifications still require editorial review. All three tools results were kitchen mixer grinders. Only promote departments with at least four eligible options for a comparison.

## 23 December 2026 | Shopping flow from decfbed

Reproduced a capped search presented as a total, corrupted title separators, price snapshots inside descriptions, clothing guidance on audio listings, and unrelated recommendations. Changes cover the public views. Source-level editorial accuracy and retailer availability still need individual verification.

## 22 December 2026 | Studio storefront from 89a8b8c

Replaced the generic mannequin, repaired duplicate bag projection, and corrected tablet hero overflow and the department rail ordering. Preview rooms link to the scene while populated rooms link to the catalogue.

## 22 December 2026 | Outfit Atelier product matching

Live drawer checks on 9b2d552 found children’s clothes and loafers in dress results, from prose or tags. Apply explicit title terms, exclusions and no fuzzy fallback for the four outfit tabs. Colour and length preferences rank results without claiming exact garment matches.

## 22 December 2026 | 3D showroom from 0548ac5

Verified the same 0548ac5 response on both domains and no 3D entry. Added an inline showroom, a dedicated route, header navigation, keyboard rotation and a software fallback. The model illustrates style choices and cannot predict fit or represent an exact retailer item.

## 22 December 2026 | Shopper fixes from b7bacbbb

Reproduced the mobile sheet closing while typing and the previous q value returning on clear. Found 113 product slugs beyond the comparison endpoint’s old 120-character cap across 56,954 sitemap entries. The candidate accepts the importer limit of 220 and handles missing results and request failures separately.

## 22 December 2026 | PR #419 verified live at fff340a4

The unbounded category response is resolved on production. ALY-015 remains open for original catalogue records. The follow-up addresses the homepage rail without guessing missing letters or changing stored data.

The uncompressed Fashion page fell from 405,825,450 to 282,904 bytes. Pages 1, 2 and 2,265 had 24, 24 and 13 distinct product links respectively with matching structured data. Page 2,266 returned 404.

## 22 December 2026 | Category pagination on a review branch

The category route returned an unbounded result set before enrichment and rendering. The branch adds a published, non-deleted count and paged reads with deterministic ordering. The live issue remains open until release and verification.

Branch `alaya/category-pages-20261222` is based on `d3e983c4`. Implementation `0d10e138` and test `9f2079b6` are separate from main. The isolated `node testing/category-pagination-render.cjs` check passed on Node 22.22.0. No production release or complete application test is claimed.

**Branch:** `docs/r24-4855f79-live-verified-2026-12-20` (based on `origin/main` `4855f79d`)
**Last Updated:** 2026-12-20

---

## Baseline Release & Security Issues (`ALY-*` from `origin/main` `9fe029be`)

| ID | Severity | Issue | Fix / Evidence | Status |
|---|---|---|---|---|
| ALY-001 | P0 release gate | Verify live Hostinger catalogue backup restoration & integrity preservation on real offsite bytes | Isolated restore drill passed end-to-end on `db/2026-12-11T160509-be1924e9/` (`restore-offsite-backup.mjs`: `3/3` parts SHA-256 + byte verified, `427,147,264` B restored SQLite, `integrityCheck: ok`; `verify-production-snapshot.mjs`: `productsTotalAlive: 57636`, `categories: 453`, `brands: 1231`, `0` dup slugs; isolated `598f30e8` boot smoke `200` on `/`, `/collections`, `/product/...`, `/admin/login`; temp copy deleted) | **COMPLETED AND VERIFIED** (offsite restore drill passed; live host remains external) |
| ALY-002 | P0 release gate | Production Hostinger `/uploads` binary inventory absent in workspace | Protected referenced-media `409 Conflict` lock verified in isolation (`src/app/api/media/route.ts`, `src/lib/media-usage.ts`); live assets remain external | **BLOCKED BY EXTERNAL RESOURCE** |
| ALY-003 | P1 release gate | Active production DB/runtime environment & deployment identity unverified in workspace | Preserved local SQLite/PG boundary; production host `.env` unavailable locally | **BLOCKED BY EXTERNAL RESOURCE** |
| ALY-004 | P2 | Admin login input `type="email"` blocked usernames | Switched to `type="text" inputMode="email"` with `autoComplete="username"` (`src/components/admin/AdminShell.tsx`); verified username/email login in Chromium CDP (`scripts/cdp-full-qa.mjs`) | **COMPLETED AND VERIFIED** |
| ALY-005 | P2 | Admin logout used History API only | Changed logout to `window.location.replace('/admin/login')` after `logoutAndInvalidateSession()` (`src/components/admin/AdminShell.tsx`) | **COMPLETED AND VERIFIED** |
| ALY-006 | P2 | Admin sidebar exposed 25 flat links | Consolidated into `Overview` + 8 collapsible business groups (`src/components/admin/AdminShell.tsx`); verified by `src/lib/__tests__/admin-navigation-simplification.guard.test.ts` | **COMPLETED AND VERIFIED** |
| ALY-007 | P2 | Search effect cleanup referenced mutable ref | Captured effect-local `requestGate` (`src/app/(public)/search/SearchClient.tsx`) | **COMPLETED AND VERIFIED** |
| ALY-008 | P3 | `/privacy` alias returns 404 (declared canonical legal path is `/privacy-policy`) | `/privacy-policy`, `/terms`, `/affiliate-disclosure`, `/cookie-policy` verified HTTP `200` in Chromium CDP (`scripts/cdp-full-qa.mjs`) | Deliberately deferred |
| ALY-009 | P2 | Contract test server needed pre-built `.next` output | Verified `npm run build` (`Next.js 16.5.3`) + full Jest run (`npm test -- --maxWorkers=4`) | **COMPLETED AND VERIFIED** |
| ALY-010 | P2 | Clean-tree `.build-identity.json` verification fails on dirty worktrees by design | Bake clean `.build-identity.json` (`scripts/bake-committed-identity.mjs`) and verify `committed-identity.guard.test.ts` + `build-identity-baked.guard.test.ts` on clean `HEAD` | **COMPLETED AND VERIFIED** |
| ALY-011 | P0 security | Broad `anon` / `authenticated` table privileges on Supabase `public` tables | Closed via Supabase migrations `20261217135614_restrict_public_api_roles_20261217.sql` and `20261217135749_disable_public_api_schema_access.sql` (`supabase/migrations/`); verified by `src/lib/__tests__/supabase-public-role-hardening.test.ts` and `docs/PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md` | **COMPLETED AND VERIFIED** |
| ALY-012 | P1 | Supabase Auth `site_url` pointed to `http://localhost:3000` with empty redirect allow-list | Updated to `site_url=https://alayainsider.com` and `uri_allow_list=https://alayainsider.com/**`, confirmed via read-back (`docs/PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md`) | **COMPLETED AND VERIFIED** |
| ALY-013 | P1 | Private Supabase backup bucket holds multipart objects without downloaded byte checksums/restore proof | Seed-parts upload fix (`src/lib/offsite-backup.ts`) verified across Dec-19 (`db/2026-12-19T052838-b9575ec4/`) and Dec-20 renewal (`db/2026-12-20T060954-984253f3/manifest.json`, `3` db parts + `10` seed parts, `100,047,706` B, `57,636` products == live `57,636`) with `backup.lastRun.ok: true` (`06:09:54.871Z`) and `backup.verification.verified: true` (`06:11:16.605Z`, horizon `~2026-12-21T12:11:16Z`) on both apex and `www` | **COMPLETED AND VERIFIED** |
| ALY-014 | P1 | Active zero-product collections displayed publicly as destinations | Filtered `Number(c.product_count) > 0` on `/` (`src/app/(public)/page.tsx`) & `/collections` (`src/app/(public)/collections/(index)/page.tsx`) and excluded from sitemap (`src/lib/sitemap-entries.ts`); verified live in `scripts/verify-live-deploy.mjs` (`collections_non_empty: PASS, zeroProductLabels=0`) & `scripts/cdp-full-qa.mjs` | **COMPLETED AND VERIFIED** |
| ALY-015 | P2 | Live catalogue product titles contain mojibake replacement characters (`U+FFFD`) | Guard (`product-mojibake-guard.test.ts`) + Dec-11 dry-run verified (`totalAffected: 23`, `safeStripCount: 21`, `needsManualReviewCount: 2`, `appliedCount: 0`); live `/api/version` & `verify-live-deploy.mjs` on `4855f79d` confirm legacy `U+FFFD` remains on `/` (`hasFFFD=true`). Fresh Dec-20 (`db/2026-12-20T060954-984253f3/`) restore/dry-run locally blocked (`only .env.example`, no `SUPABASE|ALAYA|BACKUP` env vars); server-side owner `--apply` awaits host execution (`ALAYA_SNAPSHOT_VERIFIED=1`) | **BLOCKED BY EXTERNAL RESOURCE** (Dec-11 dry-run complete; Dec-20 creds & host apply pending) |
| ALY-016 | P2 | Repeated products across homepage sections (`Trending`, `Most clicked`, `The Alaya Edit`) | Deduplicated homepage rails via `shownProductIds` in `src/app/(public)/page.tsx` and verified live (`scripts/verify-live-deploy.mjs`: `railsChecked=3 repeatedSlugs=none`) | **COMPLETED AND VERIFIED** |
| ALY-017 | P1 ops | GitHub Actions remote billing disabled (hosted CI jobs never start) | Billing restored and hosted CI/SAST/CodeQL/Archive verified passing on `main` (`062dce3e` / PR #405 merged) | **COMPLETED AND VERIFIED** |
| ALY-018 | P0 ops | Discovery cron `HTTP 307` timeout (`~55–61s`) caused by unbounded `pace()` exceeding 20s slice budget | Overnight scheduled proofs on `e870a471`: `50507327323`, `50531665441`, `50550790272`, `50599088571` (`07:57:35Z` `HTTP/2 200`, R1 `elapsedMs: 20332` `embedded: 100` `text.indexed: 5503`, R2 `20374ms`); `1` transient timeout `50567069573` (`01:50:35Z`, 120s curl timeout `HTTP 000000`, not `307`, auto-recovered). `lastRunAt: 2026-12-20T07:58:21.708Z` (`51,451` waiting — down `400` from `51,851`; quota-paced, index not complete) | **COMPLETED AND VERIFIED** |
| ALY-019 | P1 | Discovery "Index now" press could run all 30 rounds while the provider refused every slice — spinning for tens of minutes and ending with an honest "0 indexed this press" verdict instead of stopping early | The press loop now counts consecutive refused slices (`MAX_CONSECUTIVE_REFUSED = 5`) and stops honestly at that point: `stopped = 'provider-refused'`, and the summary reports exactly what the press did — `Indexed N products …` or `This press stopped before it could index anything …`, followed by the coverage honest count of what is still waiting and a note that the schedule finishes the remainder. A progress-making round (`moved > 0`) resets the refusal streak. UI-only change; runner, persistence, and quota behavior unchanged | **COMPLETED** (awaiting verification on deploy) |

---

## Round-1 & Round-2 Application Repairs (`BUG-001`–`BUG-033`)

- **BUG-001 / BUG-002 / BUG-003 / BUG-004 [P0] (`product-purge.ts`, `products/[id]/route.ts`, `import-link/route.ts`, `affiliate-health.ts`)**: **COMPLETED AND VERIFIED** — Stripped purged product slugs cleanly (`src/lib/product-purge.ts`), deleted `supplier_signals`/`product_market_sync`, preserved partial `PUT` fields/concurrency (`src/app/api/admin/products/[id]/route.ts`), enforced `permissions.products` (`src/app/api/admin/products/import-link/route.ts`), and blocked private/loopback SSRF redirects (`src/lib/affiliate-health.ts`, `src/lib/remote-fetch-guard.ts`). Verified via `e2e-synthetic-catalogue.test.ts`, `purge-drops.guard.test.ts`, and `affiliate-health.guard.test.ts`.
- **BUG-006 / BUG-007 / BUG-023 [P0] (`src/proxy.ts`, `/api/collections/[id]`, auth endpoints)**: **COMPLETED AND VERIFIED** — Enforced `WHERE id = ? AND is_active = 1` in `src/proxy.ts`, restored `/api/admin/collections/[id]` auth gating, added self/last-`super_admin` guards in `/api/users/[id]`, and verified `401` on unauthenticated `/api/admin/products` (`scripts/cdp-full-qa.mjs`).
- **BUG-008 / BUG-024 / BUG-030 [P1] (Cross-platform Jest fixes & CI portability)**: **COMPLETED AND VERIFIED** — Unified SQLite handle tracking on `require('fs').__alayaOpenDbs` (`src/lib/db.ts`), added `testing/find-python.ts`, replaced bash CI scripts with `scripts/ci-failure-annotations.mjs`, replaced GNU-only `tar` flags in `scripts/make-deploy-archive.mjs`, fixed Windows `pathToFileURL` in `committed-identity.guard.test.ts`, added AppContainer symlink fallback in `predeploy-backup.guard.test.ts`, replaced `/tmp/` with `os.tmpdir()` in `import-budget-panel.guard.test.ts`, updated `overrides.guard.test.ts` to match PR #399's `nodemailer` `10.6.7`, and enabled `--experimental-vm-modules` on `package.json` `test` for `@electric-sql/pglite`.
- **BUG-009 / BUG-027 / BUG-028 [P1] (Worldwide & India affiliate routing, multi-retailer selector & private-host block)**: **COMPLETED AND VERIFIED** — Blocked `localhost`, RFC1918 LAN IPs, link-local IPs, `.local`/`.internal`, and single-label hosts in `src/lib/outbound-url.ts`; rendered validated `additional_retailers` in `src/components/public/DestinationSelector.tsx`; verified `/go/` redirects (`302`/`307`) and exact `+1` click increment in `scripts/cdp-full-qa.mjs` & `e2e-synthetic-catalogue.test.ts`.
- **BUG-013 / BUG-014 / BUG-018 / BUG-029 [P1/P2] (Admin Overview links, Media `409` reference protection, Comparisons/Links/Settings CRUD)**: **COMPLETED AND VERIFIED** — Fixed Top Products edit links by `p.id` (`src/app/admin/page.tsx`), enforced `409 Conflict` deleting `in_use` media without `force: true` (`src/app/api/media/route.ts`, `src/lib/media-usage.ts`), added `/api/admin/article-categories`, `/api/admin/comparisons/[id]`, `/api/admin/affiliate-links/[id]`, and fixed `NaN%` analytics widths (`src/app/admin/analytics/page.tsx`).
- **BUG-016 / BUG-017 / BUG-021 / BUG-022 / BUG-026 [P1/P2/P3] (Storefront duplicates, internal labels, SEO schema XSS, mobile dots)**: **COMPLETED AND VERIFIED** — Removed `Edit 01` (`src/app/(public)/page.tsx`, `unit-lookbook.guard.test.ts`), `Collection 01` (`CollectionCard.tsx`), duplicate `Header.tsx` controls, duplicate `ProductsControls.tsx` filter IDs, unconfigured footer social icons (`Footer.tsx`), nested `<main>` on `/discover`, and `375px` carousel dot overflow (`globals.css`); guarded draft journal metadata (`journal/[slug]/page.tsx`) and empty brand indexing (`brand/[slug]/page.tsx`) + migrated JSON-LD to `safeJsonLd`.
- **BUG-025 / BUG-031 [P1] (Memory & `200,000`-Row Catalogue Scalability + Streaming CSV Export)**: **COMPLETED AND VERIFIED**
  - Fixed `queueSeedRefresh` debounce (`src/lib/persisted-seed.ts`, `import-leak.guard.test.ts`).
  - Eliminated `O(N^2)` full-table `findBinnedProduct` scan and `O(N)` per-update Map loop in `src/lib/import-apply.ts`; upgraded FTS5 `product_search` triggers (`src/lib/schema.ts`) from `WHERE pid = old.id` linear scan to `O(log N)` `WHERE rowid = old.rowid`; added streaming auth-gated CSV export (`src/app/api/admin/products/export/route.ts`, `src/lib/csv-escape.ts`).
  - **Verification:** Uninterrupted `scripts/bench-200k-csv.ts` inserted `200,000` rows in `104,530 ms`, rejected `2` invalid rows, retried `5,000` rows in `4,685 ms` (`0` duplicates), and exported `200,000` rows (`8.8 MiB`) in `797 ms` (`+0.1 MiB` RSS delta).
- **BUG-032 / BUG-033 [P2] (Admin CLS, Draft Prefetch `404`, Accessibility & Login Error Surface)**: **COMPLETED AND VERIFIED**
  - Added layout-matched checking skeleton and `AdminWriteError` error message surfacing in `src/components/admin/AdminShell.tsx`.
  - Stabilized `Business Health` placeholder on `src/app/admin/page.tsx`, collapsed diagnostic banners/buttons into `<details>` + `min-h-[540px]` table + disabled unpublished `<Link>` prefetch (`404` eliminated) on `src/app/admin/products/page.tsx`, stabilized `affiliate-links/page.tsx` & `settings/page.tsx` skeletons, and added explicit labels across admin & `/discover`.
  - **Verification:** `scripts/cdp-full-qa.mjs` measured `cls: 0` (`/admin/products`), `0.0001` (`/admin/settings`, `/admin/media`), `0.0463` (`/admin`), `0.0583` (`/admin/affiliate-links`), `0` console/network errors, `0` unlabelled inputs, and `0` horizontal overflow across `375`–`1440` px.
- **BUG-034 [P1] (`src/lib/__tests__/admin-revenue.guard.test.ts`)**: **COMPLETED AND VERIFIED** — Replaced fixed `2026-11-20`/`2026-11-01` click fixtures (which expired past SQLite's `datetime('now', '-30 days')` cutoff on `2026-12-20`) with runtime-relative `utcAtDaysAgo()` timestamps and dynamic `+330m` `expectedIstDay()` assertions, without modifying `src/lib/admin-revenue.ts`.

## 2026-12-26 | Shopping quality on 5b094c1

See [release scope and checks](SHOPPING-QUALITY-DEC26.md).


## Insider Letter · 2026-12-31 · PR #489

Addressed the signup route saving addresses without sending mail. Failed confirmations remain pending, with retries for up to 24 hours when SMTP is configured.

## Product discovery · 2027-01-01 · base 752fadd

The public Marshall speaker suggested a backpack and bedside lamp. Narrowed the candidate pool to audio accessories and removed stale discount badges.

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

Removed duplicate related-product heading and permanent style-gallery emphasis. Added accessible horizontal navigation controls.
