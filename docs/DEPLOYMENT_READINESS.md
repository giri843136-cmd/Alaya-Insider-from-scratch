# Deployment readiness — ALAYA INSIDER

**Updated:** 2026-12-18 · Branch `repair/round5-postdeploy-2026-12-18` (based on `main` `e0e2a77b5079a1d02221f0b5cebfd1333349b892`)

## Status: DEPLOY PENDING (OWNER hPanel ACTION) — EXTERNAL PRESERVATION GATES OPEN

- **PR #401 Merged to `main` (`2026-12-18T18:21:44Z`, commit `e0e2a77b5079a1d02221f0b5cebfd1333349b892`):** All R1–R4 fixes (offsite seed-parts upload, CRLF/LF build-identity normalization, `U+FFFD` write guard, `verify-production-snapshot.mjs`, `cleanup-mojibake-titles.mjs`, `verify-live-deploy.mjs`, CI `lfs: true`) are on `main`.
- **Live Server State Observed (`2026-12-18T19:08Z`):** Hostinger has **NOT pulled `e0e2a77b` yet**. `GET https://alayainsider.com/api/version` still reports the 2026-12-12 build (`sha: "561bced03ba342660de8ef2c821d2ea9f38622fb"`, `builtAt: "2026-12-12T17:14:16.794Z"`, `startedAt: "2026-12-18T19:05:05.601Z"`, `products: 57636`, `published: 56954`, `categories: 453`, `brands: 1231`, `collections: 3`).
- **`node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha e0e2a77b5079a1d02221f0b5cebfd1333349b892`:** Returned expected pre-deploy failures (`LIVE_EXIT=1` on `deploy_sha_match` seeing `561bced0` vs `e0e2a77b`, and `homepage_clean_and_deduped` seeing `561bced0`'s mojibake/repeated rails; `admin_build_unauth_401`, `collections_non_empty`, `robots_txt`, `sitemap_xml`, and `missing_product_404` returned `PASS`).
- **Live Backup Telemetry Under `561bced0`:** `backup.lastRun.ok = false` (`2026-12-18T19:05:18.861Z`, `413 Payload too large`), `backup.verification.verified = false` (`"no manifest found in the most recent backup folders"`). Last complete manifest in bucket `alaya-backups` (`public: false`) is `db/2026-12-11T160509-be1924e9/manifest.json` (`3` parts + `catalogue-seed.json`).

---

## Exact Server-Side Production & Post-Deploy Owner Runbook

> **WARNING — MERGE TO `main` = DEPLOY TRIGGER:** Merging any future PR into `main` triggers Hostinger deployment (and linked Vercel integration). **Do NOT merge `repair/round5-postdeploy-2026-12-18` (docs/tooling) or any future code PR until after confirming `e0e2a77b` deploy + Task 2 backup verification.**

### 1. Trigger & Verify `e0e2a77b` Deployment in Hostinger hPanel (**OWNER ACTION**)

1. In Hostinger hPanel → Node.js Deployments, trigger pull/redeploy of `main` (`e0e2a77b5079a1d02221f0b5cebfd1333349b892`) — or upload a tarball built cleanly from `e0e2a77b` via `node scripts/make-deploy-archive.mjs`.
2. Verify live deployment (`7/7` PASS expected):
   ```bash
   node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha e0e2a77b5079a1d02221f0b5cebfd1333349b892 [--token <ADMIN_BEARER>]
   ```
3. Confirm offsite backup split fix (`ALY-013` live confirmation): inspect `https://alayainsider.com/api/version` after the first backup cycle under `e0e2a77b` and confirm `backup.lastRun.ok === true`, `backup.verification.verified === true`, and a new `db/<timestamp>-<hash>/manifest.json` + `catalogue-seed.json.part-*` exist in `alaya-backups`.

### 2. Isolated Offsite Restore & Snapshot Verification (`ALY-001`, `ALY-013` — **BLOCKED ON `SUPABASE_SERVICE_KEY` / HOSTINGER SNAPSHOT**)

> Local workspace does **not** carry `SUPABASE_SERVICE_KEY` / `SUPABASE_SERVICE_ROLE_KEY`, so private bucket bytes (`db/2026-12-11T160509-be1924e9/`) remain undownloaded locally. Run in an isolated operator shell where `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` are present:

```bash
# 2a. Download & verify all multipart objects into an isolated temp directory (never live DB path)
SUPABASE_URL=https://lkxsekhetjlmwqkkuiyt.supabase.co SUPABASE_SERVICE_KEY=<secret> \
  node scripts/restore-offsite-backup.mjs --prefix db/2026-12-11T160509-be1924e9 --out /tmp/alaya-restore-drill

# Or after deploying e0e2a77b, restore from the newest verified db/<timestamp>-<hash>/ prefix.

# 2b. Verify SQLite integrity, counts, duplicate slugs, and U+FFFD IDs read-only
node scripts/verify-production-snapshot.mjs --dir /tmp/alaya-restore-drill --db catalogue.db
```

### 3. Server-Side Mojibake (`ALY-015`) Cleanup Runbook (**DO NOT RUN WITHOUT STEP 1 + STEP 2 EVIDENCE**)

**Precondition:** Do **not** run `--apply` until BOTH Task 2 (`backup.lastRun.ok = true` & `backup.verification.verified = true` under `e0e2a77b`) AND Step 2 isolated restore drill + `verify-production-snapshot.mjs` succeed cleanly. Never touch live production without a verified pre-apply backup copy.

```bash
# 3a. Dry-run first against an isolated snapshot copy (writes CSV report only, 0 mutations)
node scripts/cleanup-mojibake-titles.mjs --db /tmp/alaya-snapshot-copy/alaya.db --report /tmp/alaya-snapshot-copy/mojibake-report.csv

# 3b. Inspect mojibake-report.csv (verify SAFE_STRIP proposals vs NEEDS_MANUAL_REVIEW rows)

# 3c. On the production host / verified maintenance window ONLY after snapshot+restore proof:
#     (`--apply` refuses unless ALAYA_SNAPSHOT_VERIFIED=1 AND creates a verified .pre-mojibake-*.bak copy first)
ALAYA_SNAPSHOT_VERIFIED=1 node scripts/cleanup-mojibake-titles.mjs \
  --db /path/to/verified-copy/alaya.db \
  --report /tmp/mojibake-applied-report.csv \
  --apply

# 3d. Re-verify restored/cleaned copy & live site post-cleanup
node scripts/verify-production-snapshot.mjs --dir /path/to/verified-copy-dir --db alaya.db
node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha e0e2a77b5079a1d02221f0b5cebfd1333349b892
```

### 4. Rollback Steps (If Any Live Check Fails)

1. Restore previous verified release bundle via Hostinger Deployments history (or revert merge on `main` only after DB state is preserved).
2. If any DB write occurred, restore the Step 2 verified SQLite snapshot (or `.pre-mojibake-*.bak` file) and verify `PRAGMA integrity_check = ok` and product count parity.
3. Re-run `node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha <PRIOR_WORKING_SHA>`.

---

## Remaining External Blockers (`BLOCKED BY EXTERNAL RESOURCE`)

- **Hostinger deploy pending (`e0e2a77b`):** Live host still runs `561bced03ba342660de8ef2c821d2ea9f38622fb` as of `2026-12-18T19:08Z`.
- **`ALY-001` / `ALY-002` / `ALY-003` / `ALY-013`:** `SUPABASE_SERVICE_KEY` (private bucket download credential), Hostinger production DB/`/uploads` snapshots, and host `.env` absent in local workspace; `backup.verification.verified` remains `false` until `e0e2a77b` is deployed live.
- **`ALY-015` live cleanup execution:** Awaits verified backup + Step 3 dry-run/apply maintenance run.
- **`ALY-017` GitHub Actions billing:** Post-merge runs on `e0e2a77b` (`50359560286`, `50359560363`, `50359560513`) failed in ~7–8s with `0` steps run due to account billing (`"The job was not started because recent account payments have failed or your spending limit needs to be increased. Please check the 'Billing & plans' section in your settings"`).
- Affiliate provider API credentials, real-user field CWV/INP telemetry (`IMPLEMENTATION PENDING VERIFICATION`), and live PostgreSQL runtime.
