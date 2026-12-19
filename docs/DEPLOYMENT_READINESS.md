# Deployment readiness — ALAYA INSIDER

**Updated:** 2026-12-19 · Branch `docs/r15-discovery-verified-2026-12-19` (based on `origin/main` `5f48b36a0bc13aa472e6b5efc68f8154f0af8ef9`)

## Status: `5f48b36a` LIVE, `ALY-001` & `ALY-013` CLEARED, DISCOVERY DISPATCHES `200` (`~20.3s`) — AWAITING SCHEDULED CRON, `ALY-015` HOST APPLY & MARKETPLACE ENV

- **PR #409 Merged (`5f48b36a0bc13aa472e6b5efc68f8154f0af8ef9`, `2026-12-19T07:07:37Z`) & Deployed Live:**
  - Both `https://alayainsider.com/api/version` (`startedAt: 2026-12-19T07:09:48.218Z`) and `https://www.alayainsider.com/api/version` (`startedAt: 2026-12-19T07:09:54.561Z`) serve `sha: "5f48b36a0bc13aa472e6b5efc68f8154f0af8ef9"` (`builtAt: "2026-12-19T07:08:41.804Z"`, `stale: false`).
  - `node scripts/verify-live-deploy.mjs --url https://alayainsider.com --sha 33857ab650a4c1dd137445c525fbd3a09a8b6eb0` verified `6/7 PASS` (moving `6/7 -> 7/7` only after owner host `ALY-015` `--apply` + `hasFFFD=false`).
- **`ALY-013` Offsite Backup Verified Live (`COMPLETED AND VERIFIED`):** Both hosts report `backup.lastRun`: `{ at: "2026-12-19T05:28:38.726Z", ok: true, parts: 3, bytes: 97301230, products: 57636, manifest: "db/2026-12-19T052838-b9575ec4/manifest.json" }` and `backup.verification`: `{ verified: true, at: "2026-12-19T05:30:06.494Z", backup: "db/2026-12-19T052838-b9575ec4/manifest.json" }`.
- **`ALY-001` Restore Drill (`COMPLETED AND VERIFIED`):** Round-10 drill restored `db/2026-12-11T160509-be1924e9/` (`3/3` parts SHA-256 + byte verified, `71,611,488` B gz -> `427,147,264` B SQLite, `integrityCheck: ok`), verified parity (`57636`/`453`/`1231`, `0` dup slugs), smoked `200`, and deleted temp copy.
- **Discovery Post-Fix Dispatches (`ALY-018`, `IMPLEMENTATION PENDING VERIFICATION`):**
  - `POST` apex #1 (`50458298896`, `07:10:24Z->07:10:58Z`): `success`, `HTTP/2 200`, `elapsedMs: 20310`, `rounds: 2`, `scanned: 40000`, `missingFound: 200`, `throttled: 200`, `coverage.text.indexed: 4903`.
  - `POST` apex #2 (`50458823368`, `07:16:06Z->07:16:40Z`): `success`, `HTTP/2 200`, `elapsedMs: 20304`, `rounds: 1`, `scanned: 20000`, `missingFound: 100`, `throttled: 100`.
  - `GET` apex #1 (`50458987623`, `07:17:59Z->07:18:32Z`): `success`, `HTTP/2 200`, `elapsedMs: 20314`, `rounds: 1`, `scanned: 20000`, `missingFound: 100`, `throttled: 100`.
  - `/api/version` advanced `discovery.lastRunAt` to `2026-12-19T07:18:08.944Z` (`52,051` products waiting under AI quota); zero 307s across all 3 manual runs. Pending only `1` green automatic `event: schedule` trigger (`7,37 * * * *`; `07:37Z` tick had not queued by `08:08:53Z`) before closing `ALY-018` as `COMPLETED`.

---

## Owner Actions Checklist (Production Safety Preserved)

> **WARNING — MERGE TO `main` = DEPLOY TRIGGER:** Never merge without explicit owner instruction. Leave unrelated PR #398 and dependabot PRs untouched.

