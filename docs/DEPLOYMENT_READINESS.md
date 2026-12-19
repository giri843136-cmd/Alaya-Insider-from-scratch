# Deployment readiness — ALAYA INSIDER

**Updated:** 2026-12-19 · Branch `fix/round12-cron-recovery-2026-12-19` (based on `origin/main` `33857ab650a4c1dd137445c525fbd3a09a8b6eb0`)

## Status: DEPLOYED (`33857ab6`), `ALY-001` & `ALY-013` CLEARED — `ALY-015` HOST APPLY & TWO CRONS PENDING

- **PR #407 Merged to `main` (`33857ab650a4c1dd137445c525fbd3a09a8b6eb0`, `2026-12-19T05:26:06Z`):** Hosted CI/SAST/CodeQL/Archive workflows all passed (`50448806112`, `50448806095`, `50448806107`, `50448806115`).
- **Hostinger Build `01a28cc3-cda9-7d6c-baaa-76bc5cd749c3` & Live Deploy (`COMPLETED AND VERIFIED`):**
  - `predeploy-backup.mjs` passed cleanly via `mode: "external-database-served-by-live-deployment"`, `snapshot: "none"`, `pagesListed: 4`, `newestManifestCandidate: "2026-12-11T160509-be1924e9"`, `staleWaived: true` (`archiveAgeHours: 181.36`), exact count parity (`products: 57636`, `categories: 453`, `brands: 1231`), `liveApp.reason: "external-database-healthy-and-stale-offsite-backup-verified-with-exact-live-count-parity"`.
  - Both `https://alayainsider.com/api/version` and `https://www.alayainsider.com/api/version` serve `sha: "33857ab650a4c1dd137445c525fbd3a09a8b6eb0"` (`builtAt: "2026-12-19T05:26:55.661Z"`, `stale: false`, `products: 57636`, `categories: 453`, `brands: 1231`, `catalogueRevision: 954`->`959`).
  - `node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha 33857ab650a4c1dd137445c525fbd3a09a8b6eb0` exited `1` solely on legacy `U+FFFD` (`ALY-015`): `6/7 PASS` (`admin_build_unauth_401`, `deploy_sha_match`, `collections_non_empty` with `zeroProductLabels=0`, `robots_txt`, `sitemap_xml`, `missing_product_404`) and `homepage_clean_and_deduped: status=200 hasFFFD=true railsChecked=3 repeatedSlugs=none` (`ALY-014` & `ALY-016` verified live).
- **`ALY-013` Offsite Backup Verified Live (`COMPLETED AND VERIFIED`):**
  - First boot under `33857ab6` executed the split-seed upload cleanly (`alaya-backups` holds `db/2026-12-19T052838-b9575ec4/` with `catalogue.db.gz.part-01..03`, `catalogue-seed.json.part-01..10`, and `manifest.json` `4,356` B).
  - `/api/version` on both apex and `www` reports `backup.lastRun`: `{ at: "2026-12-19T05:28:38.726Z", ok: true, parts: 3, bytes: 97301230, products: 57636, manifest: "db/2026-12-19T052838-b9575ec4/manifest.json" }` and `backup.verification`: `{ verified: true, at: "2026-12-19T05:30:06.494Z", backup: "db/2026-12-19T052838-b9575ec4/manifest.json" }`.
- **`ALY-001` Restore Drill (`COMPLETED AND VERIFIED`):** Round 10 restored `db/2026-12-11T160509-be1924e9/` (`3/3` parts SHA-256 + byte verified, `71,611,488` B gz -> `427,147,264` B SQLite, `integrityCheck: ok`), verified exact parity (`57636`/`453`/`1231`, `0` dup slugs), smoked `200` on isolated `598f30e8` boot, and deleted temp dir (`SMOKE_TMP_EXISTS_AFTER_CLEANUP=False`).

---

## Owner Actions Checklist (Production Safety Preserved)

> **WARNING — MERGE TO `main` = DEPLOY TRIGGER:** Never merge without explicit owner review. Leave unrelated PR #398 and dependabot PRs untouched.

