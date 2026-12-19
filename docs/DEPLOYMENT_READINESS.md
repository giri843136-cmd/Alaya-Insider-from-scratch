# Deployment readiness — ALAYA INSIDER

**Updated:** 2026-12-19 · Branch `docs/r17-cron-closeout-2026-12-19` (based on `origin/main` `fe19177569f015f3e39b85979e7a2a336d52e519`)

## Status: `fe191775` LIVE, `ALY-001` & `ALY-013` CLEARED — `ALY-018` SCHEDULER DELAYED BY GITHUB, `ALY-015` HOST APPLY & MARKETPLACE ENV PENDING

- **PR #410 Merged (`fe19177569f015f3e39b85979e7a2a336d52e519`, `2026-12-19T08:14:25Z`) & Deployed Live:**
  - Both `https://alayainsider.com/api/version` (`startedAt: 2026-12-19T08:16:28.930Z`) and `https://www.alayainsider.com/api/version` (`startedAt: 2026-12-19T08:17:43.685Z`) serve `sha: "fe19177569f015f3e39b85979e7a2a336d52e519"` (`builtAt: "2026-12-19T08:15:12.716Z"`, `stale: false`, counts `57636`/`453`/`1231`).
  - `node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha 33857ab650a4c1dd137445c525fbd3a09a8b6eb0` verified `6/7 PASS` (`hasFFFD=true`; moves `6/7 -> 7/7` only after owner host `ALY-015` `--apply` + re-check against `fe191775`).
- **`ALY-013` Offsite Backup Verified Live (`COMPLETED AND VERIFIED`):** Both hosts report `backup.lastRun`: `{ at: "2026-12-19T05:28:38.726Z", ok: true, parts: 3, bytes: 97301230, products: 57636, manifest: "db/2026-12-19T052838-b9575ec4/manifest.json" }` and `backup.verification`: `{ verified: true, at: "2026-12-19T05:30:06.494Z", backup: "db/2026-12-19T052838-b9575ec4/manifest.json" }`.
- **`ALY-001` Restore Drill (`COMPLETED AND VERIFIED`):** Round-10 drill restored `db/2026-12-11T160509-be1924e9/` (`3/3` parts SHA-256 + byte verified, `71,611,488` B gz -> `427,147,264` B SQLite, `integrityCheck: ok`), verified parity (`57636`/`453`/`1231`, `0` dup slugs), smoked `200`, and deleted temp copy.
- **Discovery Post-Fix Status (`ALY-018`, `IMPLEMENTATION PENDING VERIFICATION (scheduled)`):**
  - `3/3` manual `workflow_dispatch` runs on `5f48b36a` succeeded (`50458298896` `elapsedMs=20310`, `50458823368` `elapsedMs=20304`, `50458987623` `elapsedMs=20314` — all `HTTP/2 200`, zero 307s).
  - **Scheduled trigger verdict:** `SCHEDULED TRIGGER NOT DELIVERED BY GITHUB (workflow active, cron present on main, manual dispatches green)` — `.github/workflows/discovery-index.yml` is `state: "active"` (`cron: '7,37 * * * *'`), but zero `event: "schedule"` runs queued across `07:37Z`, `08:07Z`, `08:37Z`, `09:07Z`, and `09:37Z` through `2026-12-19T09:55:44Z` (scheduler-wide pause across `discovery-index.yml`, `marketplace-sync.yml` since `07:56:45Z`, and `automations-cron.yml` since `07:02:31Z`).
  - Live telemetry (`09:22:46.286Z`): `scanned: 20000`, `missingFound: 100`, `throttled: 100`, `indexed: 0` (`51,951` products waiting — down 100 from `52,051`). Manual-dispatch remains the active operating path while waiting on GitHub Actions' cron scheduler.

---

## Owner Actions Checklist (Production Safety Preserved)

> **WARNING — MERGE TO `main` = DEPLOY TRIGGER:** Never merge without explicit owner instruction. Leave unrelated PR #398 and dependabot PRs untouched.

### 1. Observe First Green Scheduled Discovery Run (`ALY-018` Closure Gate)

- No code workaround needed (`workflow` active on `main`; manual dispatches recover `HTTP 200`). Check `Actions -> Discovery index` next session once GitHub Actions resumes `schedule` delivery and confirm `HTTP 200` (`elapsedMs ~20s`). Remember throttled passes (`indexed: 0` while `51,951` wait) are expected provider-quota pacing, not completion.

### 2. Marketplace Full Sync Unblock (`BLOCKED BY EXTERNAL RESOURCE: VCOMMISSION_FEED_URL, VCOMMISSION_TATACLIQ_FEED_URL`)

1. Open **Hostinger hPanel -> Node.js web app -> Environment variables**.
2. Set **`VCOMMISSION_FEED_URL`** to the vCommission dashboard download URL for **Ajio** (campaign `10364`).
3. Set **`VCOMMISSION_TATACLIQ_FEED_URL`** to the vCommission dashboard download URL for **Tata CLiQ** (campaign `10240`, `feedId: null` in `src/lib/marketplace-sync/sources.ts`).
4. Enter values in hPanel only — never chat, PRs, logs, or repo files.
5. Restart the Node.js application in hPanel, verify `/api/version` still serves `main`, and dispatch full **Marketplace sync** (`source` blank) expecting `HTTP 200` with every `sources[].ok === true`. (Scheduled run `50462444860` at `07:56:45Z` confirmed `ajio` hit a vCommission sign-in page and `tatacliq` refused on unset `VCOMMISSION_TATACLIQ_FEED_URL`; `source=amazon` `50449054316` green.)

### 3. Server-Side Mojibake (`ALY-015`) Cleanup Runbook (**OWNER HOST ONLY**)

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
| `Discovery index` (`50458298896`, `50458823368`, `50458987623`) | `success` (`3/3`) | Manual `POST` ×2 (`elapsedMs: 20310, 20304`) + `GET` ×1 (`elapsedMs: 20314`), all `HTTP/2 200`; `07:37Z`–`09:37Z` ticks not delivered by GitHub through `09:55:44Z` | **IMPLEMENTATION PENDING VERIFICATION (scheduled)** |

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