### 1. Observe First Green Scheduled Discovery Run (`ALY-018` Closure Gate)

- Confirm the next automatic `Discovery index` (`event: schedule`, `cron: '7,37 * * * *'`) run on `main` (`5f48b36a`) completes `success` with all rounds `HTTP 200` (`elapsedMs ~20s`), closing `ALY-018`.

### 2. Marketplace Full Sync Unblock (`BLOCKED BY EXTERNAL RESOURCE: VCOMMISSION_FEED_URL, VCOMMISSION_TATACLIQ_FEED_URL`)

1. Open **Hostinger hPanel -> Node.js web app -> Environment variables**.
2. Set **`VCOMMISSION_FEED_URL`** to the vCommission dashboard tokenised feed-download URL for **Ajio** (campaign `10364`).
3. Set **`VCOMMISSION_TATACLIQ_FEED_URL`** to the vCommission dashboard feed-download URL for **Tata CLiQ** (campaign `10240`, `feedId: null` in `src/lib/marketplace-sync/sources.ts`).
4. Enter values in hPanel only — never chat, PRs, logs, or repo files.
5. Restart the Node.js application in hPanel, verify `/api/version` serves `main`, and dispatch full **Marketplace sync** (`source` blank) expecting `HTTP 200` with every `sources[].ok === true`. (Amazon-only run `50449054316` is green.)

### 3. Server-Side Mojibake (`ALY-015`) Cleanup Runbook (**OWNER HOST ONLY**)

Local fresh-set dry-run on `db/2026-12-19T052838-b9575ec4/` is **BLOCKED BY EXTERNAL RESOURCE** locally (only `.env.example` exists; no `SUPABASE_SERVICE_KEY` or signed URLs in session); Dec-11 dry-run found `totalAffected: 23` (`safeStripCount: 21`, `needsManualReviewCount: 2`, `appliedCount: 0`). Resolve `<live-db-path>` per `src/lib/db-path.ts` precedence (`DATABASE_PATH` -> external persist root `alaya-data/alaya.db` -> `./data/alaya.db` — never guess):

```bash
# 3a. (Operator shell with SUPABASE_SERVICE_KEY) Fresh Dec-19 restore + dry-run in tmpdir
SUPABASE_URL=https://lkxsekhetjlmwqkkuiyt.supabase.co SUPABASE_SERVICE_KEY=<secret> \
  node scripts/restore-offsite-backup.mjs --prefix db/2026-12-19T052838-b9575ec4 --out /tmp/alaya-r15-restore
node scripts/verify-production-snapshot.mjs --dir /tmp/alaya-r15-restore --db catalogue.db
node scripts/cleanup-mojibake-titles.mjs --db /tmp/alaya-r15-restore/catalogue.db --report /tmp/alaya-r15-restore/mojibake-report.csv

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

| Workflow & Run ID (`5f48b36a` / `33857ab6`) | Result | Finding / Evidence | Status |
|---|---|---|---|
| `Central Automations Cron` (`50449052415`, `50457570373`) | `success` | `HTTP 200` on dispatch & `07:02Z` schedule | **COMPLETED AND VERIFIED** |
| `Marketplace sync` (`50449054316`, `source=amazon`) | `success` | `HTTP 200` workflow green | **COMPLETED AND VERIFIED** (Amazon leg) |
| `Marketplace sync` (`50449102742`, full `source=""`) | `failure` | `HTTP 503` — needs `VCOMMISSION_FEED_URL` & `VCOMMISSION_TATACLIQ_FEED_URL` | **BLOCKED BY EXTERNAL RESOURCE** |
| `Discovery index` (`50458298896`, `50458823368`, `50458987623`) | `success` (`3/3`) | `POST` ×2 (`elapsedMs: 20310, 20304`) + `GET` ×1 (`elapsedMs: 20314`), all `HTTP/2 200`; `07:37Z` `schedule` trigger not yet queued by `08:08Z` | **IMPLEMENTATION PENDING VERIFICATION** (awaiting 1 green `schedule` run) |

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
