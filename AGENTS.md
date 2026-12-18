<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# ALAYA INSIDER — Repository Engineering Instructions

## Stack & Authoritative Runtime
- **Framework:** Next.js `16.5.3` (App Router), React `19.x`, TypeScript `6.x` (see `package.json`; ignore legacy README text mentioning Next.js 14).
- **Database:** SQLite via `better-sqlite3` (`src/lib/db.ts`, `src/lib/schema.ts`, `src/lib/db-path.ts`) as primary runtime store, with PostgreSQL translation/compatibility layer (`db/postgres/schema.sql`, `src/lib/pg/`).
- **Prototype Exclusion:** Do NOT modify or treat any separate Vite prototype directory as the production application.

## Non-Negotiable Data & Security Rules
- **Production Safety:** Never reset, overwrite, or delete production databases or original uploaded/category media assets; use isolated disposable SQLite files (e.g. via `DATABASE_PATH` in `os.tmpdir()`) and synthetic fixtures (`testing/seed-synthetic-preview.mjs`) for all local tests.
- **No Fabricated Facts:** Never invent prices, ratings, review counts, availability, bestseller claims, affiliate earnings, or cross-country product matches. JSON-LD (`src/lib/structured-data.ts`) and product copy must reflect verified database values only.
- **Two Core Markets:** Preserve **Shop Worldwide** (`global_active` / US) and **Shop in India** (`india_active`) routing cleanly. Validate all outbound affiliate destinations via `safeOutboundUrl` (`src/lib/outbound-url.ts`), blocking localhost/private IPs and unsafe protocols.
- **No Public Internal Labels:** Never surface internal labels (`Edit 01`, `Collection 01`), unpublished/draft items, or zero-product empty collections on public storefront routes or sitemaps (`src/lib/category-promotion.ts`, `src/lib/sitemap-entries.ts`).
- **Admin Architecture:** Keep the consolidated 9-section business navigation in `src/components/admin/AdminShell.tsx` (`Overview`, `Products`, `Categories & Collections`, `Affiliate Links`, `Media Library`, `Content & SEO`, `Analytics`, `Automations`, `Settings`).

## Standard Commands & Verification Gate
- **Type check:** `npx next typegen && npm exec tsc -- --noEmit`
- **Lint:** `npm run lint` (`eslint .` — maintain 0 errors, 0 warnings without disabling rules)
- **Production build:** `npm run build` (`93` App Router routes compiled; bake `.build-identity.json` after commits with `node scripts/bake-committed-identity.mjs`)
- **Full test suite:** `npm test -- --maxWorkers=4` (Jest; Windows guard tests run cleanly without bash-only dependencies)
- **Documentation Continuity:** Keep `docs/MASTER_PROJECT_STATUS.md`, `docs/BUG_TRACKER.md`, `docs/TEST_RESULTS.md`, `docs/IMPLEMENTATION_LOG.md`, `docs/DATA_PRESERVATION_REPORT.md`, `docs/DEPLOYMENT_READINESS.md`, and `docs/SOURCE_INVENTORY.md` synchronized with verified command results and git commit hashes.
