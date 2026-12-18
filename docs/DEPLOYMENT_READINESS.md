# Deployment readiness — ALAYA INSIDER

**Updated:** 2026-12-18 · Branch `repair/autonomous-platform-r2-2026-12-18` (based cleanly on `origin/main` `9fe029be`)

## Status: SOFTWARE & LOCAL VERIFICATION COMPLETE — PRODUCTION RELEASE BLOCKED BY EXTERNAL GATES

No production write, Hostinger upload, or live deployment was performed or claimed. All local code, build, scalability, security, browser QA, and test requirements on `repair/autonomous-platform-r2-2026-12-18` are verified in isolation; exact `HEAD` command outputs are pasted in the open GitHub PR and recorded in [docs/TEST_RESULTS.md](file:///C:/Users/rocki/.gemini/antigravity/scratch/Alaya-Insider-from-scratch/docs/TEST_RESULTS.md).

### Completed and verified locally (`repair/autonomous-platform-r2-2026-12-18`)

- Rebased cleanly onto `origin/main` (`9fe029be`), preserving Next.js `16.5.3` (`PR #399`), font preload fix (`PR #400`), `BibaStoreLink`, empty-collection filter (`ALY-014`), homepage rail dedup (`ALY-016`), and closed Supabase grants/Auth URL fixes (`ALY-011` / `ALY-012` per [docs/PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md](file:///C:/Users/rocki/.gemini/antigravity/scratch/Alaya-Insider-from-scratch/docs/PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md)).
- Dependencies installed via clean lockfile (`npm ci --ignore-scripts`).
- TypeScript (`npx tsc --noEmit`), ESLint (`npm run lint` — `0` errors, `0` warnings), Next.js `16.5.3` production build (`93` App Router routes), and full Jest test suite (`npm test -- --maxWorkers=4`) verified against baked clean PR head commit (`.build-identity.json` generated via `scripts/bake-committed-identity.mjs`).
- `200,000`-row CSV import & streaming export verified in one uninterrupted run (`scripts/bench-200k-csv.ts`: `104,530 ms` import, `0` retry duplicates, `797 ms` export).
- Synthetic-catalogue browser QA (`scripts/cdp-full-qa.mjs`) verified `23` public routes, Worldwide & India affiliate `/go/` redirects (`302`/`307`) + `+1` click increment, `ALY-014` empty-collection suppression, admin SEO publish gate + publish flow, `401` unauthenticated API rejection, `0` console/network/broken-image issues, `0` horizontal overflow (`375`–`1440` px), and `CLS <= 0.0583` (`0` on `/admin/products`).
- Isolated SQLite `VACUUM INTO` corruption-and-restore parity verified in `src/lib/__tests__/e2e-synthetic-catalogue.test.ts`.

### Remaining external release blockers (`BLOCKED BY EXTERNAL RESOURCE`)

1. **Hostinger live SQLite DB snapshot (`ALY-001`):** Production catalogue bytes not present locally; required before any production migration or live mojibake title cleanup (`ALY-015`).
2. **Hostinger `/uploads` binary assets inventory (`ALY-002`):** Required for image-reference reconciliation against the live catalogue.
3. **Production host secrets & deployment credentials (`ALY-003`):** `.env`, `AUTH_SECRET`, `CRON_SECRET`, Hostinger SSH/deploy target, and live runtime PostgreSQL server absent locally.
4. **Remote Supabase `alaya-backups` download & isolated restore test (`ALY-013`):** Only object metadata was inspectable previously; byte checksum + isolated restore proof requires external access.
5. **Affiliate provider API credentials:** Live Amazon/CJ/Impact/vCommission credentials not present in workspace.
6. **GitHub Actions CI billing (`ALY-017`) & Real-user field CWV/INP:** Hosted GitHub CI runners disabled by billing; field CrUX/INP requires live traffic post-approved deployment.

### Pre-deploy operator checklist (after PR approval & external snapshots)

1. Capture verified snapshot + checksum of Hostinger `alaya.db` and `/uploads`, and verify isolated restore + `PRAGMA integrity_check = ok`.
2. Verify target `.env` (`AUTH_SECRET`, `CRON_SECRET`, `DATABASE_PATH` outside deploy directory).
3. Build from clean tagged PR merge commit (`npm run build`), verify `.build-identity.json`, deploy via immutable release script with pre-deploy backup, and re-verify live `/collections`, homepage rails, and mojibake cleanup (`ALY-015`).
