# ALAYA INSIDER — Data Preservation & Recovery Verification Report

**Branch:** `fix/round13-discovery-deadline-2026-12-19` (based cleanly on `origin/main` `2a29354d`)
**Date:** 2026-12-19

---

## 1. Authoritative Local Paths & Phase-1 Preservation Baseline

- **Phase-1 Preservation Inventory (`docs/PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md`):** Present and preserved verbatim from `origin/main` (`9fe029be`). Note that Supabase `anon`/`authenticated` privilege revocation (`ALY-011`) and Supabase Auth `site_url` / allow-list updates (`ALY-012`) are recorded and verified therein. Supabase holds 51 sample catalog rows and backup object metadata, but **is not the authoritative live production catalogue**.
- **Database Resolution (`src/lib/db-path.ts` & `src/lib/db.ts`):** When `DATABASE_PATH` is unset, production resolves outside the deploy bundle (`../persistent-data/alaya.db` on Hostinger or persistent root) to survive deploys; local verification uses isolated temporary databases under `os.tmpdir()`.
- **Media Storage (`src/lib/media-storage.ts` & `src/app/api/uploads/[filename]/route.ts`):** Enforces persistent storage containment and path traversal rejection (`400`/`404`); `DELETE /api/media` returns `409 Conflict` for referenced `in_use` assets unless `force: true` is confirmed.
- **Seed Snapshot (`src/lib/persisted-seed.ts`):** `queueSeedRefresh()` debounces (`clearTimeout` + 3s quiet window) catalogue snapshot exports without mid-import memory spikes (`src/lib/__tests__/import-leak.guard.test.ts`).

---

## 2. Production Assets Remaining Blocked (`BLOCKED BY EXTERNAL RESOURCE`)

| Asset / System | Current State | Status |
|---|---|---|
| Hostinger live SQLite DB (`alaya.db`) snapshot | Absent in local workspace (`ALY-001`) | **BLOCKED BY EXTERNAL RESOURCE** |
| Hostinger `/uploads` binary assets inventory | Absent in local workspace (`ALY-002`) | **BLOCKED BY EXTERNAL RESOURCE** |
| Production `.env`, `AUTH_SECRET`, `CRON_SECRET` & affiliate API keys | Absent in local workspace (`ALY-003`) | **BLOCKED BY EXTERNAL RESOURCE** |
| Supabase `alaya-backups` live backup & restore (`ALY-001`, `ALY-013`) | `ALY-001`: Round-10 drill restored `db/2026-12-11T160509-be1924e9/` cleanly in `os.tmpdir()` (`3/3` parts SHA-256 + byte verified = `71,611,488` B gz -> `427,147,264` B SQLite, `integrityCheck: ok`, parity `57636`/`453`/`1231`, `0` dup slugs, temp bytes deleted). `ALY-013`: Live `33857ab6` boot landed `db/2026-12-19T052838-b9575ec4/manifest.json` (`3` db parts + `10` seed parts, `97,301,230` B, `57,636` products) with `lastRun.ok: true` (`05:28:38Z`) and `verification.verified: true` (`05:30:06Z`) on both apex & `www` | **COMPLETED AND VERIFIED** (`ALY-001` & `ALY-013`) |
| Live product title mojibake cleanup (`U+FFFD`) | Dec-11 dry-run executed on `db/2026-12-11T160509-be1924e9/` (`totalAffected: 23`, `safeStripCount: 21`, `needsManualReviewCount: 2`, `appliedCount: 0`); fresh Dec-19 (`db/2026-12-19T052838-b9575ec4/`) dry-run locally blocked (`SUPABASE_SERVICE_KEY` / signed URLs absent); owner host `--apply` awaits execution under `ALAYA_SNAPSHOT_VERIFIED=1` (`ALY-015`) | **BLOCKED BY EXTERNAL RESOURCE** (Dec-11 dry-run complete; Dec-19 creds & host apply pending) |

No live production database, live media, or production deployment was mutated or fabricated.

---

## 3. Isolated Backup, Restore & 200k Preservation Verification (`os.tmpdir()`)

- **SQLite `VACUUM INTO` Corruption & Restore Test (`src/lib/__tests__/e2e-synthetic-catalogue.test.ts`):** Copied populated temporary SQLite DB via `VACUUM INTO`, corrupted target DB bytes, restored from backup, and verified read-only `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check` (`0` violations), and exact product row count parity.
- **200,000-Row CSV Safety (`scripts/bench-200k-csv.ts`):** Uninterrupted benchmark inserted `200,000` valid rows cleanly (`41` batched slices, `104,530 ms`), rejected `2` invalid rows without silent sibling loss, executed a `5,000`-row idempotent retry with `0` duplicate creations (`4,685 ms`), and streamed `200,000` CSV rows (`8.8 MiB`) in `797 ms` (`+0.1 MiB` RSS).
