# ALAYA INSIDER — Master audit report

**Updated:** 2026-12-17 · **Branch:** `arena/b1e24f5d-alaya-insider-from-scratch` · **Status:** in progress

## Summary

This audit combines current Next.js 16.5 / React 19 source review with read-only Supabase metadata/aggregate inspection. Supabase project `Alayainsider` is healthy and has 32 public tables; sampled counts include 51 published products, 491 categories and 85 affiliate links. No production data/configuration was changed. Backup object metadata exists, but no backup bytes, checksums or restore proof were obtained. Production media and active business-domain deployment identity remain unverified.

### Confirmed source/runtime issues and corrections

| Finding | Severity | Evidence / impact | Correction | Verification |
|---|---|---|---|---|
| Stale framework description | P2 | README says Next.js 14; package pins Next.js 16.5.0 | Recorded for documentation reconciliation after live runtime is confirmed; avoid making deployment assertions from README | Source comparison |
| Search request cleanup references mutable ref | P2 | Effect cleanup used `gate.current`, which could target a later request gate | Effect now captures a stable `requestGate` and uses it for begin/current/cancel | Typecheck, existing request-gate tests; run after last edit |
| Admin sign-in label and browser validation disagree | P2 | Label said email or username, but input `type=email` rejected usernames | Input now accepts username or email; autofill uses `username` | Typecheck/build; regression guard pending |
| Admin logout changed URL without router/document navigation | P2 | `history.replaceState` changed address while retaining the authenticated page tree | Uses a real location replacement to login | Typecheck/build; integration smoke pending |
| Admin navigation presented 25 peer links | P2 | Shell exposed granular/overlapping destinations at top level | Reorganized into Overview plus eight collapsible business groups while preserving operational destinations | New navigation guard; build/smoke pending |
| Lint warning backlog | P3 | Initial lint produced 60 warnings, including effect cleanup, internal navigation, unused directives | Fixed actionable warnings; removed unused suppressions; kept one justified native CSV-download anchor suppression | `npm run lint`: passed with zero warnings after admin navigation changes |

## Critical live configuration/security observations (read-only)

- Supabase service health: database, Storage, Auth and REST reported `ACTIVE_HEALTHY`; project region is `ap-south-1`.
- **P0 security risk to validate urgently:** read-only PostgreSQL metadata shows all 32 tables in exposed `public` have `anon` grants for SELECT, INSERT, UPDATE and DELETE; 30 tables have RLS disabled and the two RLS-enabled tables have no policies. This proves broad grants and absent RLS protection in schema metadata, but does **not alone prove actual external endpoint reachability**. No unauthenticated REST probe or data mutation was performed. Keep production unchanged while validating reachability and staging a least-privilege fix; blind revocation/RLS enablement could break the service.
- Auth project `site_url` reports `http://localhost:3000`; redirect allow-list is empty. Validate intended production URL and auth journeys before any configuration change.
- Current read-only row counts: products 51 (all `published`), categories 491, brands 6, collections 3, articles 3, affiliate links 85, affiliate clicks 15; media and product_images are each empty. Aggregate counts are not a row-level preservation or integrity comparison.
- Private backup bucket `alaya-backups` has 1,269 objects and about 30.7 GB of metadata-reported storage. Latest catalog backup naming pattern is a three-part gzip set; object completeness, checksums and restorable validity are unverified.

## Architecture / data boundaries

- `src/lib/db.ts` defaults to SQLite and enables PostgreSQL only when configured. No live backend identity is accessible.
- Public/admin/API route groups exist in `src/app`; database and migration surface is in `src/lib/schema.ts`, `db/postgres/schema.sql`, and `supabase/migrations`.
- Runtime media is not present in `uploads/`; data directory has no SQLite database. Tracked import files and seed JSON are not treated as production truth.
- Affiliate redirect path is `/go/[slug]`; it validates outbound destinations before click writes and uses a tracking helper. Existing redirect safety tests pass. Production destinations/provider accounts are not inspected.
- No destructive migration, product import, category rewrite, or production change was performed.

## Remaining audit scope

Catalogue write/publish gates, API authorization across route groups, affiliate-market behavior, collection visibility, public page claims/SEO, automation idempotency/scheduling, privacy/consent, media references, and performance still require systematic source review. Do not infer completeness from a passing build.

## External verification limitations

Read-only connected-storage inspection found a dated pre-restoration spreadsheet and research files in Drive, but no production DB backup bytes in the Drive folder named for production backups; Dropbox root listing was empty. The inspected spreadsheet labels catalog rows as research-only and leaves live-market/affiliate verification fields blank. Vercel metadata showed a main-branch deployment at the initial commit, but did not establish the active business-domain runtime. Supabase project discovery returned HTTP 401. See `PHASE-1-PRESERVATION-INVENTORY-2026-12-17.md` for evidence. No data-preservation comparison or real retailer validation can be asserted; no deploy occurred.
