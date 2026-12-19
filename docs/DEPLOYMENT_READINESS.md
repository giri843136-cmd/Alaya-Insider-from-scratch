# Deployment readiness — ALAYA INSIDER

**Updated:** 2026-12-19 · Branch `repair/round9-predeploy-deadlock-2026-12-19` (based on `origin/main` `062dce3ea280def516a2af8592977898c6b139e3`)

## Status: DEPLOY BLOCKED BY PREDEPLOY GATE (UNBLOCK FIX READY IN R9 PR) — EXTERNAL GATES OPEN

- **PR #401–#405 Merged to `main` (`062dce3ea280def516a2af8592977898c6b139e3`):** Runtime code (`842e0f11`) + Round-7 ledgers (`062dce3e`) are on `main` with all CI/SAST/CodeQL/Archive workflows green (`ALY-017` cleared).
- **Live Server State Observed (`2026-12-19T04:38Z` / re-verified Task 0):** Hostinger still serves the `2026-12-12` build (`sha: "561bced03ba342660de8ef2c821d2ea9f38622fb"`, `builtAt: "2026-12-12T17:14:16.794Z"`, `startedAt: "2026-12-19T04:30:50.408Z"`, `products: 57636`, `categories: 453`, `brands: 1231`, `catalogueRevision: 953`).
- **Hostinger Deadlock & Round-9 Fix (`scripts/predeploy-backup.mjs`):** Previously, Hostinger auto-builds (`01a28a63` / `01a28ab0` / `01a28ae6`) failed at `predeploy-backup.mjs` because build-time `account-home` SQLite has `sourceHasProductsTable: false` while `561bced0` reports `verified: false, backup: null` (`413 EntityTooLarge`) and `inspectSupabaseBackups` stopped after the newest `3` failed folders (`additionalNotInspected: 97`). Round-9 updates `predeploy-backup.mjs` to scan newest-first up to `MAX_SUPABASE_MANIFEST_SCAN = 250` folders (`HEAD`-skipping manifest-missing folders and stopping at the first manifest-bearing archive) and accept a stale archive **only** when `products`, `categories`, and `brands` match live `/api/version` counts verbatim and no newer manifest-bearing archive failed. Note: `ALAYA_PREDEPLOY_STRICT=1` disables live-evidence acceptance; any other value uses the default live-evidence check.
- **Live Backup Telemetry Under `561bced0`:** `backup.lastRun.ok = false` (`2026-12-19T04:38:30.632Z`, `413 Payload too large`), `backup.verification.verified = false` (`"no manifest found in the most recent backup folders"` at `2026-12-19T04:38:23.023Z`). Last complete manifest in bucket `alaya-backups` (`public: false`) remains `db/2026-12-11T160509-be1924e9/manifest.json` (`3` parts + `catalogue-seed.json`).

---

## Exact Unblock & Deploy-Day Owner Sequence

> **WARNING — MERGE TO `main` = DEPLOY TRIGGER:** Do **not** merge any unrelated branch. Only merge the Round-9 PR once reviewed; **do not force a deploy if counts mismatch**.

### 1. Merge R9 Fix & Unblock Hostinger Build (**OWNER DECISION**)

1. Merge the Round-9 `repair/round9-predeploy-deadlock-2026-12-19` PR into `main`.
2. Hostinger auto-builds/deploys `main` (or owner clicks **Deploy now** in hPanel).
3. `scripts/predeploy-backup.mjs` passes **strictly** via independent-archive evidence (no alternative DB copied/activated, `snapshot: "none"`), emitting:
   - `liveApp.reason`: `"external-database-healthy-and-stale-offsite-backup-verified-with-exact-live-count-parity"`
   - `liveApp.backupVerification.staleWaived`: `true` (`storageProven: true`)
   - **STOP CONDITION:** If the newest manifest-bearing archive counts (`liveProducts`, `categories`, `brands`) do **NOT** match live `/api/version` counts (`57636`, `453`, `1231`), `predeploy-backup.mjs` will fail closed (`storageProven: false`, exit `1`). **Do NOT force the deploy — escalate immediately with both count sets.**
4. Once Hostinger restarts on the merged SHA `<MERGED_SHA>`, verify live deployment (`7/7` PASS expected):
   ```bash
   node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha <MERGED_SHA> [--cookie <session>] [--token <bearer>]
   ```
5. Confirm offsite backup split fix (`ALY-013` live confirmation): inspect `https://alayainsider.com/api/version` after the first backup cycle under `<MERGED_SHA>` and confirm `backup.lastRun.ok === true`, `backup.verification.verified === true`, and a new `db/<timestamp>-<hash>/manifest.json` + seed parts exist in `alaya-backups`.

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

