# Deployment readiness — ALAYA INSIDER

**Updated:** 2026-12-19 · Branch `repair/round7-postdeploy-2026-12-19` (based on `main` `842e0f11f52b5821153a5aa7dfd2d6f9720e847f`)

## Status: DEPLOY PENDING (HOSTINGER BUILD DEADLOCK + OWNER ACTION) — EXTERNAL PRESERVATION GATES OPEN

- **PR #401 (`e0e2a77b`), PR #402 (`79b4e3da`), PR #403 (`dd3769e3`), and PR #404 (`842e0f11`) Merged to `main`:** All R1–R6 fixes and tooling are on `main`, and hosted GitHub Actions workflows on `842e0f11` are **GREEN** (`Continuous integration` `50443847530`, `Build deploy archive` `50443847495`, `Static application security testing` `50443847478`, `CodeQL security analysis` `50443847473`; `ALY-017` cleared).
- **Live Server State Observed (`2026-12-19T04:38Z`):** Hostinger still serves the `2026-12-12` build (`sha: "561bced03ba342660de8ef2c821d2ea9f38622fb"`, `builtAt: "2026-12-12T17:14:16.794Z"`, `startedAt: "2026-12-19T04:30:50.407Z"`, `products: 57636`, `catalogueRevision: 953`).
- **Hostinger Auto-Build Root Cause (`01a28a63` / `01a28ab0` / `01a28ae6`):** Read-only Hostinger API inspection of `alayainsider.com` (`u131951911`, `website_type: nodejs`, Git branch `main` enabled) showed Hostinger **did** auto-trigger builds on `e0e2a77b`, `79b4e3da`, and `dd3769e3`, and all failed inside `npm run build` at `node scripts/predeploy-backup.mjs` (`24.0s`): build-time `account-home` SQLite has `sourceHasProductsTable: false` (`sourceTables: []`), while `liveDeploymentEvidence` against `561bced0` observes `verified: false` and `inspectSupabaseBackups` only checks `MAX_SUPABASE_BACKUPS = 3` newest `413`-failed folders (`reason: "manifest-missing"`, `additionalNotInspected: 97`), producing a Catch-22 deployment block.
- **`node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha 842e0f11f52b5821153a5aa7dfd2d6f9720e847f`:** Exited `1` with expected pre-deploy failures on `deploy_sha_match` (`561bced0` vs `842e0f11`) and `homepage_clean_and_deduped` (`hasFFFD=true`, repeated slugs on `561bced0`), while `admin_build_unauth_401`, `collections_non_empty`, `robots_txt`, `sitemap_xml`, and `missing_product_404` returned `PASS`.
- **Live Backup Telemetry Under `561bced0`:** `backup.lastRun.ok = false` (`2026-12-19T04:38:30.632Z`, `413 Payload too large`), `backup.verification.verified = false` (`"no manifest found in the most recent backup folders"` at `2026-12-19T04:38:23.023Z`). Last complete manifest in bucket `alaya-backups` (`public: false`) remains `db/2026-12-11T160509-be1924e9/manifest.json` (`3` parts + `catalogue-seed.json`).

---

## Exact Server-Side Production & Post-Deploy Owner Runbook

> **WARNING — MERGE TO `main` = DEPLOY TRIGGER:** Merging any future PR into `main` triggers a Hostinger Node.js build/deploy (and linked Vercel integration). **Do NOT merge `repair/round7-postdeploy-2026-12-19` (docs/evidence) or any future PR until after confirming `842e0f11` deploy + Task 2 backup verification.**

### 1. Resolve Build Gate & Verify `842e0f11` Deployment in Hostinger hPanel (**OWNER ACTION**)

