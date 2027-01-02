# Test results — ALAYA INSIDER

## 2027-01-02 · Live catalogue indexes

Base 8ed6893. Query plans are asserted on a disposable database, including an upgrade from the previous index set and a second start-up.
## 2027-01-02 · Brand pages, empty searches and shopper actions

Base 8ed6893. Brand facts, structured data and event privacy are covered by brand-summary.test.ts and shopping-metrics.test.ts.

## 2027-01-02 · Pre-deploy copy retention

Base 0a1aab2. Retention cases cover unset and invalid settings, newest-first selection, unrelated files and an unverified new copy. Run on disposable directories only.

## 2027-01-02 · Off-site snapshot compression

Base 0a1aab2. 14 backup and snapshot suites passed, 160 tests, including gunzip and checksum of the uploaded snapshot. TypeScript and changed-file lint clean. No live upload was run.

## 2027-01-02 · vCommission product sub-ID

Base 0a1aab2. TypeScript and full lint clean. 193 focused tests passed. Full Jest: 3,931 passed, 141 skipped, 2 failed in committed-identity.guard because the identity had not yet been baked for the new tree.


## 2026-12-26 · Catalogue photo matching

Ten local discovery and auto-sync suites passed, 85 tests. TypeScript and changed-file lint clean. Production before release returned unrelated top, sandals and cosmetics for green dress photo.


## 2026-12-26 · Garment fit and catalogue review

Local TypeScript and changed-file lint passed. Selected Jest run passed 61 tests with 47 skipped. Chromium WebGL sampled the standing rig from five views including a wrap dress, loafers, trainers and jacket. Ten storefront pages responded with one H1 each.


## 2026-12-26 · Default 3D outfit viewer

53 focused tests passed on base 5b094c1. The catalogue preview test now checks both storefront surfaces, default links, explicit photos and absence of the collage.


## 2026-12-26 · Browser fabric sampling

40 targeted checks passed. Chromium rejected a changed URL and decoded a 36 by 36 patch on the verified green dress in the fallback test.


## 2026-12-26 · Generated garment previews

On base 1a42549, exercise all clothing roles, SKU-independent cut selection, swatch rejection and changes during fetch. Chromium smoke checks include the Bordeaux rig with wrap dress, denim, pleats and kurta.


## 2026-12-26 · Discovery schedule recovery

Regression cases cover missed schedules, competing workers, cooldowns and concurrent admin requests. Transport simulations cover timeouts before and after send, connection failure, TLS refusal and success.


## 2026-12-26 · Compact supplier lookup

26 focused assertions passed. A synthetic 56,954-item benchmark resolved all shifted IDs with a retained heap delta of 3.9 MB versus 10.2 MB previously.


## 2026-12-26 · Catalogue continuity

The 57 targeted checks covered supplier ID recovery, withdrawing a source, hybrid ranking, cooldown bypass, fitted assets, outfits and the import boundary.


## 2026-12-26 · Discovery and Bordeaux R5

The optional 3D study uses the current selection and checks fitted inventory. Amazon India reconciliation now uses affiliate URLs like the price refresher. The regression fixture uses in-memory SQLite.
114 checks passed in 16 focused Jest suites, including a second invocation during a simulated provider cooldown with no additional text request.


## 25 December 2026 | Supplier photo indexing after 9d8fc71

The 9d8fc71 production build passed 3,591 tests with 133 skipped and one pending. The subsequent supplier and route checks passed 13 tests against the new worker. The isolated run checked ID filtering, stale URL rejection, retries and archiving.

## 25 December 2026 | Integrated wardrobe · 1f1b684

The Next.js production build generated 93 pages. ESLint passed, including a separate run on the updated photo guard. A 390 px Chromium test exposed the viewer collapsing during integration. With the rail fix, the canvas measured 289 × 433 CSS pixels. Changing a necklace kept the pinned footwear, undo restored the necklace and both photo modes opened. Content fit at 390 and 1360 px.

