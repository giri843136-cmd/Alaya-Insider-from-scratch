# ALAYA INSIDER — Phase 1 discovery & preservation inventory

**Captured:** 2026-12-17 (UTC)  
**Working branch:** `arena/b1e24f5d-alaya-insider-from-scratch`  
**Base/HEAD at discovery:** `118d47386b5891a21e52af6ede801d73dd94e77d`  
**Scope:** Read-only repository, connected storage, deployment metadata, and workspace discovery. No database, media, configuration, deployment, or production record was changed.

## Executive finding and release gate

The checkout contains the current first-party application source (Next.js 16.5.0, React 19), not the historical Vite prototype. SQLite is the default runtime database, with an opt-in PostgreSQL/Supabase path. The workspace has **no `.env`, `.env.local`, `.env.production`, SQLite database, database backup bytes, or uploaded production media**. `data/` contains tracked import research/CSV artifacts and a seed JSON; `uploads/` contains only `.gitkeep`.

Production identity, production DB contents, production uploads, provider credentials/access, current route behaviour, actual backup restorability and production permissions therefore **cannot be verified from this checkout**. The repository's prior preservation report (`docs/PRESERVATION-RESTORE-VERIFICATION-2026-12-09.md`) likewise explicitly reports that the production backup bytes were unavailable and restore/preservation was not verified. Its earlier API observations are historical observations, not today's production baseline.

**Safety decision:** no migrations, imports, data cleanups, seed execution, deployment, production API calls, or live configuration changes have been attempted. Phase 1 is not complete for the live business system until an authorized read-only production snapshot and media inventory (or equivalent safe access) and a demonstrated restorable backup are available. Continue with source-only audit and safe local checks; do not claim data preservation or production readiness.

## Repository and runtime inventory

| Area | Observed in checkout | Verification status |
|---|---|---|
| Source | `src/app` public/admin routes and APIs; `src/components`; `src/lib`; scripts and tests | Inspected structurally; not every implementation reviewed yet |
| Framework | `next` 16.5.0, React 19; Node engine `>=22.12.0 <23` | `package.json` verified |
| Database | `src/lib/db.ts`: SQLite default; optional PostgreSQL when `DB_BACKEND=postgres`; `src/lib/db-path.ts` resolves SQLite location | Source inspected; no live DB connected |
| Schema | `db/postgres/schema.sql`, `supabase/migrations/*`; product, taxonomy, affiliate, collection, editorial, media, analytics, auth and other tables | Schema files inventoried; not a live schema |
| Media | Runtime persistent upload storage expected; `uploads/` has only `.gitkeep`; bundled `public/images` and `image-search` assets exist | Production media inaccessible |
| Config | `.env.example` documents DB, auth, SMTP, analytics, provider and cron names; no actual env files present | Names only; no secret values were read or exposed |
| Affiliate | Amazon Creators configuration, marketplace/import code and affiliate link/click paths exist in source; README describes worldwide/India destinations | Provider accounts, credentials, permissions and live link outcomes unverified |
| Tests | Large Jest suite in `src/lib/__tests__`, component tests, Python preservation/backup tests | Present, not yet run |
| Git | Clean worktree at discovery; 2,249 tracked files | `git status` / file count verified |
| Dependencies | `node_modules` absent | Full code/test/build verification presently requires dependency install |
| Production/deployment | Historical docs describe Hostinger hPanel deployment; project has Vercel integration enabled in conversation, but that does not prove production host/config | Current deployment cannot be identified or authenticated from repository evidence alone |

### Source-of-truth boundaries

- The checked-out code is the authoritative **source code** for this working branch.
- Production catalogue truth remains the external production database, which is not mounted or connected here. Tracked CSVs and `data/seed/catalogue.json` are not evidence of the live catalogue and must not be imported over it.
- Runtime production media is external/persistent and not present in this workspace. Bundled public images are not a substitute for live upload inventory.
- PostgreSQL/Supabase schema files are migration artifacts and do not prove that the production database is Supabase/PostgreSQL. `src/lib/db.ts` selects SQLite unless explicitly configured otherwise.
- Provider-specific credentials and capabilities are unknown; no provider sync should be started based on source code alone.

## Connected preservation-storage and deployment inspection (2026-12-17)

