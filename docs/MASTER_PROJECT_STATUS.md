# ALAYA INSIDER — Master Project Status Ledger

**Repository:** `https://github.com/giri843136-cmd/Alaya-Insider-from-scratch`  
**Base Branch:** `origin/main` (`9fe029be`)  
**Active Repair Branch:** `repair/autonomous-platform-r2-2026-12-18`  
**Last Updated:** 2026-12-18  

---

## Baseline & Corrections Summary

- Authoritative stack: Next.js `16.5.3`, React `19`, SQLite (`better-sqlite3`) + PostgreSQL compatibility layer (`db/postgres/schema.sql`), preserving `PR #399` (dependency/security patches), `PR #400` (`src/app/layout.tsx` font preload fix), `BibaStoreLink`, `src/lib/__tests__/admin-navigation-simplification.guard.test.ts`, empty-collection filtering (`ALY-014`), homepage rail deduplication (`ALY-016`), and closed Supabase hardening (`ALY-011`, `ALY-012`).
- [docs/PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md](file:///C:/Users/rocki/.gemini/antigravity/scratch/Alaya-Insider-from-scratch/docs/PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md) exists on `origin/main` (`9fe029be`) and is preserved intact as the authoritative external preservation baseline.

---

## Quality Gate Status Table

| Area | Status | Evidence (Repo Files & Executed Verification) |
|---|---|---|
| Repository baseline & R2 branch | **COMPLETED AND VERIFIED** | Branched cleanly from `origin/main` (`9fe029be`) on `repair/autonomous-platform-r2-2026-12-18`; Next `16.5.3` + `AGENTS.md` + `docs/SOURCE_INVENTORY.md` committed |
| Pre-deploy CI LFS checkout & owner gate CLI tooling (`R4`) | **COMPLETED AND VERIFIED** | Added `lfs: true` to `ci.yml` & `deploy-archive.yml` + LFS pointer error detection in `scripts/lib/source-identity.mjs`; added & verified read-only `scripts/verify-production-snapshot.mjs`, dry-run-default `scripts/cleanup-mojibake-titles.mjs`, and read-only `scripts/verify-live-deploy.mjs`. Execution against live Hostinger DB/URL stays **BLOCKED BY EXTERNAL RESOURCE** |
| Codebase inventory & architecture | **COMPLETED AND VERIFIED** | `docs/SOURCE_INVENTORY.md` (`868` `src/` files, `80` `scripts/`, `130` API routes); centralized admin nav (`AdminShell.tsx`), import (`import-apply.ts`), outbound (`outbound-url.ts`), SEO (`structured-data.ts`) |
| TypeScript & ESLint | **COMPLETED AND VERIFIED** | Verified on PR head commit (`npx tsc --noEmit`, `npm run lint` -> `0` errors, `0` warnings without disabling rules; outputs pasted in PR & `docs/TEST_RESULTS.md`) |
| Production build & Clean identity | **COMPLETED AND VERIFIED** | Verified on PR head commit (`npm run build` -> Next `16.5.3`, `93` routes compiled; `.build-identity.json` line-ending-normalized across CRLF/LF in `scripts/lib/source-identity.mjs` & `scripts/bake-committed-identity.mjs`; verified without prior bake in clean LF clone) |
| Full automated test suite | **COMPLETED AND VERIFIED** | `npm test -- --maxWorkers=4` on clean PR head commit + focused regression suites (`product-mojibake-guard.test.ts`, `committed-identity.guard.test.ts`, `e2e-synthetic-catalogue.test.ts`, `automation-and-assistant.test.ts`, `biba-store-link.test.ts`, `admin-navigation-simplification.guard.test.ts`, `unit-lookbook.guard.test.ts`) |
| `ALY-015` Mojibake (`U+FFFD`) write guard | **COMPLETED AND VERIFIED** (live cleanup **BLOCKED**) | `findReplacementCharFieldErrors` in `src/lib/product-write-validation.ts` blocks `U+FFFD` on create (`POST`), update/publish (`PUT`), `parseImportCsv` & `insertProduct` (`src/lib/__tests__/product-mojibake-guard.test.ts`); live DB cleanup waits for verified backup (`ALY-001`) |
| CSV `200,000`-row scalability & export | **COMPLETED AND VERIFIED** | `src/lib/import-apply.ts`, `src/lib/schema.ts`, `src/lib/csv-escape.ts`, `src/app/api/admin/products/export/route.ts`; uninterrupted `scripts/bench-200k-csv.ts` (`200,000` inserts in `104,530 ms`, `5,000` retry `0` duplicates, `200,000` export in `797 ms`) |
| Affiliate commerce & multi-market routing | **COMPLETED AND VERIFIED** | `src/lib/outbound-url.ts`, `src/lib/affiliate-health.ts`, `src/components/public/DestinationSelector.tsx`, `src/app/go/[slug]/route.ts`; verified Worldwide/India selection, `302`/`307` redirects, `+1` click telemetry (`scripts/cdp-full-qa.mjs`) |
| Public storefront & responsive QA | **COMPLETED AND VERIFIED** | `23` routes verified in `scripts/cdp-full-qa.mjs` (`0` broken images, `0` console/net errors, `0` overflow across `375`–`1440` px, `ALY-014` empty collection hidden on `/` & `/collections`, `ALY-016` rail dedup) |
| Admin rebuild, CLS & a11y | **COMPLETED AND VERIFIED** | `AdminShell.tsx` (`Overview` + `8` groups), `products/page.tsx`, `affiliate-links/page.tsx`, `settings/page.tsx`, `media/page.tsx`; `scripts/cdp-full-qa.mjs` (`CLS <= 0.0583`, `/admin/products CLS 0`, `0` unlabelled inputs, publish SEO block + publish success verified) |
| Automations (8 DB-tracked jobs) | **COMPLETED AND VERIFIED (LOCAL) / BLOCKED ON LIVE HOST** | Code: `src/lib/automation-engine.ts`, `src/app/api/admin/automations/route.ts`, `src/app/api/cron/automations/route.ts`, `src/app/admin/automations/page.tsx`, `.github/workflows/automations-cron.yml`; verified locally in `src/lib/__tests__/automation-and-assistant.test.ts` + `cdp-full-qa.mjs` (`/admin/automations`). Live host cron execution awaits deployment/secret config |
| Grounded AI Business Assistant | **COMPLETED AND VERIFIED (LOCAL)** | Code: `src/lib/admin-assistant.ts`, `src/app/api/admin/assistant/route.ts`, `src/app/admin/automations/page.tsx`; verified SQLite-grounded answers + preview/apply/rollback audit log in `src/lib/__tests__/automation-and-assistant.test.ts` + `src/lib/__tests__/e2e-synthetic-catalogue.test.ts` |
| SEO & Structured Data | **COMPLETED AND VERIFIED** | `src/lib/seo.ts`, `src/lib/structured-data.ts`, `src/lib/sitemap-entries.ts`, `src/app/robots.txt/route.ts`; verified canonicals, `noindex` search/discover/saved, valid JSON-LD `@graph`, draft/empty collection exclusion (`scripts/cdp-full-qa.mjs`) |
| Security & Access Controls | **COMPLETED AND VERIFIED** | `src/proxy.ts` (`is_active = 1`), `src/lib/remote-fetch-guard.ts`, `src/lib/media-usage.ts` (`409` delete lock), `src/app/api/uploads/[filename]/route.ts`, RBAC checks (`401` unauth verified in `scripts/cdp-full-qa.mjs`) |
| Local lab Web Vitals vs. Field CWV | **COMPLETED (LAB) / IMPLEMENTATION PENDING VERIFICATION (FIELD)** | Local CDP lab: `CLS <= 0.0583`, `LCP 60–1,488 ms`, `TTFB 13–409 ms` (`scripts/cdp-full-qa.mjs`); real-user field CrUX / INP requires live production traffic |
| Live Hostinger DB, `/uploads`, secrets, restore (`ALY-001/002/003/013`) | **BLOCKED BY EXTERNAL RESOURCE** | Backup seed-parts fix (`src/lib/offsite-backup.ts`) merged on `e0e2a77b` & verified (`70/70` backup guard tests) + `scripts/restore-offsite-backup.mjs` built; Hostinger still serves `561bced0` (`backup.verification.verified=false`, `413` on `19:05:18Z`), and `SUPABASE_SERVICE_KEY` is absent locally to download private `db/2026-12-11T160509-be1924e9/` parts |
| Live website deploy verification (`e0e2a77b`) & mojibake data cleanup (`ALY-015`) | **BLOCKED BY EXTERNAL RESOURCE** (deploy pending — owner hPanel action) | `verify-live-deploy.mjs --url https://alayainsider.com --sha e0e2a77b...` observed `561bced03ba342660de8ef2c821d2ea9f38622fb` (`LIVE_EXIT=1`, expected pre-deploy); server-side runbook documented in `docs/DEPLOYMENT_READINESS.md` |
| Affiliate provider API credentials & live PG runtime | **BLOCKED BY EXTERNAL RESOURCE** | No live provider keys or production PostgreSQL server in workspace (`db/postgres/schema.sql` & shim compiled cleanly) |
| GitHub Actions CI billing (`ALY-017`) | **BLOCKED BY EXTERNAL RESOURCE** | Post-merge runs on `e0e2a77b` (`50359560286`, `50359560363`, `50359560513`) failed in ~7–8s with `0` steps due to GitHub billing annotation |
