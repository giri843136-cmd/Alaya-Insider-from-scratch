# Deployment readiness — ALAYA INSIDER

**Updated:** 2026-12-19 · Branch `fix/round13-discovery-deadline-2026-12-19` (based on `origin/main` `2a29354d3a1a78e2bb43b91551e609eaa90be0ae`)

## Status: DEPLOYED (`33857ab6`), `ALY-001` & `ALY-013` CLEARED — DISCOVERY FIX PR READY (`IMPLEMENTATION PENDING VERIFICATION` POST-MERGE)

- **PRs #407–#408 Merged to `main` (`2a29354d3a1a78e2bb43b91551e609eaa90be0ae`):** Both live hosts serve `33857ab6` (PR #408 updated CI/docs/identity without altering app runtime).
- **Hostinger Build `01a28cc3-cda9-7d6c-baaa-76bc5cd749c3` & Live Deploy (`COMPLETED AND VERIFIED`):**
  - `predeploy-backup.mjs` passed cleanly via `mode: "external-database-served-by-live-deployment"`, `snapshot: "none"`, `pagesListed: 4`, `newestManifestCandidate: "2026-12-11T160509-be1924e9"`, `staleWaived: true` (`archiveAgeHours: 181.36`), exact count parity (`products: 57636`, `categories: 453`, `brands: 1231`), `liveApp.reason: "external-database-healthy-and-stale-offsite-backup-verified-with-exact-live-count-parity"`.
  - Both `https://alayainsider.com/api/version` and `https://www.alayainsider.com/api/version` serve `sha: "33857ab650a4c1dd137445c525fbd3a09a8b6eb0"` (`builtAt: "2026-12-19T05:26:55.661Z"`, `stale: false`, `products: 57636`, `categories: 453`, `brands: 1231`).
  - `node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha 33857ab650a4c1dd137445c525fbd3a09a8b6eb0`: `6/7 PASS` (`admin_build_unauth_401`, `deploy_sha_match`, `collections_non_empty` `zeroProductLabels=0`, `robots_txt`, `sitemap_xml`, `missing_product_404`; `homepage_clean_and_deduped: status=200 hasFFFD=true railsChecked=3 repeatedSlugs=none` — moves `6/7 -> 7/7` only after owner `ALY-015` `--apply`).
- **`ALY-013` Offsite Backup Verified Live (`COMPLETED AND VERIFIED`):**
  - First boot under `33857ab6` uploaded the split seed (`db/2026-12-19T052838-b9575ec4/` with `catalogue.db.gz.part-01..03`, `catalogue-seed.json.part-01..10`, and `manifest.json` `4,356` B).
  - `/api/version` reports `backup.lastRun`: `{ at: "2026-12-19T05:28:38.726Z", ok: true, parts: 3, bytes: 97301230, products: 57636, manifest: "db/2026-12-19T052838-b9575ec4/manifest.json" }` and `backup.verification`: `{ verified: true, at: "2026-12-19T05:30:06.494Z", backup: "db/2026-12-19T052838-b9575ec4/manifest.json" }` on both hosts.
- **`ALY-001` Restore Drill (`COMPLETED AND VERIFIED`):** Round-10 drill restored `db/2026-12-11T160509-be1924e9/` (`3/3` parts SHA-256 + byte verified, `71,611,488` B gz -> `427,147,264` B SQLite, `integrityCheck: ok`), verified exact parity (`57636`/`453`/`1231`, `0` dup slugs), smoked `200` on isolated boot, and deleted temp dir (`SMOKE_TMP_EXISTS_AFTER_CLEANUP=False`).
- **Round 13 Discovery Deadline Fix (`IMPLEMENTATION PENDING VERIFICATION` post-merge):**
  - **Root cause:** `backfillEverything()` (`src/lib/discovery/backfill-runner.ts`, `TIME_BUDGET_MS = 20_000`) checked `Date.now() > deadline` only between rounds, while `embedTextBatch()` (`src/lib/discovery/provider.ts`) had no `AbortSignal` and `pace()` slept unbounded in `5s` chunks for 429 `blockedUntil` (`~47s`) / 60s RPM resets + `20s` per-batch fetches, causing Hostinger `hcdn`/`nginx` to emit `HTTP/2 307 location: /api/cron/discovery` at `~55–61s`.
  - **Fix:** Threaded one `AbortController` timed at `TIME_BUDGET_MS` (`20_000`) through `drainText`/`drainImage` -> `backfillIndex`/`backfillImageIndex` -> `embedTextBatch`/`embedImage`; `pace()` races sleeps via `sleepWithSignal`, fetches combine the `20s` batch timeout and caller signal (`combineWithTimeout`), and deadline-aborted items return retryable `budget_deadline_exceeded` without writing local fallback vectors (`complete=false`). Verified across `14` Jest suites (`102/102` tests passing); live verification runs only after the owner merges this PR.

