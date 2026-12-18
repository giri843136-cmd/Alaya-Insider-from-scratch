# Deployment readiness — ALAYA INSIDER

**Updated:** 2026-12-18 · Branch `repair/autonomous-platform-r2-2026-12-18` (PR #401, based cleanly on `origin/main` `9fe029be`)

## Status: SOFTWARE & LOCAL VERIFICATION COMPLETE — PRODUCTION RELEASE BLOCKED BY EXTERNAL GATES

No production write, Hostinger upload, or live deployment was performed or claimed. Every owner-gated production step below remains **BLOCKED BY EXTERNAL RESOURCE** until you supply the live snapshot, close off-site restore proof, resolve GitHub Actions billing, and trigger the merge/deploy yourself.

---

## Ordered Owner Execution Sequence (Do Not Skip Gates)

### Step 1 (a) — Verify Snapshot & Pre-Merge Preservation Gates (**BLOCKED BY EXTERNAL RESOURCE**)

Do **NOT** merge PR #401 to `main` until you complete these external gates:

1. **Capture Hostinger production DB & `/uploads` snapshots (`ALY-001`, `ALY-002` — BLOCKED):**
   - Copy active production `alaya.db` (plus `-wal`/`-shm` if present) and `/uploads` binaries into an isolated local snapshot folder (e.g. `~/alaya-prod-snapshot/`), optionally with a `SHA256SUMS` file. Never run verification tools directly on the live `DATABASE_PATH`.
2. **Verify Snapshot Integrity & Read-Only Counts (`ALY-001`, `ALY-013` — BLOCKED):**
   ```bash
   node scripts/verify-production-snapshot.mjs --dir ~/alaya-prod-snapshot
   ```
   - Confirms optional `SHA256SUMS`, `PRAGMA integrity_check = ok`, counts by status, collection product counts, duplicate slugs, and `U+FFFD` title IDs **strictly read-only**.
3. **Verify Isolated Restore Proof (`ALY-013` — BLOCKED):**
   - Copy the captured snapshot into an isolated test directory, verify restore completeness and `PRAGMA foreign_key_check` (`0` violations), and verify Supabase `alaya-backups` download/checksum/restore independently if relied upon for disaster recovery.
4. **Dry-Run Mojibake Title Cleanup Report (`ALY-015` Live Data — BLOCKED on Snapshot):**
   ```bash
   # Dry-run by default: writes CSV report only, modifies 0 rows
   node scripts/cleanup-mojibake-titles.mjs --db ~/alaya-prod-snapshot/alaya.db --report ~/alaya-prod-snapshot/mojibake-report.csv
   ```
   - Review `NEEDS_MANUAL_REVIEW` rows manually in the CSV. Do **not** run `--apply` until snapshot + backup + restore are verified (`ALAYA_SNAPSHOT_VERIFIED=1 node scripts/cleanup-mojibake-titles.mjs --db <copy> --apply` backs up the DB first and applies `SAFE_STRIP` rows only).
5. **Runtime Environment Check (`ALY-003` — BLOCKED):**
   - Confirm production Hostinger `.env` holds strong `AUTH_SECRET`, `CRON_SECRET`, `DATABASE_PATH` outside deploy directory (`../persistent-data/alaya.db` or `../alaya-data/alaya.db`), and persistent `UPLOAD_DIR`.

### Step 2 (b) — Merge PR #401 (**HOSTINGER DEPLOY TRIGGER WARNING**)

- **WARNING:** Merging PR #401 into `main` triggers/stages Hostinger production deployment (and linked Vercel integration). **Do NOT merge until Step 1 (a) snapshot + restore proof succeed cleanly.**
- Both `.github/workflows/ci.yml` and `.github/workflows/deploy-archive.yml` check out with `lfs: true` so Git LFS archives (`docs/zips/*.zip`) verify cleanly against `.build-identity.json`. (Hosted GitHub Actions runs remain blocked by owner billing `ALY-017`.)

### Step 3 (c) — Deploy & Verify Live Production (`https://alayainsider.com`) (**BLOCKED**)

After merge + deploy (either automatic Hostinger deploy or manual upload of an archive built by `node scripts/make-deploy-archive.mjs` with pre-deploy backup), immediately run the read-only live verification tool with the merged commit SHA:

```bash
node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha <MERGED_40HEX_SHA> [--token <ADMIN_BEARER>]
```

Expected passing checks:
1. `GET /api/admin/build` without auth returns `401 Unauthorized` and leaks zero marker fields.
2. `GET /api/version` (and authenticated `/api/admin/build` if `--token`/`--cookie` passed) returns `sha` matching `<MERGED_40HEX_SHA>`.
3. `GET /` returns HTTP `200`, zero `\uFFFD` characters in visible titles, and zero product slugs repeated across `Trending`, `Most clicked`, `Featured`, and `The Alaya Edit` rails (`ALY-016`).
4. `GET /collections` returns HTTP `200` with zero `"0 products"` labels (`ALY-014`).
5. `GET /robots.txt` (`200`, contains `Disallow: /admin`), `GET /sitemap.xml` (`200`, valid XML), and missing product slug probe (`404`).

### Step 4 (d) — Rollback Steps (If Any Live Check Fails)

1. Immediately restore the previous verified deploy bundle from Hostinger Deployments history (or revert the merge commit on `main` only after confirming DB preservation).
2. If any database mutation occurred during deploy, halt writes and restore the Step 1(a) verified SQLite snapshot + verify `PRAGMA integrity_check = ok` and exact row count parity.
3. Re-run `node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha <PRIOR_WORKING_SHA>` to confirm rollback recovery.

---

## Still Blocked By External Resource (`BLOCKED BY EXTERNAL RESOURCE`)

- Hostinger production SQLite DB snapshot (`ALY-001`), `/uploads` binary assets (`ALY-002`), live runtime `.env` secrets (`ALY-003`), remote Supabase backup download/restore proof (`ALY-013`).
- Live catalog mojibake data cleanup execution (`ALY-015` data fix awaiting backup).
- Merge of PR #401, live Hostinger deployment & production verification.
- GitHub Actions remote CI billing (`ALY-017`).
- Affiliate provider API credentials, real-user field CWV/INP telemetry (`IMPLEMENTATION PENDING VERIFICATION`), and live PostgreSQL runtime.
