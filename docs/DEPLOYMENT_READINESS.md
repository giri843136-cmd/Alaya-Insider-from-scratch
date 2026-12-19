# Deployment readiness — ALAYA INSIDER

**Updated:** 2026-12-19 · Branch `docs/r18-aly018-verified-2026-12-19` (based on `origin/main` `3b6d0a7de3698bf1c72c5052dd27df233390e7e7`)

## Status: `3b6d0a7d` LIVE, `ALY-001`, `ALY-013`, & `ALY-018` CLEARED — `ALY-015` HOST APPLY & MARKETPLACE ENV PENDING

- **PR #411 Merged (`3b6d0a7de3698bf1c72c5052dd27df233390e7e7`, `2026-12-19T11:22:05Z`) & Deployed Live:**
  - Both `https://alayainsider.com/api/version` (`startedAt: 2026-12-19T11:39:08.093Z`) and `https://www.alayainsider.com/api/version` (`startedAt: 2026-12-19T12:08:58.363Z`) serve `sha: "3b6d0a7de3698bf1c72c5052dd27df233390e7e7"` (`builtAt: "2026-12-19T11:22:55.755Z"`, `stale: false`, counts `57636`/`453`/`1231`).
  - `verify-live-deploy.mjs` stays `6/7 PASS` (`hasFFFD=true`; moves `6/7 -> 7/7` only after owner host `ALY-015` `--apply` + re-check against `<CURRENT_MAIN_SHA>`).
- **`ALY-013` Offsite Backup Verified Live (`COMPLETED AND VERIFIED`):** Both hosts report `backup.lastRun`: `{ at: "2026-12-19T05:28:38.726Z", ok: true, parts: 3, bytes: 97301230, products: 57636, manifest: "db/2026-12-19T052838-b9575ec4/manifest.json" }` and `backup.verification`: `{ verified: true, at: "2026-12-19T05:30:06.494Z", backup: "db/2026-12-19T052838-b9575ec4/manifest.json" }`.
- **`ALY-001` Restore Drill (`COMPLETED AND VERIFIED`):** Round-10 drill restored `db/2026-12-11T160509-be1924e9/` (`3/3` parts SHA-256 + byte verified, `71,611,488` B gz -> `427,147,264` B SQLite, `integrityCheck: ok`), verified parity (`57636`/`453`/`1231`, `0` dup slugs), smoked `200`, and deleted temp copy.
- **`ALY-018` Discovery Cron Recovery (`COMPLETED AND VERIFIED`):**
  - **Scheduled proof (`50477457158`, `event: "schedule"`, `head_sha: fe191775`, `10:40:59Z -> 10:42:02Z`):** `completed` / `success` (~34m GitHub delivery lag after `10:07Z`):
    - Round 1: `HTTP/2 200`, `elapsedMs: 20276`, `embedded: 100`, `throttled: 100`, `scanned: 40000`, `missingFound: 200`, `coverage.text.indexed: 5103`.
    - Round 2: `HTTP/2 200`, `elapsedMs: 20305`, `embedded: 0`, `throttled: 100`, `scanned: 20000`, `missingFound: 100`, `coverage.text.indexed: 5103`.
  - **Manual proof (`3/3` on `5f48b36a`):** `50458298896` (`POST`, `HTTP/2 200`, `elapsedMs: 20310`), `50458823368` (`POST`, `HTTP/2 200`, `elapsedMs: 20304`), `50458987623` (`GET`, `HTTP/2 200`, `elapsedMs: 20314`).
  - **Telemetry (`10:41:39.486Z`) & Honesty Note:** `scanned: 20000`, `missingFound: 100`, `throttled: 100`, `indexed: 0` (`51,851` products waiting — down from `52,051`). Cron delivers bounded slices reliably on schedule (subject to GitHub cron delivery lag, e.g. `11:37Z` unqueued as of `12:09Z`), provider quota throttles passes (`indexed: 0` with `throttled > 0` is normal), and `51,851` products still await quota — the search index is **not** complete yet.

---

## Owner Actions Checklist (Production Safety Preserved)

> **WARNING — MERGE TO `main` = DEPLOY TRIGGER:** Never merge without explicit owner instruction. Leave unrelated PR #398 and dependabot PRs untouched.

### 1. Marketplace Full Sync Unblock (`BLOCKED BY EXTERNAL RESOURCE: VCOMMISSION_FEED_URL, VCOMMISSION_TATACLIQ_FEED_URL`)

1. Open **Hostinger hPanel -> Node.js web app -> Environment variables**.
2. Set **`VCOMMISSION_FEED_URL`** to the tokenised vCommission feed URL for **Ajio** (campaign `10364`) — or upload the dashboard-downloaded feed file via **Admin -> Marketplace Sync -> upload** if the network will not tokenise it.
3. Set **`VCOMMISSION_TATACLIQ_FEED_URL`** to the vCommission dashboard feed-download URL for **Tata CLiQ** (campaign `10240`, `feedId: null` in `src/lib/marketplace-sync/sources.ts`).
4. Enter values in hPanel only — never chat, PRs, logs, or repo files.
5. Restart the Node.js application in hPanel, verify `/api/version` still serves `main`, and dispatch full **Marketplace sync** (`source` blank) expecting `HTTP 200` with every `sources[].ok === true`. (Amazon-only run `50449054316` is green; full sync `50449102742` & scheduled `50462444860` returned `HTTP 503`.)

