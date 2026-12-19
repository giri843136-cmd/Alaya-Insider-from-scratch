# Deployment readiness — ALAYA INSIDER

**Updated:** 2026-12-19 · Branch `fix/predeploy-list-pagination-2026-12-19` (based on `origin/main` `598f30e86204260f8bfc26cc3824e6e719800d25`)

## Status: DEPLOY BLOCKED BY LIST CAP IN `598f30e8` (PAGINATION PR READY) — `ALY-001` DRILL PASSED

- **PR #406 Merged to `main` (`598f30e86204260f8bfc26cc3824e6e719800d25`, `2026-12-19T05:09:16Z`):** All 4 GitHub CI/SAST/CodeQL/Archive runs passed (`50447230084`, `50447230051`, `50447230047`, `50447230056`).
- **Live Server State Observed (`2026-12-19T05:10Z`):** Both `alayainsider.com` (`04:30:50Z`) and `www.alayainsider.com` (`05:10:39Z`) still serve `561bced03ba342660de8ef2c821d2ea9f38622fb` (`products: 57636`, `categories: 453`, `brands: 1231`, `catalogueRevision: 954`, `backup.lastRun.ok: false` at `04:38:30Z` `413`, `backup.verification.verified: false`, `backup: null`).
- **Hostinger Build `01a28cb4-5a64-7c56-bc16-78a4c49a96a0` (`598f30e8`) Classification:** Failed in `32.9s` at `predeploy-backup.mjs` (`stage: "source-validation"`, `sourceHasProductsTable: false`, `liveApp.reason: "offsite-backup-not-verified"`, `offsiteBackups.newestManifestCandidate: null`). Root cause: `alaya-backups` holds `677` `db/` folders ahead of `db/2026-12-11T160509-be1924e9/` (`idx 653`), beyond the single-page `250` list cap. Follow-up branch `fix/predeploy-list-pagination-2026-12-19` adds bounded pagination (`SUPABASE_LIST_PAGE_SIZE = 200`, `MAX_SUPABASE_MANIFEST_SCAN = 2000`, `MAX_SUPABASE_HEAD_CONCURRENCY = 16`, `38/38` tests).
- **Credentialed Restore Drill (`ALY-001`) Passed on `db/2026-12-11T160509-be1924e9/`:** `restore-offsite-backup.mjs` verified `3/3` parts (`71,611,488` B gz -> `427,147,264` B SQLite, `integrityCheck: ok`); `verify-production-snapshot.mjs` confirmed `productsTotalAlive: 57636`, `categories: 453`, `brands: 1231`, `0` dup slugs (**exact match** to live `/api/version`); isolated `598f30e8` boot smoke returned `200` on `/`, `/collections`, `/product/...`, `/admin/login`; `cleanup-mojibake-titles.mjs` dry-run found `totalAffected: 23` (`safeStripCount: 21`, `needsManualReviewCount: 2`, `appliedCount: 0`); temp dir deleted (`SMOKE_TMP_EXISTS_AFTER_CLEANUP=False`).

---

## Exact Unblock & Deploy-Day Owner Sequence

> **WARNING — MERGE TO `main` = DEPLOY TRIGGER:** Do **not** merge any unrelated branch. Only merge the Round-9 PR once reviewed; **do not force a deploy if counts mismatch**.

### 1. Merge Pagination Fix & Unblock Hostinger Build (**OWNER DECISION**)

1. Merge the `fix/predeploy-list-pagination-2026-12-19` PR into `main`.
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
| `Discovery index` (`50446191296` on `062dce3e`, `HTTP 307`) | **Edge/proxy behaviour on authenticated `POST`:** `src/app/api/cron/discovery/route.ts` and `src/proxy.ts` emit no 307 (unauth `POST` = `401`, `server: hcdn`) | Re-test after `<MERGED_SHA>` deploys; check `www.alayainsider.com` (`SITE_URL` secret / hPanel canonical host) if `307 -> /api/cron/discovery` persists |

### 5. Rollback Steps (If Any Live Check Fails)

1. Restore previous verified release bundle via Hostinger Deployments history (or revert merge on `main` only after DB state is preserved).
2. If any DB write occurred, restore the Step 2 verified SQLite snapshot (or `.pre-mojibake-*.bak` file) and verify `PRAGMA integrity_check = ok` and product count parity.
3. Re-run `node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha <PRIOR_WORKING_SHA>`.

---

## Remaining External Blockers (`BLOCKED BY EXTERNAL RESOURCE`)

- **Hostinger deploy pending (`598f30e8` + R10 pagination PR):** Live host serves `561bced03ba342660de8ef2c821d2ea9f38622fb`; R10 PR paginates past `653` failed folders to `db/2026-12-11T160509-be1924e9/`.
- **Scheduled cron workflows (`dd3769e3`/`062dce3e`):** `Central Automations Cron` (`50427105542` exit `22` — deploy-pending `404`), `Marketplace sync` (`50424458890` `HTTP 503` — missing `VCOMMISSION_TATACLIQ_FEED_URL`), and `Discovery index` (`50446191296` `HTTP 307 -> /api/cron/discovery` via `hcdn` proxy layer).
- **`ALY-001` (CLEARED — drill passed on `db/2026-12-11T160509-be1924e9/`), `ALY-002` / `ALY-003` / `ALY-013`:** Live Hostinger `/uploads`, host `.env`, and post-deploy live `verified=true` (`ALY-013`) remain external/blocked until deploy.
- **`ALY-015` live cleanup apply:** Dry-run verified (`23` affected / `21` safe strip / `2` manual review); owner host `--apply` awaits deploy + `ALY-013`.
- **`ALY-017` GitHub Actions billing (CLEARED):** Hosted CI/SAST/CodeQL/Archive workflows passed on `main` (`598f30e8`).
- Affiliate provider API credentials, Lighthouse/PSI field CWV (`local_lighthouse=false`, no `PSI` API key in env), and live PostgreSQL runtime.