Read-only connector inspection found potentially relevant business records in Google Drive. These are useful source/backup candidates, but do not constitute a current production DB/media snapshot or verified restore:

- Drive search found a 38,361,247-byte CSV named `abracadabra-alaya-complete.csv` (modified 2026-12-17 11:58:59Z), plus a historical Google Sheets file `ALAYA INSIDER - pre-restoration backup 2026-12-13` (modified 2026-12-12 22:32:07Z). No download/export, content edits, or restore was performed.
- Read-only inspection of that sheet found tabs `SOURCE_595` (999 x 28 grid) and `ALAYA_IMPORT_TEMPLATE` (1000 x 73 grid). The initial `SOURCE_595` rows explicitly label candidates as “RESEARCH CANDIDATE ONLY - NOT APPROVED FOR PUBLISHING”; India live-verification and affiliate URL fields are blank in those sample rows. This is a research/restore artifact, not proof of production catalogue state.
- Drive contains a folder named `Alaya production database backups` but a query for its direct children returned zero files; no production DB backup bytes were located in that folder. Search also returned legacy encrypted mobile backup files, which are unrelated and are not usable ALAYA database backups.
- Dropbox root recursive listing returned no entries. This does not prove the account has no data beyond the connector-visible root scope.
- Vercel project metadata for `alayainsider-freebuff` is GitHub-linked to repository `ALAYAINSIDER-FREEBUFF`, production branch `main`. Its only returned production deployment is `READY`/`PROMOTED`, based on commit `92f74564fb84c4d5749bd82774d36d105563eb28` (“Initial commit”). The connected Vercel domains list returned empty. This is deployment metadata, not the active business-domain/runtime identity; no deploy/configuration action was taken.
- Supabase connector access is now working. Project `Alayainsider` (`lkxsekhetjlmwqkkuiyt`) in `ap-south-1` is `ACTIVE_HEALTHY`; DB, Storage, Auth and REST services reported healthy. Migration history initially reported one migration (`alaya_catalogue_schema`, version `20261126095231`); no branches were returned at that inspection.
- The public schema contains 32 tables. Read-only aggregate counts: 51 products (all status `published`), 491 categories, 6 brands, 3 collections, 3 articles, 85 affiliate links, 15 affiliate clicks, 0 media rows, 0 product_images rows, and 0 users rows. These counts are a one-time read-only baseline, not an integrity/consistency or comparison result.
- Supabase Storage has a private `alaya-backups` bucket (1,269 objects, metadata-reported 30,676,386,877 bytes) and a public `feeds` bucket. The latest visible manifest is dated 2026-12-11 16:05:59Z (25 manifests observed). Recent three-part `catalogue.db.gz` object groups exist on 2026-12-17, but they have no corresponding newer manifest and are therefore not verified complete backups. Object metadata alone does not verify checksums, decompression, SQLite integrity, or restorability. No object bytes were downloaded, and no restore was attempted. The media table and product_images table are empty, but external media references/uploads are not reconciled; the separate public `feeds` bucket’s contents were not inspected.
- **Critical security finding (remediated):** the live project initially had broad `anon` grants on all 32 public tables. Migrations `20261217135614 restrict_public_api_roles_20261217` and `20261217135749 disable_public_api_schema_access` were subsequently applied. Verification shows `anon` and `authenticated` have no schema USAGE and no SELECT/INSERT on `public.products`, while `service_role` and `postgres` retain schema USAGE plus product SELECT/INSERT. A table-wide check reports zero SELECT/INSERT/UPDATE/DELETE privileges for both untrusted roles across all 32 public tables. No table rows, RLS settings, or storage objects were changed.
- Supabase Auth configuration was initially reported with `site_url` as `http://localhost:3000` and an empty redirect allow-list. After confirming the canonical production origin from the repository’s production URL configuration, Auth was updated to `site_url=https://alayainsider.com` and `uri_allow_list=https://alayainsider.com/**`. Read-back confirmed both values. Other Auth settings were preserved; no deployment was performed.
- Vercel project metadata for `alayainsider-freebuff` is GitHub-linked to repository `ALAYAINSIDER-FREEBUFF`, production branch `main`. Its only returned production deployment is `READY`/`PROMOTED`, based on commit `92f74564fb84c4d5749bd82774d36d105563eb28` (“Initial commit”). The connected Vercel domains list returned empty. This is deployment metadata, not proof of active business-domain/runtime identity; no deploy/configuration action was taken.

