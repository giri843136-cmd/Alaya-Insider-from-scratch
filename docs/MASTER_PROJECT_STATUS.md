# ALAYA INSIDER — Master Project Status Ledger

## 2026-12-26 · Catalogue photo matching

Supplemented local photo search for the current atelier. Full catalogue coverage depends on access to supplier media.


## 2026-12-26 · Garment fit and catalogue review

Outfit preview uses verified photo evidence for eligible dress lengths. Other cuts use title cues. Exact fit across the catalogue remains unverified.


## 2026-12-26 · Default 3D outfit viewer

3D is the default in the outfit atelier. Product photos remain selectable. Product pages defer the lighter renderer until the outfit section approaches the viewport.


## 2026-12-26 · Browser fabric sampling

Fabric sampling can also run in the browser for a server-verified supplier source.


## 2026-12-26 · Generated garment previews

Generated 3D previews now vary with supported imported styles. Exact fitted assets still take precedence. Do not count estimates as measured garment files.


## 2026-12-26 · Discovery schedule recovery

Text indexing can recover from a missed cron. Provider quota and inaccessible supplier images still limit coverage.


## 2026-12-26 · Compact supplier lookup

The server now shares one compact supplier-ID map per database and keeps only one full image descriptor space warm.


## 2026-12-26 · Catalogue continuity

Photo recovery matches existing supplier filenames by exact MP number. Product pages can open the selected 3D study. Missing matched garments still use an illustrative template.


## 2026-12-26 · Discovery and Bordeaux R5

The optional 3D study uses the current selection and checks fitted inventory. Amazon India reconciliation now uses affiliate URLs like the price refresher. The regression fixture uses in-memory SQLite.
Discovery shows keyword, vector and photo counts separately. The fitted viewer selects Bordeaux R5 Lite or Pro. Product-specific files are still required for exact fitting.


## 25 December 2026 | Supplier photo indexing after 9d8fc71

The supplier indexing job complements the SQLite worker. Counts depend on permitted URL access and product ID consistency. No change to the 3D asset contract.

## 25 December 2026 | Integrated wardrobe · 1f1b684

PR #441 incorporates main through c6893a8. The customer can select 3D style, Model image or Product photos while keeping the same selection. Admin Discovery reports eligibility and asset counts separately. Product-specific 3D still requires aligned supplier assets. The worker supports approved images and retries temporary failures.

## 25 December 2026 | Bordeaux and discovery · baeb89a

PR #441 adds a production SQLite photo worker, catalogue coverage in Discovery, persistent fitted and standalone GLBs, and a responsive 3D style study. The supplied Bordeaux rig provides one silhouette. The site keeps exact product geometry and an illustrative selection separate. See FITTED_WARDROBE.md for the import contract.

## 25 December 2026 | Catalogue fitting · fdcf9a7

The atelier now reads every selected slug for the style reference. A fitted scene requires a body and matched assets for every selection. Until then, an inset shows the actual product on a clearly labelled inspiration photo.

## 24 December 2026 | Maison Edit · bf5d329

The “Try on 81 looks” link in Complete the look opens Maison Edit in a separate tab. The 12 sample pieces can change on the same model. Existing catalogue listings, retailer destinations and saved looks remain in the original tab.

## 24 December 2026 | Atelier photographs · 08ae8ef · PR #438

Complete the look now starts with a model photograph. The reference is illustrative and buyers can switch to the exact product photos. Existing links to the showroom resolve to a still gallery.

## 24 December 2026 | Occasion-mapped model photos from 618d18e

**COMPLETED AND VERIFIED (LOCAL)** — Every female look wears the owner's own photo, calibrated per occasion: Everyday → casual, Work → kurta set, Evening → navy maxi dress, Festive → teal saree. Each rig is written against its photo's landmarks (ears, neck, chest, waist, hem, ankle, feet, wrists, bag); garments clip to the photo's silhouette, accessories go through the transparent cutout pipeline. Male looks keep the illustrated SVG mannequin — no male-model photo exists; the UI never describes a female silhouette as a man's body. Multi-angle turnaround deliberately excluded (not a single front-facing full-body portrait — never fabricated). Every clip/box is asserted in 21/21 photo-rig tests. NON-CLAIMS: the photos are illustrative stand-ins, never fit/measurement predictions; no shoulder strap ships for handle-bag / folded-arm poses; the photos are never described as 100% real garment renders.

