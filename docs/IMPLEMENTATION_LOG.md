# Implementation log — ALAYA INSIDER

**Updated:** 2026-12-19 · Branch `fix/predeploy-list-pagination-2026-12-19` (based on `origin/main` `598f30e8`)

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