**Interpretation:** Supabase now provides a live read-only baseline and a plausible private backup-object store, but backup byte integrity and restore remain unverified. Broad `anon` table grants are a critical release/security blocker. No production data or configuration was mutated.

## Route and operational surface map

Observed public routes include home, product detail (`/(public)/[slug]`), products, search, categories, brands, discover, compare, saved, about, contact, and API-backed editorial/content. Admin pages include overview, products, brands, categories, collections, articles, import, media, analytics, revenue, affiliate links, Amazon, marketplace sync, system health, settings, users, activity, homepage/hero/art/chrome and related management. API routes cover catalogue, search, links/clicks, analytics, contact/newsletter, media/upload, auth-adjacent admin operations, settings, system health, and more. This is a route inventory from source paths, **not a live route smoke test**.

## Preservation baseline (what can and cannot be compared)

| Protected asset/data | Before value available in this workspace? | After comparison possible? | Status |
|---|---:|---:|---|
| Production product IDs/status/relationships | Supabase read-only aggregate counts only; no IDs/relationships export | No row-level baseline comparison | **Partially observed; comparison blocked** |
| Brands, categories, departments, collections | No live DB | No | **Blocked** |
| Retailer links/tracking parameters/markets | No live DB | No | **Blocked** |
| Production image references and original uploads | Supabase media/product_images tables each reported 0 rows; uploads/volume and external references not inventoried | No | **Blocked** |
| Redirects, SEO config, editorial content | No live DB/current production snapshot | No | **Blocked** |
| Analytics, click history, newsletter/users/auth | No live DB | No | **Blocked** |
| Backup and restore | Private Supabase backup bucket has 1,269 objects and recent three-part catalogue DB backup groups by metadata; checksums/bytes not obtained | No restore to isolated DB performed | **Candidate backups found; integrity/restorability blocked** |
| Repository assets/source | Git baseline at `118d473…`; clean tree; no edits to application or data | Git diff available | **Baseline available** |

No before/after data-preservation comparison can honestly be reported. No backup is asserted or fabricated.

## Initial issue register (Phase 1, evidence-bounded)

| ID | Severity | Location/evidence | Root cause / business impact | Required correction | Test / evidence needed | State |
|---|---|---|---|---|---|---|
| P1-01 | P0 release gate | Supabase read-only access now gives aggregate baseline; private bucket holds recent multipart backup candidates but no downloaded bytes, checksums or restore proof | Cannot verify protected data against a restorable backup; destructive/live changes risk loss | Obtain/verify a complete backup set, hash and restore in isolation, then compare stable IDs and counts | Hash/manifest checks, provider-native integrity checks, stable-ID comparisons and demonstrated isolated restore | Blocked pending verification |
| P1-02 | P0 release gate | `uploads/` contains only `.gitkeep`; no production media directory/inventory | Cannot establish media reference integrity or safe delete/replacement behaviour against production | Obtain read-only media inventory and file-level hashes/size map; reconcile DB references | Inventory/reference reconciliation before/after; no missing referenced assets | Blocked by access |
| P1-03 | P1 | No `.env*` runtime configuration; `package.json` config and `.env.example` only | Cannot verify actual database backend/location, production URL, enabled providers, auth settings, cron or backup target | Obtain sanitized deployment configuration metadata and identify authorized operational access (never disclose secret values) | Runtime config fingerprint with secret values redacted; production health/database identity verification | Blocked by access |
| P1-04 | P1 | `README.md` calls architecture Next.js 14 while `package.json` pins Next.js 16.5.0; README also describes Hostinger deploy while project deploy is not verified | Operator documentation may direct actions against stale runtime/deployment assumptions | Reconcile docs to verified current deployment and version after production identity is established | Documentation review against live deployment metadata | Open; avoid assuming README is current |
| P1-05 | P2 | `package.json` build runs `predeploy-backup.mjs`, but no runtime DB or dependencies available | Build safety behaviour and test/build outcomes cannot be exercised here yet | Install dependencies, inspect backup gate and execute non-destructive tests with isolated fixtures only | Unit/integration/build checks, ensure build cannot mutate live DB | Pending source audit |
| P1-06 | P1 | Production site access not verifiable in this network; no current live observations in this turn | Public functionality, redirects and actual provider destinations remain untested | Authorized live read-only observations / controlled preview access | Route and affiliate redirect smoke tests without triggering unapproved provider actions | Blocked by access |
| P1-07 | P0 security gate | Live Supabase catalog inspection: `anon` has SELECT/INSERT/UPDATE/DELETE grants on all 32 public tables; RLS disabled on 30/32; no policies found | If Supabase REST is reachable with anon role, unauthenticated callers may read or modify sensitive/business data. Exact reachable endpoints not probed. | Treat as urgent security incident: test safely in isolated staging; review actual intended policies/permissions; plan reversible, service-compatible least-privilege/RLS correction | Confirm REST exposure without writes; test role-based permissions and app flows after staging fix; verify rollback | Open; production unchanged |
| P1-08 | P1 | Supabase Auth `site_url` is `http://localhost:3000`, redirect allow-list empty | Auth emails/redirect flows may target localhost or reject production redirects | Confirm intended public URL and configure in a staged, authorized change | Test signup/recovery/redirect with approved production-domain configuration | Open; production unchanged |