### 2. Server-Side Mojibake (`ALY-015`) Cleanup Runbook (**OWNER HOST ONLY**)

Local fresh-set dry-run on `db/2026-12-19T052838-b9575ec4/` is **BLOCKED BY EXTERNAL RESOURCE** locally (only `.env.example` exists; no `SUPABASE_SERVICE_KEY` or signed URLs in session); Dec-11 dry-run found `totalAffected: 23` (`safeStripCount: 21`, `needsManualReviewCount: 2`, `appliedCount: 0`). Resolve `<live-db-path>` per `src/lib/db-path.ts` precedence (`DATABASE_PATH` -> external persist root `alaya-data/alaya.db` -> `./data/alaya.db` — never guess):

```bash
# 3a. (Operator shell with SUPABASE_SERVICE_KEY) Fresh Dec-19 restore + dry-run in tmpdir
SUPABASE_URL=https://lkxsekhetjlmwqkkuiyt.supabase.co SUPABASE_SERVICE_KEY=<secret> \
  node scripts/restore-offsite-backup.mjs --prefix db/2026-12-19T052838-b9575ec4 --out /tmp/alaya-r17-restore
node scripts/verify-production-snapshot.mjs --dir /tmp/alaya-r17-restore --db catalogue.db
node scripts/cleanup-mojibake-titles.mjs --db /tmp/alaya-r17-restore/catalogue.db --report /tmp/alaya-r17-restore/mojibake-report.csv

# 3b. Review mojibake-report.csv before modifying production data

# 3c. Owner executes on Hostinger host ONLY (`--apply` creates a .pre-mojibake-*.bak copy first):
ALAYA_SNAPSHOT_VERIFIED=1 node scripts/cleanup-mojibake-titles.mjs \
  --db <live-db-path> \
  --report /tmp/mojibake-applied-report.csv \
  --apply

# 3d. Re-verify cleaned DB, live storefront (6/7 -> 7/7 with hasFFFD=false), and next backup verification cycle
node scripts/verify-production-snapshot.mjs --dir <live-db-dir> --db <live-db-filename>
node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha <CURRENT_MAIN_SHA>
```

### 4. Cron Verification Status Table

| Workflow & Run ID (`fe191775` / `5f48b36a`) | Result | Finding / Evidence | Status |
|---|---|---|---|
| `Central Automations Cron` (`50449052415`, `50457570373`) | `success` | `HTTP 200` on dispatch & `07:02:31Z` schedule (no newer schedule queued through `09:55Z`) | **COMPLETED AND VERIFIED** |
| `Marketplace sync` (`50449054316`, `source=amazon`) | `success` | `HTTP 200` workflow green (Amazon step body also logs `"products table is not readable yet"`) | **COMPLETED AND VERIFIED** (Amazon leg) |
| `Marketplace sync` (`50449102742`, `50462444860` `07:56:45Z`) | `failure` | `HTTP 503` — `ajio` hit `network.vcommission.com` sign-in page (`VCOMMISSION_FEED_URL`), `tatacliq` unset (`VCOMMISSION_TATACLIQ_FEED_URL`) | **BLOCKED BY EXTERNAL RESOURCE** |
| `Discovery index` (`50477457158` schedule; `50458298896`, `50458823368`, `50458987623` manual) | `success` (`4/4`) | Scheduled `50477457158` (`HTTP/2 200` R1 `elapsedMs: 20276` `embedded: 100` / R2 `elapsedMs: 20305` `throttled: 100`, `51,851` waiting) + `3/3` manual `HTTP/2 200` (`~20.3s`); GitHub cron lags (`11:37Z` unqueued at `12:09Z`), index not complete | **COMPLETED AND VERIFIED** (`ALY-018`) |

### 5. Rollback Steps (If Any Live Check or Host Apply Fails)

1. Restore previous verified release bundle via Hostinger Deployments history (or revert merge on `main` only after DB state is preserved).
2. If any DB write occurred, restore the `.pre-mojibake-*.bak` file or verified offsite snapshot (`db/2026-12-19T052838-b9575ec4/`) and verify `PRAGMA integrity_check = ok` and count parity (`57636`/`453`/`1231`).
3. Re-run `node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha <WORKING_SHA>`.

---

## Remaining External Blockers (`BLOCKED BY EXTERNAL RESOURCE`)

- **`ALY-002` / `ALY-003`:** Hostinger `/uploads` binary assets & runtime `.env` remain external to workspace.
- **`ALY-015` fresh dry-run & host apply:** Fresh Dec-19 bucket restore locally blocked on missing `SUPABASE_SERVICE_KEY` / signed URLs; owner host `--apply` awaits CSV review (`ALAYA_SNAPSHOT_VERIFIED=1`).
- **`Marketplace sync` full feed:** Requires owner hPanel `VCOMMISSION_FEED_URL` and `VCOMMISSION_TATACLIQ_FEED_URL`.
- Affiliate provider API credentials, Lighthouse/PSI field CWV (`local_lighthouse=false`), and live PostgreSQL runtime.