In a disposable production-mode SQLite app the background worker indexed five new /images/products/ photos automatically. Each exact photo returned its own product first via multipart POST to /api/discover. Five /studio/ illustration paths were excluded by the local file allowlist. These are controlled checks, not an accuracy measure for arbitrary shopper photos or supplier URLs. External advertising was blocked during the browser check.

Run the committed identity guard after baking the final tree. Run the mocked backup tests separately if concurrent compilation causes their five-second timeout.

## 25 December 2026 | Bordeaux and discovery · baeb89a

In an isolated SQLite fixture, 54,350 eligible synthetic product IDs resolved and a subsequent insert appeared in search. The image reader returned 60,002 synthetic vector rows including the last import. This measures capacity, not visual accuracy or live inventory. A real-image regression used a re-encoded product photo. Chromium rendering confirmed the CSP-compatible texture path with the Bordeaux Lite rig. Physical iOS and Android devices have not been tested.

## 25 December 2026 | Catalogue fitting · fdcf9a7

Production build, type checks and lint succeeded. 3,549 tests passed, 130 skipped and one pending. Local Chromium checked shoe and necklace swaps, undo, a fresh chain import, and widths from 320 to 1366 px. Temporary GLB fixtures verified the loading and replacement of selected scene files. No visual fit or realism claim is made.

## 24 December 2026 | Maison Edit · bf5d329

Production build, TypeScript, and lint succeeded. The initial link audit missed standalone HTML handlers, and version checks ran during compilation. The full rerun after the build passed 3,547 tests in 394 suites with 130 skipped and one pending. Chromium tested all 81 photo compositions, the five presets, sample bag, interrupted swaps, undo, filters, room mode and layouts from 320 to 1920 pixels. Both the atelier launch and return link worked. The final browser harness polled the page directly to honor the script policy.

## 24 December 2026 | Atelier photographs · 08ae8ef · PR #438

Production build, lint, route generation and TypeScript passed. The first full run passed 3,533 tests with 133 skipped and one pending. Eight URL tests initially timed out when the sandbox blocked interface discovery. All eight passed unchanged after starting the local Next server with --hostname 127.0.0.1. All 75 focused tests in seven suites passed, including the isolated backup check. Local Chromium checked 10 starting looks, 15 departments, all four occasions, zoom and photo toggling at widths of 320, 390, 768 and 1366 px. A second run confirmed an actual bag swap, undo, remix, saved-look recovery, a shared URL and the home department link using synthetic fixtures. No model downloads or page exceptions occurred on the final browser run.

## 24 December 2026 | Occasion-mapped model photos from 618d18e