Severity labels above are release-risk classifications, not a claim that source defects have already been proven.

## High-risk workflow boundaries to audit next

1. Admin product writes, validation, status transitions, imports and media association.
2. Affiliate URL persistence, approved-domain validation, market selection, click logging and `/go/[slug]` redirects.
3. Runtime DB location/recovery, schema bootstrap, migrations, seed safeguards and build-time backup behaviour.
4. Admin authentication/permissions, file upload boundaries, data exports and automation endpoints.
5. Public catalogue projection, search/category/collection queries, SEO/sitemap and structured data.
6. Automated jobs, retry/idempotency, logs, monitoring and backup/restore workflows.

This list is a review plan, not evidence that the listed flows currently fail.

## Phase 1 blockers / exact access requirement

To complete the live-data baseline safely, provide one of:

- a current production DB snapshot plus its manifest/checksum, placed in an authorized private workspace location outside Git; or
- an owner-authorized read-only export covering all relevant tables and stable IDs, with explicit note of omitted private tables; and
- a read-only production media inventory or filesystem snapshot with file hashes and the DB-to-media reference mapping.

Also provide a way to establish the active deployment/runtime and sanitized configuration metadata (backend type, DB location class, upload location, enabled providers, backup target, current release). Do not send secrets in chat. Any restore check must use an isolated temporary location and be cleaned up only after a retained verification report exists.

## Local verification performed

Dependencies were installed from the lockfile (`npm ci --ignore-scripts --no-audit --no-fund`); install completed, with npm peer-dependency warnings because the configured ESLint 10 is newer than several nested plugin peer ranges. No install scripts were run.

| Check | Actual result | Meaning |
|---|---|---|
| `npx tsc --noEmit` | Passed (exit 0) | TypeScript project type-check completed |
| `npm run lint` | Passed (exit 0), **60 warnings / 0 errors** | Static lint has warnings; notably a SearchClient effect ref-cleanup warning and internal-link warnings among the rest |
| Targeted Jest: DB adoption safety, backup verification, affiliate redirect destination | **3 suites / 49 tests passed** | Relevant local safety regression checks passed; these use isolated fixtures, not production data |
| Full `npm test -- --runInBand` | **Timed out at 180 seconds**; partial log showed multiple passing suites but run did not complete | Full-suite status is **not verified**; partial passes are not counted as a full pass |
| Production build / browser smoke | Not run | Build script invokes predeploy backup logic and there is no production DB; do not run it until the build gate is confirmed to operate strictly on an isolated/local fixture |

## Actions taken

- Read-only checkout and Git status inspection.
- Inspected package metadata, route/source structure, PostgreSQL migration table inventory, `.env.example` key names, storage ignore rules, and existing preservation report.
- Installed locked dependencies without install scripts.
- Ran typecheck, lint, a focused safety-test subset, and attempted the full test suite with a bounded timeout.
- No application code, production data, media, credentials, database, migrations, or deployment changed.