1. Resolve the Hostinger build-time DB/backup gate blocking `predeploy-backup.mjs` (either supply the verified runtime `DATABASE_PATH` / `ALAYA_DATA_DIR` in Hostinger's build `.env`, or deploy a verified tarball / prebuilt release after independently verifying an offsite snapshot — never skip preservation without a verified backup), then trigger deployment of `main` (`842e0f11f52b5821153a5aa7dfd2d6f9720e847f`).
2. Verify live deployment (`7/7` PASS expected):
   ```bash
   node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha 842e0f11f52b5821153a5aa7dfd2d6f9720e847f [--cookie <session>] [--token <bearer>]
   ```
3. Confirm offsite backup split fix (`ALY-013` live confirmation): inspect `https://alayainsider.com/api/version` after the first backup cycle under `842e0f11` and confirm `backup.lastRun.ok === true`, `backup.verification.verified === true`, and a new `db/<timestamp>-<hash>/manifest.json` + `catalogue-seed.json.part-*` exist in `alaya-backups`.
4. Confirm scheduled workflows recover after `842e0f11` is live (`Central Automations Cron`, `Marketplace sync`, `Discovery index` — check specifically whether `/api/cron/discovery` still returns `307 -> /api/cron/discovery`).

### 2. Isolated Offsite Restore & Snapshot Verification (`ALY-001`, `ALY-013` — **BLOCKED ON `SUPABASE_SERVICE_KEY` / SIGNED URLs**)

> Local workspace does **not** carry `SUPABASE_SERVICE_KEY` / `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_SECRET_KEY` (or session signed URLs), so private bucket bytes remain undownloaded locally. Run in an isolated operator shell where `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` are present (or download manifest + parts first and pass `--from-dir`):

```bash
# 2a. Download & verify all multipart objects into an isolated temp directory (never live DB path)
SUPABASE_URL=https://lkxsekhetjlmwqkkuiyt.supabase.co SUPABASE_SERVICE_KEY=<secret> \
  node scripts/restore-offsite-backup.mjs --prefix db/<verified-set-or-2026-12-11T160509-be1924e9> --out /tmp/alaya-r7-restore

# 2b. Verify SQLite integrity, counts, duplicate slugs, and U+FFFD IDs read-only
node scripts/verify-production-snapshot.mjs --dir /tmp/alaya-r7-restore --db catalogue.db
```

### 3. Server-Side Mojibake (`ALY-015`) Cleanup Runbook (**OWNER HOST ONLY — DO NOT RUN WITHOUT STEP 1 + STEP 2 EVIDENCE**)

**Precondition:** Do **not** run `--apply` until BOTH Task 2 (`backup.lastRun.ok = true` & `backup.verification.verified = true` under `842e0f11`) AND Step 2 isolated restore drill + `verify-production-snapshot.mjs` succeed cleanly. Copy-paste command sequence on the Hostinger host / verified maintenance copy:

```bash
# 3a. Dry-run first against the restored drill copy or verified snapshot copy (writes CSV report only, 0 mutations)
node scripts/cleanup-mojibake-titles.mjs --db /tmp/alaya-r7-restore/catalogue.db --report /tmp/alaya-r7-restore/mojibake-report.csv

# 3b. Inspect /tmp/alaya-r7-restore/mojibake-report.csv (verify SAFE_STRIP proposals vs NEEDS_MANUAL_REVIEW rows)

# 3c. Owner executes on the Hostinger host ONLY after Step 1 + Step 2 evidence:
#     (`--apply` refuses unless ALAYA_SNAPSHOT_VERIFIED=1 AND creates a verified .pre-mojibake-*.bak copy first)
ALAYA_SNAPSHOT_VERIFIED=1 node scripts/cleanup-mojibake-titles.mjs \
  --db /path/to/verified-host-db/alaya.db \
  --report /tmp/mojibake-applied-report.csv \
  --apply

# 3d. Re-verify cleaned DB & live storefront (expect homepage_clean_and_deduped PASS with hasFFFD=false)
node scripts/verify-production-snapshot.mjs --dir /path/to/verified-host-db --db alaya.db
node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha 842e0f11f52b5821153a5aa7dfd2d6f9720e847f
```

### 4. Rollback Steps (If Any Live Check Fails)

1. Restore previous verified release bundle via Hostinger Deployments history (or revert merge on `main` only after DB state is preserved).
2. If any DB write occurred, restore the Step 2 verified SQLite snapshot (or `.pre-mojibake-*.bak` file) and verify `PRAGMA integrity_check = ok` and product count parity.
3. Re-run `node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha <PRIOR_WORKING_SHA>`.

---

## Remaining External Blockers (`BLOCKED BY EXTERNAL RESOURCE`)

- **Hostinger deploy pending (`842e0f11`):** Live host serves `561bced03ba342660de8ef2c821d2ea9f38622fb` as of `2026-12-19T04:38Z`; Hostinger auto-builds (`01a28a63`, `01a28ab0`, `01a28ae6`) fail in `predeploy-backup.mjs` due to the Catch-22 deadlock above.
- **Scheduled cron workflows (`dd3769e3`):** `Central Automations Cron` (`50427105542` exit `22`), `Marketplace sync` (`50424458890` `HTTP 503`), and `Discovery index` (`50413664952` `HTTP 307 -> /api/cron/discovery`) fail against live `561bced0` / edge redirect.
- **`ALY-001` / `ALY-002` / `ALY-003` / `ALY-013`:** `SUPABASE_SERVICE_KEY` / signed URLs (private bucket download credentials), Hostinger production DB/`/uploads` snapshots, and host `.env` absent in workspace; `backup.verification.verified` remains `false` (`2026-12-19T04:38:23Z`).
- **`ALY-015` live cleanup execution & dry-run on live bytes:** Awaits verified backup + Step 3 owner host maintenance run.
- **`ALY-017` GitHub Actions billing (CLEARED):** Hosted CI/Security/Archive workflows passed on `main` (`842e0f11`): `50443847530`, `50443847495`, `50443847478`, `50443847473`.
- Affiliate provider API credentials, Lighthouse/PSI field CWV (`local_lighthouse=false`, no `PSI` API key in env), and live PostgreSQL runtime.