## 24 December 2026 | Photoreal model image from 636eaa3

**COMPLETED AND VERIFIED (LOCAL)** — The try-on model is the owner's own photo for every female look: the renderer paints `public/models/casual.webp` full-bleed and pastes worn pieces (garments clipped to torso/jacket/dress/kurta/skirt/pants/feet/socks silhouettes; accessories via the transparent cutout pipeline with oversize-fit scaling) into the regions that match the photo's landmarks. Every control still re-composes the model from the same selection that drives the 3D atelier and the product-photo strip. Male looks keep the illustrated SVG mannequin (no male-model photo provided — never misrepresent the female silhouette as a man's body); if the photo is missing, the renderer falls back to the mannequin instead of a broken frame. The other owner photos (navy dress, teal saree, pink anarkali, multi-view) are documented and NOT wired in — they await a second rig + occasion mapping.

## 24 December 2026 | Image-intelligence outfit completion from 0e4461b

**COMPLETED AND VERIFIED (LOCAL)** — The customer clicks a shirt; the system finds matching trousers, shoes, socks, watch, belt and accessories and renders one model wearing the whole selection. The illustrated model is the default preview on `/looks` and renders on fashion product pages beside the matching picks; every piece change (swap, remix, occasion change, personalize, pin) re-composes the model from the same selection that drives the 3D atelier and product photos. Accessory photos are cut out server-side (local-only, `/api/looks/cutout`), so the model shows transparency instead of white boxes. The owner's model photo is intentionally NOT shipped — the mannequin is a labelled illustrative stand-in behind `docs/MODEL-IMAGE-OUTFIT.md`; providing the image later is a one-file change (`LookModel.tsx` + a static asset at `public/models/model.png`), with the rig unchanged.

## 24 December 2026 | Outfit announcements from 043c456

The combined 435 and 436 changes now use the selected garment in the wardrobe accessibility announcement.

## 24 December 2026 | Alaya wardrobe from 1c476bb

PR #435 adds an interactive Alaya model to the showroom and outfit builder. Product previews use category and title cues. The women's model has one fixed body and interchangeable garment meshes. Print reconstruction, garment measurements, physics, retailer size recommendations and a new men's avatar are outside this implementation.

## 24 December 2026 | Complete saved outfits from e727113

The expanded outfit recipe in the e727113 release can return eight supporting products. The editor, local library, transfer and shared look now use that same limit.

## 23 December 2026 | Wardrobe and 3D styling from 5e34bbf

Building on 5e34bbf, the outfit board now has in-place 3D styling for supported outfits, personalised choices, and explicit transfer of multiple outfits via QR code or link. The showroom can surface matching inventory without renaming or reclassifying products.

## 23 December 2026 | Catalogue outfits from 41eebfc

The production baseline was 41eebfc on both domains. This change adds /looks, four outfit occasions, editable suggestions on individual fashion pages, shareable combinations and device-local saved looks. Separate shopping suggestions cover desk, room, travel, coffee, laundry, beauty, sports and kitchen use cases where inventory supports them.

## 23 December 2026 | Shopping and search follow-up from f6293c7

Release #427 was verified on both domains at f6293c7 with 56,954 published products. This follow-up connects listings to the 3D studio, normalizes matching retailer canonicals and prioritizes departments with live stock.

## 23 December 2026 | Catalogue and showroom from aef40e6

Public baseline 56,954 published products. Added six refinements, shopping guides with standalone comparisons, complements and new showroom controls. Prepared a bounded correction for 14 individually checked category assignments.

## 23 December 2026 | Live verification of 11a7440

Release #425 is live on both hosts. Follow-up addresses duplicate formatted paragraphs and mismatched homepage candidates.

## 23 December 2026 | Shopping flow from decfbed

The storefront now offers a cross-department selection under the studio, context filters from 3D scenes and a shorter path to retailer links. The live baseline showed 56,954 public products. No import or affiliate edits.

## 22 December 2026 | Studio storefront from 89a8b8c

The production Next storefront now uses the owner’s studio artwork with live catalogue navigation. Both models are interactive. Side and rear surfaces are inferred from the front portraits.

## 22 December 2026 | Outfit Atelier product matching

Showroom release #422 at 9b2d552 verified on both hostnames. Follow-up limits the Outfit Atelier to related products by title and orders them by style. The ordinary catalogue keeps its broader search.

## 22 December 2026 | 3D showroom from 0548ac5

The live branch at 0548ac5 did not include the separate design prototype. This candidate brings the interactive fashion studio and 15 department scenes to the Next.js homepage and /showroom, with published products queried on demand.

## 22 December 2026 | Shopper fixes from b7bacbbb

Production baseline b7bacbbb includes #419 and #420. This branch addresses mobile filter dismissal, stale searches, missing comparisons, saved-list feedback and oversized brand archives.

## 22 December 2026 | PR #419 verified live at fff340a4

Both public domains served fff340a4. Three damaged separators appeared in homepage product titles. The follow-up limits client rail data and removes isolated replacement characters for display only.

The uncompressed Fashion page fell from 405,825,450 to 282,904 bytes. Pages 1, 2 and 2,265 had 24, 24 and 13 distinct product links respectively with matching structured data. Page 2,266 returned 404.

## 22 December 2026 | Category pagination on a review branch

The storefront returned 405,825,450 bytes for /category/fashion. The 54,349 distinct product links represent 95.4% of the 56,954 public product paths found across the two sitemaps. These counts reflect published URLs, not inventory or verified offers.

Branch `alaya/category-pages-20261222` is based on `d3e983c4`. Implementation `0d10e138` and test `9f2079b6` are separate from main. The isolated `node testing/category-pagination-render.cjs` check passed on Node 22.22.0. No production release or complete application test is claimed.

**Repository:** `https://github.com/giri843136-cmd/Alaya-Insider-from-scratch`  
**Base Branch:** `origin/main` (`4855f79d`)  
**Active Repair Branch:** `docs/r24-4855f79-live-verified-2026-12-20`  
**Last Updated:** 2026-12-20  

---

## Baseline & Corrections Summary

- Authoritative stack: Next.js `16.5.3`, React `19`, SQLite (`better-sqlite3`) + PostgreSQL compatibility layer (`db/postgres/schema.sql`), preserving `PR #399` (dependency/security patches), `PR #400` (`src/app/layout.tsx` font preload fix), `BibaStoreLink`, `src/lib/__tests__/admin-navigation-simplification.guard.test.ts`, empty-collection filtering (`ALY-014`), homepage rail deduplication (`ALY-016`), and closed Supabase hardening (`ALY-011`, `ALY-012`).
- [docs/PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md](file:///C:/Users/rocki/.gemini/antigravity/scratch/Alaya-Insider-from-scratch/docs/PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md) exists on `origin/main` (`9fe029be`) and is preserved intact as the authoritative external preservation baseline.

---

## Quality Gate Status Table

| Area | Status | Evidence (Repo Files & Executed Verification) |
|---|---|---|
| Occasion-mapped photoreal model photos (`618d18e`) | **COMPLETED AND VERIFIED (LOCAL)** | `public/models/{casual,kurta,navy-dress,saree}.webp` (owner photos, 800×1200), `src/lib/photo-rig.ts` (`PHOTO_RIGS` — per-occasion calibrated regions; `buildRenderPlan` shared with the mannequin rig), `LookModel.tsx` (occasion prop), `LookBoard.tsx` + `OutfitPreview.tsx` (occasion threaded), `photo-rig.test.ts` 21/21; non-claims: illustrative stand-ins, never fit/measurement predictions; no male photo (mannequin kept, never described as photoreal); turnaround not shipped; no strap on handle-bag/folded-arm rigs (see `docs/MODEL-IMAGE-OUTFIT.md`) |
| Repository baseline & R10 pagination branch | **COMPLETED AND VERIFIED** | Branched cleanly from `origin/main` (`598f30e86204260f8bfc26cc3824e6e719800d25`, PR #406 merged) on `fix/predeploy-list-pagination-2026-12-19`; paginated Supabase scan (`SUPABASE_LIST_PAGE_SIZE = 200`, `MAX_SUPABASE_MANIFEST_SCAN = 2000`, `MAX_SUPABASE_HEAD_CONCURRENCY = 16`) verified in `predeploy-backup.guard.test.ts` (`38/38`) |
| Pre-deploy CI LFS checkout & owner gate CLI tooling (`R4`) | **COMPLETED AND VERIFIED** | Added `lfs: true` to `ci.yml` & `deploy-archive.yml` + LFS pointer error detection in `scripts/lib/source-identity.mjs`; added & verified read-only `scripts/verify-production-snapshot.mjs`, dry-run-default `scripts/cleanup-mojibake-titles.mjs`, and read-only `scripts/verify-live-deploy.mjs`. Execution against live Hostinger DB/URL stays **BLOCKED BY EXTERNAL RESOURCE** |
| Codebase inventory & architecture | **COMPLETED AND VERIFIED** | `docs/SOURCE_INVENTORY.md` (`868` `src/` files, `80` `scripts/`, `130` API routes); centralized admin nav (`AdminShell.tsx`), import (`import-apply.ts`), outbound (`outbound-url.ts`), SEO (`structured-data.ts`) |
| TypeScript & ESLint | **COMPLETED AND VERIFIED** | Verified on PR head commit (`npx tsc --noEmit`, `npm run lint` -> `0` errors, `0` warnings without disabling rules; outputs pasted in PR & `docs/TEST_RESULTS.md`) |
| Production build & Clean identity | **COMPLETED AND VERIFIED** | Verified on PR head commit (`npm run build` -> Next `16.5.3`, `93` routes compiled; `.build-identity.json` line-ending-normalized across CRLF/LF in `scripts/lib/source-identity.mjs` & `scripts/bake-committed-identity.mjs`; verified without prior bake in clean LF clone) |
| Full automated test suite | **COMPLETED AND VERIFIED** | `npm test -- --maxWorkers=4` on clean PR head commit + focused regression suites (`product-mojibake-guard.test.ts`, `committed-identity.guard.test.ts`, `e2e-synthetic-catalogue.test.ts`, `automation-and-assistant.test.ts`, `biba-store-link.test.ts`, `admin-navigation-simplification.guard.test.ts`, `unit-lookbook.guard.test.ts`) |
| `ALY-015` Mojibake (`U+FFFD`) write guard | **COMPLETED AND VERIFIED** (live cleanup **BLOCKED**) | `findReplacementCharFieldErrors` in `src/lib/product-write-validation.ts` blocks `U+FFFD` on create (`POST`), update/publish (`PUT`), `parseImportCsv` & `insertProduct` (`src/lib/__tests__/product-mojibake-guard.test.ts`); live DB cleanup waits for verified backup (`ALY-001`) |
| CSV `200,000`-row scalability & export | **COMPLETED AND VERIFIED** | `src/lib/import-apply.ts`, `src/lib/schema.ts`, `src/lib/csv-escape.ts`, `src/app/api/admin/products/export/route.ts`; uninterrupted `scripts/bench-200k-csv.ts` (`200,000` inserts in `104,530 ms`, `5,000` retry `0` duplicates, `200,000` export in `797 ms`) |
| Affiliate commerce & multi-market routing | **COMPLETED AND VERIFIED** | `src/lib/outbound-url.ts`, `src/lib/affiliate-health.ts`, `src/components/public/DestinationSelector.tsx`, `src/app/go/[slug]/route.ts`; verified Worldwide/India selection, `302`/`307` redirects, `+1` click telemetry (`scripts/cdp-full-qa.mjs`) |
| Public storefront & responsive QA | **COMPLETED AND VERIFIED** | `23` routes verified in `scripts/cdp-full-qa.mjs` (`0` broken images, `0` console/net errors, `0` overflow across `375`–`1440` px, `ALY-014` empty collection hidden on `/` & `/collections`, `ALY-016` rail dedup) |
| Admin rebuild, CLS & a11y | **COMPLETED AND VERIFIED** | `AdminShell.tsx` (`Overview` + `8` groups), `products/page.tsx`, `affiliate-links/page.tsx`, `settings/page.tsx`, `media/page.tsx`; `scripts/cdp-full-qa.mjs` (`CLS <= 0.0583`, `/admin/products CLS 0`, `0` unlabelled inputs, publish SEO block + publish success verified) |
| Automations (8 DB-tracked jobs) | **COMPLETED AND VERIFIED (LOCAL) / BLOCKED ON LIVE HOST** | Code: `src/lib/automation-engine.ts`, `src/app/api/admin/automations/route.ts`, `src/app/api/cron/automations/route.ts`, `src/app/admin/automations/page.tsx`, `.github/workflows/automations-cron.yml`; verified locally in `src/lib/__tests__/automation-and-assistant.test.ts` + `cdp-full-qa.mjs` (`/admin/automations`). Live host cron execution awaits deployment/secret config |
| Grounded AI Business Assistant | **COMPLETED AND VERIFIED (LOCAL)** | Code: `src/lib/admin-assistant.ts`, `src/app/api/admin/assistant/route.ts`, `src/app/admin/automations/page.tsx`; verified SQLite-grounded answers + preview/apply/rollback audit log in `src/lib/__tests__/automation-and-assistant.test.ts` + `src/lib/__tests__/e2e-synthetic-catalogue.test.ts` |
| SEO & Structured Data | **COMPLETED AND VERIFIED** | `src/lib/seo.ts`, `src/lib/structured-data.ts`, `src/lib/sitemap-entries.ts`, `src/app/robots.txt/route.ts`; verified canonicals, `noindex` search/discover/saved, valid JSON-LD `@graph`, draft/empty collection exclusion (`scripts/cdp-full-qa.mjs`) |
| Security & Access Controls | **COMPLETED AND VERIFIED** | `src/proxy.ts` (`is_active = 1`), `src/lib/remote-fetch-guard.ts`, `src/lib/media-usage.ts` (`409` delete lock), `src/app/api/uploads/[filename]/route.ts`, RBAC checks (`401` unauth verified in `scripts/cdp-full-qa.mjs`) |
| Local lab Web Vitals vs. Field CWV | **COMPLETED (LAB) / IMPLEMENTATION PENDING VERIFICATION (FIELD)** | Local CDP lab: `CLS <= 0.0583`, `LCP 60–1,488 ms`, `TTFB 13–409 ms` (`scripts/cdp-full-qa.mjs`); real-user field CrUX / INP requires live production traffic |
| Isolated offsite restore drill (`ALY-001`) | **COMPLETED AND VERIFIED** | Restored `db/2026-12-11T160509-be1924e9/` (`3/3` parts SHA-256 + byte verified, `71,611,488` B gz -> `427,147,264` B SQLite, `integrityCheck: ok`); verified read-only (`verify-production-snapshot.mjs`: `productsTotalAlive: 57636`, `published: 56954`, `categories: 453`, `brands: 1231`, `collections: 3` with `0` published, `0` duplicate slugs); smoked isolated Next `598f30e8` boot (`/` `200`, `/collections` `200`, `/product/...` `200`, `/admin/login` `200`) and deleted temp bytes (`SMOKE_TMP_EXISTS_AFTER_CLEANUP=False`) |
| Hostinger live deploy (`4855f79d`) & `ALY-013` Dec-20 backup renewal | **COMPLETED AND VERIFIED** | Apex (`startedAt: 2026-12-20T10:58:27.578Z`) & `www` (`startedAt: 2026-12-20T10:58:39.794Z`) serve `4855f79d` (`builtAt: 2026-12-20T10:56:13.692Z`, `stale: false`, `catalogueRevision: 986`, `57636`/`453`/`1231`). Dec-20 backup renewed cleanly (`db/2026-12-20T060954-984253f3/manifest.json`, `3` db parts + `10` seed parts, `100,047,706` B, `57,636` products == live `57,636`): `lastRun.ok: true` (`06:09:54.871Z`) and `verification.verified: true` (`06:11:16.605Z`, next renewal `~2026-12-21T06:10Z`, `30h` horizon `~2026-12-21T12:11Z`). `verify-live-deploy.mjs`: `6/7 PASS` (`hasFFFD=true` pending `ALY-015`) |
| Live Hostinger `/uploads` & host secrets (`ALY-002`, `ALY-003`) | **BLOCKED BY EXTERNAL RESOURCE** | Production `/uploads` binary assets & runtime `.env` remain external to workspace |
| Mojibake cleanup (`ALY-015`) | **BLOCKED BY EXTERNAL RESOURCE** (Dec-11 dry-run done; Dec-20 creds & host `--apply` pending) | Dec-11 dry-run verified (`23` affected / `21` safe / `2` manual review / `0` applied); fresh Dec-20 (`db/2026-12-20T060954-984253f3/`) dry-run locally blocked (`only .env.example`, zero `SUPABASE|ALAYA|BACKUP` env vars); owner host `--apply` awaits `ALAYA_SNAPSHOT_VERIFIED=1` |
| Affiliate provider API credentials & live PG runtime | **BLOCKED BY EXTERNAL RESOURCE** | No live provider keys or production PostgreSQL server in workspace (`db/postgres/schema.sql` & shim compiled cleanly) |
| `Discovery index` 20s deadline recovery (`ALY-018` / `PR #409`) | **COMPLETED AND VERIFIED** | Overnight scheduled green passes on `e870a471`: `50507327323` (`15:51Z`), `50531665441` (`19:46Z`), `50550790272` (`22:57Z`), `50599088571` (`07:57Z` — R1 `HTTP/2 200` `20332ms` `embedded: 100` `text.indexed: 5503`, R2 `HTTP/2 200` `20374ms`); `1` overnight timeout `50567069573` (`01:50Z`, 120s curl timeout `HTTP 000000`, not `307`, auto-recovered). Waiting dropped `51,851 -> 51,451` (`400` indexed overnight; index incomplete and quota-paced) |
| GitHub Actions CI, Security & Scheduled Crons (`ALY-017`) | **COMPLETED** (CI + `Automations` + `Discovery`) / **BLOCKED** (`Marketplace` env) | Hosted CI/SAST/CodeQL/Archive green on `e870a471`; `Central Automations Cron` `5/5` overnight `success` (`50494064275`..`50587347628`, `HTTP 200`); `Discovery index` `4/5` overnight green + `51,451` waiting; `Marketplace sync` `5/5` overnight `failure` through `50590724782` (`06:22:18Z`, `HTTP 503`), `BLOCKED BY EXTERNAL RESOURCE (VCOMMISSION_FEED_URL, VCOMMISSION_TATACLIQ_FEED_URL)` |

## 2026-12-26 | Shopping quality on 5b094c1

See [release scope and checks](SHOPPING-QUALITY-DEC26.md).


## Insider Letter · 2026-12-31 · PR #489

The Insider Letter now schedules mail on the Node server. Confirm SMTP delivery and the deployed revision before calling it live.

## Product discovery · 2027-01-01 · base 752fadd

Product pages now offer purchase checks for eight shopping contexts and distinguish suggested accessories from confirmed model fit.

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

Storefront navigation and catalogue presentation revised. Department discovery follows the cover, with two direct actions.