### 1. Marketplace Full Sync Unblock (`BLOCKED BY EXTERNAL RESOURCE: VCOMMISSION_TATACLIQ_FEED_URL`)

1. Open **Hostinger hPanel -> Node.js web app -> Environment variables**.
2. Set `VCOMMISSION_TATACLIQ_FEED_URL` to the vCommission dashboard feed-download link for campaign `10240` (Tata CLiQ), and check `VCOMMISSION_FEED_URL` / browser upload in **Admin -> Marketplace Sync** for Ajio (`50449102742` reported `network.vcommission.com` returned a sign-in page for `ajio`). Never paste raw feed URLs into chat, PRs, or logs.
3. Restart the Node.js application in hPanel and confirm `/api/version` remains on `main`.
4. Dispatch **Marketplace sync** cleanly (`source` blank = full sync) and expect `HTTP 200` with `sources[].ok === true`.

### 2. Server-Side Mojibake (`ALY-015`) Cleanup Runbook (**OWNER HOST ONLY**)

`ALY-013` is cleared (`db/2026-12-19T052838-b9575ec4/manifest.json` live-verified) and `ALY-001` restore drill is passed. Local fresh-set dry-run on `db/2026-12-19T052838-b9575ec4/` is **BLOCKED BY EXTERNAL RESOURCE** locally (only `.env.example` present; no `SUPABASE_SERVICE_KEY` or signed URLs in session); Dec-11 dry-run found `totalAffected: 23` (`safeStripCount: 21`, `needsManualReviewCount: 2`, `appliedCount: 0`). Run directly against a fresh restored snapshot or verified host maintenance copy:

```bash
# 2a. (Optional operator shell with SUPABASE_SERVICE_KEY) Fresh Dec-19 restore + dry-run in tmpdir
SUPABASE_URL=https://lkxsekhetjlmwqkkuiyt.supabase.co SUPABASE_SERVICE_KEY=<secret> \
  node scripts/restore-offsite-backup.mjs --prefix db/2026-12-19T052838-b9575ec4 --out /tmp/alaya-r12-restore
node scripts/verify-production-snapshot.mjs --dir /tmp/alaya-r12-restore --db catalogue.db
node scripts/cleanup-mojibake-titles.mjs --db /tmp/alaya-r12-restore/catalogue.db --report /tmp/alaya-r12-restore/mojibake-report.csv

# 2b. Inspect mojibake-report.csv (confirm SAFE_STRIP proposals vs NEEDS_MANUAL_REVIEW rows)

# 2c. Owner executes on Hostinger host ONLY (`--apply` creates a .pre-mojibake-*.bak copy first):
ALAYA_SNAPSHOT_VERIFIED=1 node scripts/cleanup-mojibake-titles.mjs \
  --db /path/to/verified-host-db/alaya.db \
  --report /tmp/mojibake-applied-report.csv \
  --apply

# 2d. Re-verify cleaned DB & live storefront (expect 7/7 PASS with hasFFFD=false)
node scripts/verify-production-snapshot.mjs --dir /path/to/verified-host-db --db alaya.db
node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha 33857ab650a4c1dd137445c525fbd3a09a8b6eb0
```

### 3. Post-Deploy Cron Verification Matrix (`Task 0`–`Task 1`)

