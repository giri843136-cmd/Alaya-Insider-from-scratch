# ALAYA INSIDER — Master Engineering Audit Report

**Date:** 2026-12-18
**Branch:** `repair/autonomous-platform-r2-2026-12-18` (based cleanly on `origin/main` `9fe029be`)
**Runtime Verified:** Next.js `16.5.3`, React `19`, SQLite (`better-sqlite3`) + PostgreSQL compatibility layer (`db/postgres/schema.sql`)

---

## 1. Architecture Summary

ALAYA INSIDER runs as a single Next.js `16.5.3` App Router application (complete first-party file inventory in [docs/SOURCE_INVENTORY.md](file:///C:/Users/rocki/.gemini/antigravity/scratch/Alaya-Insider-from-scratch/docs/SOURCE_INVENTORY.md)):

1. **Public Storefront (`src/app/(public)/`)**: Dynamic (`force-dynamic`) catalog routes (`/` homepage preserving `BibaStoreLink`, empty-collection suppression `ALY-014`, and rail deduplication `ALY-016`, plus `/products`, `/categories`, `/category/[...slug]`, `/collections/[slug]`, `/brands`, `/brand/[slug]`, `/product/[slug]`, `/compare/[slug]`, `/journal/[slug]`, `/search`, `/discover`, `/saved`, `/about`, `/contact`, and legal pages `/privacy-policy`, `/terms`, `/affiliate-disclosure`, `/cookie-policy`).
2. **Admin Business Command Centre (`src/app/admin/`, `src/components/admin/AdminShell.tsx`)**: Preserves `origin/main`'s `Overview` + 8 collapsible `navGroups` sidebar (`admin-navigation-simplification.guard.test.ts`), adds `/admin/automations` inside `Automations`, eliminates checking-state layout shifts (`CLS 0` on `/admin/products`), and surfaces real auth errors.
3. **API, Security & Redirect Boundary (`src/proxy.ts`, `src/app/api/`, `src/app/go/[slug]/`)**: JWT authentication verifies active accounts (`WHERE id = ? AND is_active = 1`), `/api/admin/*` routes enforce RBAC (`401` unauth), `safeOutboundUrl` blocks loopback/private/local hosts, `DELETE /api/media` protects referenced assets (`409 Conflict`), and `/api/uploads/[filename]` enforces path containment.
4. **Product Scalability & Search (`src/lib/import-apply.ts`, `src/lib/schema.ts`, `src/app/api/admin/products/export/route.ts`)**: `applyRowLoop` and `buildIdentityMaps` use `prepareCached`, `stmt.iterate()`, and `O(1)` in-memory identity/bin maps; SQLite FTS5 `product_search` triggers key on `rowid = old.rowid`; CSV export streams in 500-row batches with RFC-4180 + formula neutralization (`src/lib/csv-escape.ts`).
5. **Automations & Grounded Business Assistant**:
   - **Automations (`src/lib/automation-engine.ts`, `src/app/api/admin/automations/route.ts`, `src/app/api/cron/automations/route.ts`, `src/app/admin/automations/page.tsx`, `.github/workflows/automations-cron.yml`)**: 8 DB-tracked jobs with `running_since` overlap lock, global pause, retries, and `automation_runs` history (verified locally via `src/lib/__tests__/automation-and-assistant.test.ts` & `src/lib/__tests__/e2e-synthetic-catalogue.test.ts`; live host execution remains external).
   - **Grounded Business Assistant (`src/lib/admin-assistant.ts`, `src/app/api/admin/assistant/route.ts`, `src/app/admin/automations/page.tsx`)**: Answers inventory/link/collection diagnostics from SQLite and executes audited preview/apply/rollback actions (`assistant_audit_logs`, verified locally via `automation-and-assistant.test.ts` & `e2e-synthetic-catalogue.test.ts`).
6. **SEO & AI Discoverability (`src/lib/seo.ts`, `src/lib/structured-data.ts`, `src/lib/sitemap-entries.ts`, `src/app/robots.txt/route.ts`)**: Self-canonicals, `noindex, follow` on `/search`, `/discover`, `/saved`, and empty brand pages, segmented `<= 50,000`-URL XML sitemaps excluding drafts/empty collections, and `safeJsonLd` `@graph` markup emitting only verified settings/product fields (no fabricated prices or ratings).

---

## 2. Preserved Dec 17–18 `origin/main` Baseline & External Blockers

- **Preserved from `origin/main` (`9fe029be`):** Security/dependency updates (`PR #399`: Next `16.5.3`, ESLint `10.17.0`, patched transitive deps), font preload removal (`PR #400`: `src/app/layout.tsx`), `BibaStoreLink`, `admin-navigation-simplification.guard.test.ts`, Supabase RLS migrations (`ALY-011` / `ALY-012` closed in [docs/PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md](file:///C:/Users/rocki/.gemini/antigravity/scratch/Alaya-Insider-from-scratch/docs/PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md) and `supabase-public-role-hardening.test.ts`).
- **Lab vs. Field Performance:** Headless Chromium measured local lab `TTFB` (`13–409 ms`), `LCP` (`60–1,488 ms`), and `CLS <= 0.0583`. Real-user field CrUX / INP percentiles remain pending live traffic.
- **Blocked External Items:** Hostinger production DB/uploads/secrets (`ALY-001/002/003`), live mojibake title cleanup (`ALY-015` waits for backup), remote Supabase backup download/restore verification (`ALY-013`), affiliate provider credentials, GitHub Actions CI billing (`ALY-017`), and production deployment.