---

## Owner Actions Checklist (Production Safety Preserved)

> **WARNING — MERGE TO `main` = DEPLOY TRIGGER:** Do **not** merge without explicit owner instruction. Leave unrelated PR #398 and dependabot PRs untouched.

### 1. Merge Round 13 Discovery Deadline Fix & Re-Verify Live Crons

1. Merge the Round 13 PR (`fix/round13-discovery-deadline-2026-12-19`) into `main` (auto-triggers Hostinger build/deploy).
2. Confirm `/api/version` moves to `<MERGED_SHA>`.
3. Dispatch `Discovery index` (`POST` apex ×2, `GET` apex ×1) and expect `HTTP 200` with bounded `elapsedMs` (`< 60s`) and advancing cursor / `discovery.lastRunAt`. **Do not mark Discovery recovered until these post-merge runs succeed.**

### 2. Marketplace Full Sync Unblock (`BLOCKED BY EXTERNAL RESOURCE: VCOMMISSION_FEED_URL, VCOMMISSION_TATACLIQ_FEED_URL`)

1. Open **Hostinger hPanel -> Node.js web app -> Environment variables**.
2. Set **`VCOMMISSION_FEED_URL`** to the vCommission dashboard tokenised feed-download URL for **Ajio** (campaign `10364`; `50449102742` showed the existing URL returned a vCommission sign-in page).
3. Set **`VCOMMISSION_TATACLIQ_FEED_URL`** to the vCommission dashboard feed-download URL for **Tata CLiQ** (campaign `10240`, `feedId: null` in `src/lib/marketplace-sync/sources.ts`).
4. Never paste raw feed URLs or tokens into chat, PRs, logs, or repo files.
5. Restart the Node.js application in hPanel, verify `/api/version` still serves `main`, and dispatch full **Marketplace sync** (`source` blank) expecting `HTTP 200` with all `sources[].ok === true`.

### 3. Server-Side Mojibake (`ALY-015`) Cleanup Runbook (**OWNER HOST ONLY**)

Verified live backup (`db/2026-12-19T052838-b9575ec4/manifest.json`) and Round-10 restore drill both exist. Local fresh-set dry-run on `db/2026-12-19T052838-b9575ec4/` is **BLOCKED BY EXTERNAL RESOURCE** locally (env check confirmed only `.env.example` exists; no `SUPABASE_SERVICE_KEY` or signed URLs in session); Dec-11 dry-run found `totalAffected: 23` (`safeStripCount: 21`, `needsManualReviewCount: 2`, `appliedCount: 0`). Resolve `<live-db-path>` using `src/lib/db-path.ts` precedence (`DATABASE_PATH` if set, else external persist root `alaya-data/alaya.db`, else `./data/alaya.db` — never guess):

