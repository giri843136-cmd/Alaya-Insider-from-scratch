# Deployment readiness — ALAYA INSIDER

**Updated:** 2026-12-18 · Branch `repair/autonomous-platform-r2-2026-12-18` (PR #401, based cleanly on `origin/main` `9fe029be`)

## Status: SOFTWARE & LOCAL VERIFICATION COMPLETE — PRODUCTION RELEASE BLOCKED BY EXTERNAL GATES

No production write, Hostinger upload, or live deployment was performed or claimed. All local software checks on PR #401 execute against isolated temporary databases and synthetic fixtures.

---

## Owner Release & Verification Checklist (Ordered — Do Not Skip Steps)

### (a) Pre-Merge Gates — **BLOCKED BY EXTERNAL RESOURCE**

Do **NOT** merge PR #401 to `main` until all four items below are captured and verified:

1. **Verified Hostinger SQLite DB Snapshot (`ALY-001` — BLOCKED):**
   - Download/copy the active production `alaya.db` (plus `-wal`/`-shm` if present) outside Hostinger deploy paths, record its SHA-256 checksum, and capture exact row counts (`products`, `categories`, `brands`, `collections`, `affiliate_links`, `affiliate_clicks`, `media`, `users`).
2. **Verified Hostinger `/uploads` Inventory (`ALY-002` — BLOCKED):**
   - Snapshot all binary assets under production `/uploads` and reconcile filenames against DB `products.primary_image`, `products.gallery_images`, and `media` rows.
3. **Isolated Restore Proof (`ALY-013` — BLOCKED):**
   - Copy the captured production DB snapshot + `/uploads` archive to a disposable host/local test path, run `PRAGMA integrity_check` (`ok`), `PRAGMA foreign_key_check` (`0` violations), verify expected row counts match step 1, and verify the remote Supabase `alaya-backups` archive checksum/restore path separately if used for off-site recovery.
4. **Runtime Environment Audit (`ALY-003` — BLOCKED):**
   - Confirm production `.env` contains strong `AUTH_SECRET`, `CRON_SECRET`, `DATABASE_PATH` outside deploy directory (`../persistent-data/alaya.db`), and valid `UPLOAD_DIR`.

### (b) Merge Warning — Hostinger Deployment Trigger

- **CRITICAL:** Merging PR #401 into `main` triggers/prepares Hostinger production deployment (and Vercel git integration where linked).
- Only click **Merge** on PR #401 after step (a) backup + isolated restore proof succeed AND `.build-identity.json` matches the PR head cleanly.
- If using manual archive deploy (`scripts/make-deploy-archive.mjs`), cut the tarball from a clean checkout of the merged `main` commit (`npm run build` runs pre-deploy backup hook automatically when running inside a Hostinger deploy directory).

### (c) Post-Deploy Live Checks (Expected Exact Results)

Immediately after live deployment completes on `https://alayainsider.com/`, verify:

1. **`GET https://alayainsider.com/collections`**
   - **Expected:** `200 OK`; **zero** occurrences of `"0 products"` cards (`ALY-014` empty collections hidden).
2. **`GET https://alayainsider.com/`**
   - **Expected:** `200 OK`; no product card repeated across homepage rails (`Featured`, `Trending`, `Most Clicked`, `The Alaya Edit` — `ALY-016`), no `Edit 01` internal label, no duplicate search bar.
3. **Catalog & New Writes (`ALY-015` Hardening Guard):**
   - **Expected:** No literal Unicode replacement characters (`\uFFFD`) in any newly created/updated/imported product titles or descriptions (new API/UTF-8 import rejection active; existing live catalog mojibake cleanup remains a separate post-backup data repair task).
4. **`GET https://alayainsider.com/api/admin/build` (Authenticated Admin Session)**
   - **Expected:** `200 OK`; returned build marker `sha` equals the **exact 40-hex commit SHA merged onto `main`**, `markerVersion: 1`, `treeVerified: true`.
5. **`GET https://alayainsider.com/api/admin/products` (Unauthenticated Request — No Cookies/Bearer)**
   - **Expected:** `401 Unauthorized` (fail-closed admin API boundary).

### (d) Rollback Steps (If Any Check in Step (c) Fails)

1. Immediately restore the pre-merge immutable deploy bundle / redeploy previous verified release SHA from Hostinger deploy history (or revert the merge commit on `main` only after DB state is protected).
2. If any database schema or catalog mutation occurred during deploy, stop writes and restore the verified step `(a)(1)` SQLite `alaya.db` snapshot + verify `PRAGMA integrity_check = ok` and exact row count parity against the pre-merge baseline.
3. Re-check `GET /api/admin/build` (marker `sha` restored to prior working release), `/`, `/collections`, `/go/[slug]`, and unauthenticated `/api/admin/products` (`401`).

---

## Completed and Verified Locally (`repair/autonomous-platform-r2-2026-12-18`)

- Rebased cleanly onto `origin/main` (`9fe029be`), preserving Next.js `16.5.3` (`PR #399`), font preload fix (`PR #400`), `BibaStoreLink`, empty-collection filter (`ALY-014`), homepage rail dedup (`ALY-016`), and closed Supabase grants/Auth URL fixes (`ALY-011` / `ALY-012` per [docs/PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md](file:///C:/Users/rocki/.gemini/antigravity/scratch/Alaya-Insider-from-scratch/docs/PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md)).
- Cross-platform `.build-identity.json` line-ending normalization (`scripts/lib/source-identity.mjs`) verified without prior bake across CRLF (Windows) and LF (Linux) checkouts.
- Server-side `U+FFFD` replacement-character guard (`src/lib/product-write-validation.ts`) wired across admin product create/update APIs and UTF-8 CSV import (`parseImportCsv`, `insertProduct`).
- `npx tsc --noEmit`, `npm run lint` (`0` errors, `0` warnings), `npm run build` (`93` App Router routes), `npm test -- --maxWorkers=4`, `scripts/bench-200k-csv.ts` (`200,000` rows), and `scripts/cdp-full-qa.mjs` verified against the final commit tree and pasted verbatim in PR #401 and [docs/TEST_RESULTS.md](file:///C:/Users/rocki/.gemini/antigravity/scratch/Alaya-Insider-from-scratch/docs/TEST_RESULTS.md).

## External Blockers Summary (`BLOCKED BY EXTERNAL RESOURCE`)

- Hostinger production SQLite DB snapshot (`ALY-001`), `/uploads` binary assets (`ALY-002`), live runtime secrets (`ALY-003`), remote Supabase backup bytes/restore proof (`ALY-013`), live catalog mojibake data cleanup (`ALY-015` data fix awaiting backup), affiliate provider API credentials, GitHub Actions CI billing (`ALY-017`), live PostgreSQL runtime, real-user field CWV/INP, and production deployment.