- Focused suites on the occasion-mapped change (`npm test -- --maxWorkers=1 photo-rig`): 21/21 (every occasion maps to a distinct calibrated photo; every occasion rig renders every slot role into boxes inside the 800×1200 viewBox; only Everyday draws a shoulder strap; occasion geometry differs per photo; male looks keep the mannequin on all occasions; `LookModel` renders the occasion photo with that occasion's aria label).
- `npx tsc --noEmit` and `npx eslint .` clean before commit; `next typegen` clean.
- Full suite (with `supabase-public-role-hardening` excluded — see below): 391 passed suites / 3 failed tests — the 2 `committed-identity` failures are the stale pre-commit manifest (re-baked after this commit) and the 1 `admin-product-taxonomy` round-trip failure is the empty `data/alaya.db` in this sandbox (expected, not a code regression). Re-verified in a clean checkout after the docs + identity bake commits.

## 24 December 2026 | Photoreal model image from 636eaa3

- Focused suites on the photo feature (`npm test -- --maxWorkers=1 photo-rig model-rig`): photo-rig 11/11 (every role maps to a region; boxes/clips inside viewBox; accessory regions get cutout treatment, garments do not; earrings→two boxes, watch→one; causal ensemble stack order; dedupe; describePhotoLook; LookModel photo path renders photo + worn pieces + accessible summary; a dress hides the feet under it; male looks never render the casual photo; broken images degrade), model-rig 9/9 unchanged.
- `npx tsc --noEmit` and `npx eslint .` clean; `next typegen` clean.
- Full suite on the clean committed tree (`npm test -- --maxWorkers=2`): 3541 tests passed, 0 failed (one pre-existing flake observed on `committed-identity` before the identity re-bake — bake then re-verify).

## 24 December 2026 | Image-intelligence outfit completion from 0e4461b

- Focused suites on the feature commit (`npm test -- --maxWorkers=1 image-cutout model-rig cutout-route`): `image-cutout.test.ts` 3/3 (interior-white preserved; real PNG cutout inside `public/`; traversal/absolute-URL refusal), `model-rig.test.ts` 9/9 (every role maps to a region; boxes/clips inside viewBox; gender-aware garment clips; earrings→two boxes, watch→one; stack order; dedupe; `describeLook`; SSR render; empty wardrobe), `cutout-route.test.ts` 3/3 (transparent webp served; 404 on missing/over-long/traversal/absolute; 429 when rate-limited). 15 tests across 3 suites.
- Guard + identity re-check after the commit: `api-authorization.guard.test.ts` 9/9 with the written cutout-route reason; `committed-identity.guard.test.ts` 4/4 after re-baking `.build-identity.json` (`1a5632a`).
- Full suite on the clean committed tree (`npm test -- --maxWorkers=2`): **393 suites passed, 12 skipped, 3534 tests passed, 141 skipped, 1 todo, 0 failed** (`3676` total).
- `npx next typegen` + `npx tsc --noEmit` clean; `eslint .` 0 errors 0 warnings.
- Visual verification: `renderToStaticMarkup` of `LookModel` rasterised via sharp at 220 dpi — the completed male outfit (white shirt / navy trousers / white sneakers / brown belt / silver watch / black shades / black socks) and female outfit (saffron dress / black heels / beige clutch / gold stud earrings) both render with correct region filters, stacking and garment clips. Garments and accessories are visible in every slot; accessory transparency was verified by the unit tests (sharp's SVG rasterizer cannot embed webp, so geometry-only renders used the original PNGs).

## 24 December 2026 | Outfit announcements from 043c456

On 9014470, 3,525 tests passed, 130 were skipped and one was pending. Both hosts served 1ab01fa with 57,636 non-deleted products. A local browser checked 363 clothing meshes from 1,000 real product titles. On top of 043c456, 70 focused tests in eight suites passed, covering the accessible text of all 13 cuts.

## 24 December 2026 | Alaya wardrobe from 1c476bb

The e97eccc candidate passed the production build and 3,503 tests in 389 suites, with 141 tests skipped and one todo. Local Chromium checks used 1400 px WebGL and 390 px software rendering, including side view, colour changes, save, restore, expanded view, switching models and mini hem. The offline model export contained 44 meshes and eight images. An external ad request failed in the local test environment. Candidate f5832cd then passed 3,516 tests across 391 suites with the temporary local loopback adapter. Checked 320, 390, 768, 900 and 1440 px, 13 different render outputs, all four occasions, product links and retry after a failed model download. Three focused suites passed 25 tests after correcting the length limit on product descriptions. Candidate efa39bf passed local lint, build, 3,518 tests and all four GitHub workflows. A sample of 1,000 distinct public fashion listings prompted additional matching checks. All 50 focused tests passed after the vocabulary changes.

## 24 December 2026 | Complete saved outfits from e727113

39 targeted tests in five suites passed, including a nine-piece selection with a last-slot swap and a maximum-length transfer of 40 looks. Full-suite checks are attached to the candidate.

## 23 December 2026 | Wardrobe and 3D styling from 5e34bbf

On base 5e34bbf, seven focused suites passed with 59 tests. Chromium verified interaction and a two-profile QR payload transfer using isolated local products, including pinned remix, undo, saved picks, duplicate-safe transfer data and personalised choice. Layout checks covered 320, 390, 768 and 1440 px. The final candidate checks record the complete suite.

## 23 December 2026 | Catalogue outfits from 41eebfc

Local production build and TypeScript passed. Chromium confirmed the outfit view at 320, 390, 768 and 1440 px, including swap, pin, remix, undo, save, share and reopen with local placeholder photos. 48 tests passed across seven targeted suites including outfit and setup coverage. A disposable 54,230-row repeated-sample SQLite benchmark dropped from about 1.52 s to 0.36 s for first assembly with the subcategory limit. This is a local microbenchmark. Full lint passed. The first full run on 25d752a flagged the new public path in the authorization inventory. Added a reason for the anonymous read-only endpoint. The guard and outfit retest passed all 15 tests. Additional Chromium checks passed for keyboard cancellation, removal, unavailable saved items and blocked storage and clipboard. See the final candidate checks for full-suite results.

## 23 December 2026 | Shopping and search follow-up from f6293c7

104 focused tests passed in 9 suites. Tested filtering, out-of-range pagination, revision changes, draft exclusion, canonical rollback and style defaults on isolated fixtures. The production build and full suite for the published commit run in CI.

## 23 December 2026 | Catalogue and showroom from aef40e6

77 focused tests passed in 12 suites. Coverage includes manual edit preservation, transaction rollback, repeated boots, draft exclusion, audience and active retailer filtering. Full checks run against the PR commit.

## 23 December 2026 | Live verification of 11a7440

#425 passed 3,460 tests (133 skipped, one todo), four workflows and seven deployment checks. The same 12 sponsored URLs were preserved. Jest logged a scheduler callback during teardown. All four targeted mojibake tests passed in isolation. Follow-up tests passed in three suites (15 tests).

## 23 December 2026 | Shopping flow from decfbed

The pre-release production build compiled. Nine focused Jest suites passed with 77 tests and 30 skipped. Synthetic Chromium checks exercised the homepage, saved products, compare, catalogue filters and electronics drawer. QA found a damaged separator in the shortlist and conflicting merchant labels on a mixed fixture, both addressed. Final results are recorded on the PR commit.

## 22 December 2026 | Studio storefront from 89a8b8c

Local webpack build and 93 static pages compiled. Seven model and matching tests passed. Chromium exercised both models, wardrobe storage and menswear results on a synthetic database. Final release checks belong to the PR workflow run.

## 22 December 2026 | Outfit Atelier product matching

#422 passed all four CI workflows, including 3,453 tests, with 133 skipped and one todo. Verified all 40 styles produced distinct renders and all 15 scenes rendered in software. Seven production deployment checks passed. The matching follow-up passed six focused suites (22 tests).

## 22 December 2026 | 3D showroom from 0548ac5

Focused tests from 0548ac5 plus the new showroom changes passed (92 existing tests and three new mapping and look checks, 45 skipped). Type generation, TypeScript and ESLint completed without code diagnostics. The pull request tracks the production build, browser tests and full CI.

## 22 December 2026 | Shopper fixes from b7bacbbb

Against baseline b7bacbbb, 11 focused suites passed (98 tests), including 11,520 form combinations in a single regression test. Browser testing, full CI and production checks are tracked with the pull request.

## 22 December 2026 | PR #419 verified live at fff340a4

PR #419 passed CI on 18f371c0 with 379 suites and 3,445 tests passing, 133 skipped and one todo. A separate local parallel run reported failures in secret rotation and two PostgreSQL suites. The production build returned 24, 24 and 13 results across 61 staging products for IN and US. The 54,349-row synthetic regression passed.

The uncompressed Fashion page fell from 405,825,450 to 282,904 bytes. Pages 1, 2 and 2,265 had 24, 24 and 13 distinct product links respectively with matching structured data. Page 2,266 returned 404.

## 22 December 2026 | Category pagination on a review branch

The Node 22.22.0 synthetic test passed against 54,349 eligible rows, one draft and one deleted row, plus empty and single-product categories. It exercises SQLite, React markup, page boundaries, invalid requests and metadata with mocked services. Full Next.js build, type-check, lint, Jest and PostgreSQL verification remain outstanding.

Branch `alaya/category-pages-20261222` is based on `d3e983c4`. Implementation `0d10e138` and test `9f2079b6` are separate from main. The isolated `node testing/category-pagination-render.cjs` check passed on Node 22.22.0. No production release or complete application test is claimed.

**Updated:** 2026-12-18 · Branch `repair/autonomous-platform-r2-2026-12-18` (based cleanly on `origin/main` `9fe029be`)

> Note: Prior Dec-17 baseline history from `origin/main` (`9fe029be`) is preserved below in Section 3. Section 1 & Section 2 record the Round-2 verification runs; the exact PR-head verification outputs (`npx tsc --noEmit`, `npm run lint`, `npm test -- --maxWorkers=4`, `npm run build`) run on the final baked commit SHA are posted verbatim in the Round-2 GitHub PR body.

---

## 1. Uninterrupted 200,000-Row CSV Scalability & Streaming Export (`scripts/bench-200k-csv.ts`)

Executed uninterrupted against an isolated temporary SQLite database under `os.tmpdir()`:

```text
[200k-bench] uploaded=50000/200000 elapsedMs=19859 rssMiB=357
[200k-bench] uploaded=100000/200000 elapsedMs=40651 rssMiB=456.1
[200k-bench] uploaded=150000/200000 elapsedMs=65578 rssMiB=647.3
[200k-bench] uploaded=200000/200000 elapsedMs=104530 rssMiB=851.2
[200k-bench] retryParsed=305ms rows=5000
[200k-bench] retryIdentity=1599ms aliveIn=200000 rssMiB=803.1
[200k-bench] retryDone loopMs=2781 retryMs=4685 retryUpdated=5000 rssMiB=804.1
{
  "totalValidTarget": 200000,
  "totalSlices": 41,
  "totalInserted": 200000,
  "intentionalErrorRowsFailed": 2,
  "importMs": 104530,
  "retryChunkRows": 5000,
  "retryUpdated": 5000,
  "retryCreatedDuplicates": 0,
  "retryMs": 4685,
  "dbCountAfterRetry": 200000,
  "exportedRows": 200000,
  "exportedMiB": 8.8,
  "exportMs": 797,
  "rssStartMiB": 102.9,
  "peakImportRssMiB": 851.2,
  "preExportRssMiB": 804.1,
  "postExportRssMiB": 804.2,
  "safeChunkAt200k_1GiB": 0
}
```

---

## 2. Full Headless Chromium CDP Browser QA (`scripts/cdp-full-qa.mjs`)

Executed against the Next.js `16.5.3` built app + isolated synthetic SQLite catalogue (`testing/seed-synthetic-preview.mjs`, exit code `0`, `1m21s`):

- **Public & legal routes (`23` routes):** `/`, `/products`, `/categories`, `/category/electronics`, `/search?q=Kettle`, `/product/nordic-form-pour-over-kettle`, `/product/multi-retailer-mechanical-keyboard`, `/product/broken-destination-qa-fixture`, `/collections`, `/collections/studio-desk-essentials`, `/brands`, `/brand/nordic-form`, `/compare`, `/compare/global-desk-audio-vs-india-lighting`, `/discover`, `/journal`, `/about`, `/contact`, `/privacy-policy`, `/terms`, `/affiliate-disclosure`, `/cookie-policy`, `/saved` — all `overflow: false`, `brokenImgs: 0`, `errors: 0`, `failedNet: []`, `cls <= 0.0188`, `lcpMs <= 1488`, `ttfbMs <= 409`, `mainCount: 1`, `h1Count: 1`, `missingAltImgs: 0`, `unlabelledButtons: 0`, `unlabelledInputs: []`, valid JSON-LD `@graph`, `noindex, follow` on `/search`, `/discover`, `/saved`.
- **Empty-collection & rail checks (`ALY-014`):** `populatedOnCollections: true`, `emptyHiddenOnCollections: true`, `emptyHiddenOnHome: true`, `emptyCollectionDirectStatus: 200`.
- **Affiliate journey & SEO feeds:** `#buy-in` (`amazon.in`), `#buy-us` (`amazon.com`), `goGlobalStatus: 302` (`https://www.amazon.com/dp/B09K3M4N11?tag=alayainsider-20`), `goDraftStatus: 307` (`http://localhost:3111/`), `clickApiStatus: 200`, `clicksBeforeGoAndBeacon: 0`, `clicksAfterGoAndBeacon: 1`, `sitemapHasDraft: false`, `sitemapHasGlobal: true`, `robotsDisallowsAdmin: true`.
- **Security & Admin login:** `unauthAdminApiStatus: 401`, `badLoginRefused: true`, `loginResult: { "loggedIn": true, "path": "/admin" }`.
- **Admin CLS & a11y (`1440x900`):** `/admin` (`cls: 0.0463`), `/admin/products` (`cls: 0`), `/admin/affiliate-links` (`cls: 0.0583`), `/admin/settings` (`cls: 0.0001`), `/admin/media` (`cls: 0.0001`), `/admin/automations` (`cls: 0.0048`) — all `overflow: false`, `errors: 0`, `failedNet: []`, `unlabelledInputs: []`.
- **Responsive admin widths (`375x812`, `390x844`, `768x1024`, `1024x768`):** `/admin/products` & `/admin/affiliate-links` all `overflow: false`, `cls <= 0.0489`.
- **Admin Edit, Validation Failure Gate & Publish:** `validationErrShown: true`, `publishBlockedUntilSeoFilled: true`, `dbAfterPublish: { "status": "published", "name": "Verified Published Studio Lamp" }`, `publicStatusAfterPublish: 200`, `publicContainsNewName: true`.
- **Keyboard accessibility:** First Tab stop `{ "tag": "A", "text": "Skip to content" }`.

---

## 3. Focused Round-2 Regression & Preserved Dec-17 Baseline (`origin/main` `9fe029be`)

- **Focused R2 Regression (`npm test -- --runInBand src/lib/__tests__/biba-store-link.test.ts src/lib/__tests__/admin-navigation-simplification.guard.test.ts src/lib/__tests__/e2e-synthetic-catalogue.test.ts src/lib/__tests__/automation-and-assistant.test.ts src/lib/__tests__/unit-lookbook.guard.test.ts`):** `5/5` suites (`33/33` tests) passed in `12.728s`.
- **Full PR-head TypeScript, ESLint (`0` warnings), Next `16.5.3` build (`93` routes), and full Jest suite (`npm test -- --maxWorkers=4`) outputs:** Executed directly on the clean baked HEAD commit and included verbatim in the GitHub PR description.
- **Preserved `origin/main` (`9fe029be`) baseline checks:** Clean `git archive HEAD` verified `2,248` files; closed `ALY-011` (`supabase-public-role-hardening.test.ts`) and `ALY-012` (verified in `docs/PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md`).

## 2026-12-26 | Shopping quality on 5b094c1

See [release scope and checks](SHOPPING-QUALITY-DEC26.md).


## Insider Letter · 2026-12-31 · PR #489

Node 22 isolated SQLite tests passed for opt-in, duplicate signup, expiration, concurrent welcome claims, weekly delivery, failed confirmation retry and unsubscribe. GitHub production build passed at 1d62815 before scheduler integration. No customer messages sent.

## Product discovery · 2027-01-01 · base 752fadd

37 targeted tests passed on Node 22. Type checking and targeted lint passed. Both live sitemap parts parsed with 58,291 distinct locations. This count does not measure indexing.

Follow-up to 57cd982 (local build passed). Reproduced sandals for “power bank” on production. Added compound noun and accessory filtering in product-search-relevance, with 73 cross-department tests passing on isolated data. Targeted lint and type check passed. No catalogue writes. Live verification pending.

CI at 1f76893 reported 3,856 passing and one failing year-dependent title assertion on January 1. Anchored the fixture and added the 2027 expiration assertion. All eight title tests and targeted lint passed locally. Production SEO logic unchanged.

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

94 focused tests passed across 11 suites. Local TypeScript and changed TSX lint clean. Chromium checked 320, 390, 768 and 1360 px, carousel, department destination and desktop rail controls using disposable fixtures.