```bash
# 3a. (Operator shell with SUPABASE_SERVICE_KEY) Fresh Dec-19 restore + dry-run in tmpdir
SUPABASE_URL=https://lkxsekhetjlmwqkkuiyt.supabase.co SUPABASE_SERVICE_KEY=<secret> \
  node scripts/restore-offsite-backup.mjs --prefix db/2026-12-19T052838-b9575ec4 --out /tmp/alaya-r13-restore
node scripts/verify-production-snapshot.mjs --dir /tmp/alaya-r13-restore --db catalogue.db
node scripts/cleanup-mojibake-titles.mjs --db /tmp/alaya-r13-restore/catalogue.db --report /tmp/alaya-r13-restore/mojibake-report.csv

# 3b. Inspect mojibake-report.csv (verify SAFE_STRIP proposals and handle NEEDS_MANUAL_REVIEW manually if desired)

# 3c. Owner executes on Hostinger host ONLY after reviewing the CSV (`--apply` creates .pre-mojibake-*.bak first):
ALAYA_SNAPSHOT_VERIFIED=1 node scripts/cleanup-mojibake-titles.mjs \
  --db <live-db-path> \
  --report /tmp/mojibake-applied-report.csv \
  --apply

# 3d. Re-verify cleaned DB, live storefront (6/7 -> 7/7 with hasFFFD=false), and next backup verification cycle
node scripts/verify-production-snapshot.mjs --dir <live-db-dir> --db <live-db-filename>
node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha <CURRENT_MAIN_SHA>
```

### 4. Cron Verification Status Table

| Workflow & Run ID (`33857ab6`) | Result | Finding / Root Cause | Status |
|---|---|---|---|
| `Central Automations Cron` (`50449052415`) | `success` | `HTTP 200`, `{"ok":true,"paused":false,"ran":[...]}` | **COMPLETED AND VERIFIED** (Recovered) |
| `Marketplace sync` (`50449054316`, `source=amazon`) | `success` | `HTTP 200` job (`report.errors: ["products table is not readable yet"]` logged separately) | **COMPLETED AND VERIFIED** (Amazon workflow green) |
| `Marketplace sync` (`50449102742`, full `source=""`) | `failure` | `HTTP 503` — `ajio` hit sign-in page (`VCOMMISSION_FEED_URL`); `tatacliq` unset (`VCOMMISSION_TATACLIQ_FEED_URL`) | **BLOCKED BY EXTERNAL RESOURCE** |
| `Discovery index` (`50449364647`, `50452987936`, `50453240910`, `50452995851`) | `failure` | Pre-fix `33857ab6` unbounded `pace()` exceeded ~55–61s Hostinger window -> `hcdn` `307 -> /api/cron/discovery`; Round-13 fix ready | **IMPLEMENTATION PENDING VERIFICATION** (awaiting PR merge + post-merge `POST` ×2 / `GET` ×1 runs) |

### 5. Rollback Steps (If Any Live Check or Host Apply Fails)

1. Restore previous verified release bundle via Hostinger Deployments history (or revert merge on `main` only after DB state is preserved).
2. If any DB write occurred, restore the `.pre-mojibake-*.bak` file or verified offsite snapshot (`db/2026-12-19T052838-b9575ec4/`) and verify `PRAGMA integrity_check = ok` and count parity (`57636`/`453`/`1231`).
3. Re-run `node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha <WORKING_SHA>`.

---

## Remaining External Blockers (`BLOCKED BY EXTERNAL RESOURCE`)

- **`ALY-002` / `ALY-003`:** Hostinger `/uploads` binary assets & runtime `.env` remain external to workspace.
- **`ALY-015` fresh dry-run & host apply:** Fresh Dec-19 bucket restore locally blocked on missing `SUPABASE_SERVICE_KEY` / signed URLs; owner host `--apply` awaits CSV review (`ALAYA_SNAPSHOT_VERIFIED=1`).
- **`Marketplace sync` full feed:** Requires owner hPanel `VCOMMISSION_FEED_URL` and `VCOMMISSION_TATACLIQ_FEED_URL`.
- **`Discovery index` post-fix verification:** PR awaits owner merge to `main` before live `POST`/`GET` re-dispatch.
- Affiliate provider API credentials, Lighthouse/PSI field CWV (`local_lighthouse=false`), and live PostgreSQL runtime.