| Workflow & Run ID (`33857ab6`) | Result | HTTP / Headers / Finding | Status |
|---|---|---|---|
| `Central Automations Cron` (`50449052415`) | `success` | `HTTP 200`, `{"ok":true,"paused":false,"ran":[...]}` | **COMPLETED AND VERIFIED** (Recovered) |
| `Marketplace sync` (`50449054316`, `source=amazon`) | `success` | `HTTP 200` (`report.errors: ["products table is not readable yet"]`) | **COMPLETED AND VERIFIED** (workflow green; investigate `amazon` query/boot race separately) |
| `Marketplace sync` (`50449102742`, full `source=""`) | `failure` | `HTTP 503` — `tatacliq` requires `VCOMMISSION_TATACLIQ_FEED_URL`; `ajio` hit vCommission sign-in page | **BLOCKED BY EXTERNAL RESOURCE** |
| `Discovery index` (`50449055892` / `50449364647`, `POST` apex) | `failure` | `50449055892` timed out `120s` (`HTTP 000000`); `50449364647` (`60.7s`) `HTTP/2 307`, `location: /api/cron/discovery`, `server: hcdn` | **FAILED AND REQUIRES REPAIR** |
| `Discovery index` (`50452987936`, `GET` apex, R12) | `failure` | `55.3s`, `HTTP/2 307`, `location: /api/cron/discovery`, `server: hcdn`, `content-type: text/html` | **FAILED AND REQUIRES REPAIR** |
| `Discovery index` (`50453240910`, `POST` www, R12) | `failure` | `60.7s`, `HTTP/2 307`, `location: /api/cron/discovery`, `server: hcdn`, `content-type: text/html` | **FAILED AND REQUIRES REPAIR** |
| `Discovery index` (`50452995851`, `GET` www, R12) | `failure` | `55.5s`, `HTTP/2 307`, `location: /api/cron/discovery`, `server: hcdn`, `content-type: text/html` | **FAILED AND REQUIRES REPAIR** |

- **Discovery escalation note:** All 4 cells (`POST`/`GET` × `apex`/`www`) fail identically at `~55–61s` with `hcdn`/`nginx` `HTTP/2 307 location: /api/cron/discovery`, while `/api/version` recorded `discovery.lastRunAt: "2026-12-19T06:13:38.727Z"` (`scanned: 40000`, `missingFound: 200`, `throttled: 200`) and `instance.startedAt: "2026-12-19T06:14:51.849Z"`. Requests reach Next.js, exhaust Hostinger edge/upstream timeout (~55–60s) or trigger worker recycle, and `hcdn` emits a self-307. Parameterized `.github/workflows/discovery-index.yml` keeps schedule defaults unchanged (`POST` + `secrets.SITE_URL || 'https://alayainsider.com'`) until Hostinger timeout/edge rule or slice latency is addressed.

### 4. Bucket Housekeeping (**OWNER OPTIONAL, AFTER `ALY-015` APPLY**)

Now that `db/2026-12-19T052838-b9575ec4/` is verified live, the owner may optionally prune old manifest-less failed folders created during Dec 12–19 (`413` era) in Supabase Storage `alaya-backups`, strictly preserving verified manifest-bearing sets (`db/2026-12-19T052838-b9575ec4/` and `db/2026-12-11T160509-be1924e9/`).

### 5. Rollback Steps (If Any Host-Side Write Fails)

1. Restore previous verified release bundle via Hostinger Deployments history (or revert merge on `main` only after DB state is preserved).
2. If any DB write occurred, restore `.pre-mojibake-*.bak` or the verified offsite snapshot (`db/2026-12-19T052838-b9575ec4/`) and verify `PRAGMA integrity_check = ok` and product count parity (`57636`/`453`/`1231`).
3. Re-run `node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha <WORKING_SHA>`.

---

## Remaining External Blockers (`BLOCKED BY EXTERNAL RESOURCE`)

- **`ALY-002` / `ALY-003`:** Hostinger `/uploads` binary assets & runtime `.env` remain external to workspace.
- **`ALY-015` fresh dry-run & host apply:** Fresh Dec-19 bucket restore locally blocked on missing `SUPABASE_SERVICE_KEY` / signed URLs; owner host `--apply` awaits CSV review (`ALAYA_SNAPSHOT_VERIFIED=1`).
- **`Marketplace sync` full feed:** Requires owner hPanel `VCOMMISSION_TATACLIQ_FEED_URL` (and tokenised `ajio` feed or manual Admin upload).
- **`Discovery index` 307 (`FAILED AND REQUIRES REPAIR`):** Hostinger `hcdn`/`nginx` returns `307 -> /api/cron/discovery` after `~55–61s` across all `POST`/`GET` × `apex`/`www` combinations.
- Affiliate provider API credentials, Lighthouse/PSI field CWV (`local_lighthouse=false`), and live PostgreSQL runtime.