**Precondition:** Do **not** run `--apply` until BOTH Task 2 (`backup.lastRun.ok = true` & `backup.verification.verified = true` under `<MERGED_SHA>`) AND Step 2 isolated restore drill + `verify-production-snapshot.mjs` succeed cleanly. Copy-paste command sequence on the Hostinger host / verified maintenance copy:

```bash
# 3a. Dry-run first against the restored drill copy or verified snapshot copy (writes CSV report only, 0 mutations)
node scripts/cleanup-mojibake-titles.mjs --db /tmp/alaya-r9-restore/catalogue.db --report /tmp/alaya-r9-restore/mojibake-report.csv

# 3b. Inspect /tmp/alaya-r9-restore/mojibake-report.csv (verify SAFE_STRIP proposals vs NEEDS_MANUAL_REVIEW rows)

# 3c. Owner executes on the Hostinger host ONLY after Step 1 + Step 2 evidence:
#     (`--apply` refuses unless ALAYA_SNAPSHOT_VERIFIED=1 AND creates a verified .pre-mojibake-*.bak copy first)
ALAYA_SNAPSHOT_VERIFIED=1 node scripts/cleanup-mojibake-titles.mjs \
  --db /path/to/verified-host-db/alaya.db \
  --report /tmp/mojibake-applied-report.csv \
  --apply

# 3d. Re-verify cleaned DB & live storefront (expect homepage_clean_and_deduped PASS with hasFFFD=false)
node scripts/verify-production-snapshot.mjs --dir /path/to/verified-host-db --db alaya.db
node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha <MERGED_SHA>
```

### 4. Verify Scheduled Cron Workflows Recover (`Task 3` Matrix)

| Workflow & Latest Run | Root Cause Classification | Post-Deploy Action |
|---|---|---|
| `Central Automations Cron` (`50427105542`, exit `22`) | **Deploy-pending symptom:** `src/app/api/cron/automations/route.ts` absent in `561bced0` (`404` on live) | Should pass once `<MERGED_SHA>` deploys; diagnostics-only HTTP status/body logging added in `automations-cron.yml` |
| `Marketplace sync` (`50424458890`, `HTTP 503`) | **Config gap surviving deploy:** `tatacliq` (`feedId: null` in `sources.ts` L94-105) requires `VCOMMISSION_TATACLIQ_FEED_URL` in host env | Configure `VCOMMISSION_TATACLIQ_FEED_URL` on Hostinger (Amazon sync already passes) |
| `Discovery index` (`50413664952`, `HTTP 307`) | **Edge/proxy behaviour on authenticated `POST`:** `src/app/api/cron/discovery/route.ts` and `src/proxy.ts` emit no 307 (unauth `POST` = `401`, `server: hcdn`) | Re-test after `<MERGED_SHA>` deploys; inspect Hostinger CDN/proxy `POST` rules if `307 -> /api/cron/discovery` persists |

### 5. Rollback Steps (If Any Live Check Fails)

1. Restore previous verified release bundle via Hostinger Deployments history (or revert merge on `main` only after DB state is preserved).
2. If any DB write occurred, restore the Step 2 verified SQLite snapshot (or `.pre-mojibake-*.bak` file) and verify `PRAGMA integrity_check = ok` and product count parity.
3. Re-run `node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha <PRIOR_WORKING_SHA>`.

---

## Remaining External Blockers (`BLOCKED BY EXTERNAL RESOURCE`)

- **Hostinger deploy pending (`062dce3e` + R9 unblock PR):** Live host serves `561bced03ba342660de8ef2c821d2ea9f38622fb`; R9 PR unblocks `predeploy-backup.mjs` safely via `staleWaived` once merged.
- **Scheduled cron workflows (`dd3769e3`):** `Central Automations Cron` (`50427105542` exit `22` — deploy-pending `404`), `Marketplace sync` (`50424458890` `HTTP 503` — missing `VCOMMISSION_TATACLIQ_FEED_URL`), and `Discovery index` (`50413664952` `HTTP 307 -> /api/cron/discovery` via `hcdn` proxy layer).
- **`ALY-001` / `ALY-002` / `ALY-003` / `ALY-013`:** `SUPABASE_SERVICE_KEY` / signed URLs (private bucket download credentials), Hostinger production DB/`/uploads` snapshots, and host `.env` absent in workspace; `backup.verification.verified` remains `false`.
- **`ALY-015` live cleanup execution & dry-run on live bytes:** Awaits verified backup + Step 3 owner host maintenance run.
- **`ALY-017` GitHub Actions billing (CLEARED):** Hosted CI/Security/Archive workflows passed on `main` (`062dce3e` / PR #405 merged).
- Affiliate provider API credentials, Lighthouse/PSI field CWV (`local_lighthouse=false`, no `PSI` API key in env), and live PostgreSQL runtime.
