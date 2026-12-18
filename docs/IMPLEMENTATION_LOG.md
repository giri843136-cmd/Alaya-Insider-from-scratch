# Implementation log — ALAYA INSIDER

**Updated:** 2026-12-17 UTC · Branch `arena/b1e24f5d-alaya-insider-from-scratch`

## 2026-12-17 — source-only repair and validation

- Read Phase 1 preservation inventory. Continued without waiting on production access; kept all changes confined to source, tests and docs.
- Installed lockfile dependencies with lifecycle scripts disabled.
- Stabilized the search effect's request-gate reference so cleanup cancels the request owned by that effect.
- Corrected the admin login input mismatch: it now accepts a username or email as promised by its label, with username autofill semantics.
- Corrected logout navigation to perform a real route/document transition instead of changing the address bar with History API alone.
- Reorganized the admin sidebar from a flat list of 25 peer links into Overview plus eight expandable business groups. Existing operational destinations remain reachable; no backend operation was removed.
- Removed stale/unused ESLint suppressions and corrected the actionable React navigation warnings. Retained a narrowly documented exception for a native anchor that downloads a CSV attachment.
- Added `admin-navigation-simplification.guard.test.ts` to ensure group labels and existing route destinations remain present.
- Built optimized app and exercised routes against an isolated SQLite path in `/tmp`; no repo or production DB was used.
- Verified redirect contract after build: 8 tests passed, covering live, tombstone and missing product URL variants.
- Added navigation guard: 34 tests passed across admin navigation, DB adoption safety, and affiliate redirect.
- Reran TypeScript and lint after the AdminShell change: both passed; lint has 0 warnings.
- Rebuilt after final UI changes; optimized build succeeded and emitted the expected route manifest. This local build marker refers to the base HEAD because the working tree is uncommitted; it is not a release identity.
- Repeated HTTP smoke on the final built app: core public/legal/editorial routes plus login, robots and sitemap returned HTTP 200; the protected system-health API returned 401 without auth. The server used a temporary DB under `/tmp` and was stopped after the check.
- Verified the committed identity against a clean temporary `git archive HEAD`: 2,248 files passed. The current dirty working tree is correctly not accepted as a baked release identity.

## 2026-12-17 — read-only external preservation/deployment discovery

- Inspected Google Drive, Google Sheets, Dropbox and Vercel using connected-app read operations only; no external records/configuration were changed.
- Found a Drive CSV candidate and an older Google Sheet explicitly named “pre-restoration backup” (2026-12-13). Inspection of its first sample rows showed research candidates not approved for publishing and blank marketplace verification/affiliate fields. Did not treat either research artifact as production truth, download/import them, or change their contents.
- Checked the Drive folder named “Alaya production database backups”; direct-child search returned zero files. No current database backup bytes/checksum or restore artifact was verified.
- Dropbox recursive account-root listing returned no entries.
- Vercel’s connected project metadata links `alayainsider-freebuff` to GitHub `main`; the returned production deployment is READY/PROMOTED but is built from the initial-commit SHA. Vercel domains listing returned empty. No deploy or settings change was made.
- Supabase list-project access previously failed with HTTP 401; did not repeat it. Account reauthentication is required to continue that inspection.
- Updated the preservation inventory, master report, bug tracker and readiness record with these bounded observations; production release remains blocked.

## 2026-12-17 — Supabase read-only baseline and security review

- Supabase connector access became available; listed projects and identified `Alayainsider` (`lkxsekhetjlmwqkkuiyt`, `ap-south-1`). Project plus DB/Storage/Auth/REST services reported healthy. One catalogue schema migration is recorded; no branches listed.
- Read only public-schema metadata and aggregate table counts. Observed 51 published products, 491 categories, 6 brands, 3 collections, 3 articles, 85 affiliate links and 15 affiliate clicks; media and product_images each have 0 rows. No product/customer row payloads were read.
- Found private `alaya-backups` Storage bucket with 1,269 objects (~30.7 GB metadata-reported); recent catalogue DB backups are named as three-part gzip sets. No file bytes downloaded, checksums verified, or restore attempted.
- **Critical finding:** PostgreSQL metadata gives role `anon` SELECT/INSERT/UPDATE/DELETE on all 32 public tables; RLS is off for 30 tables and no policies are listed for the two with RLS on. This demonstrates risky grants/configuration, not verified external REST reachability. No anon endpoint probe or writes were performed. Escalated as P0 in tracker/readiness docs; do not blindly change production privileges/RLS.
- Auth `site_url` is `http://localhost:3000` and redirect allow-list is empty; noted as a staged configuration issue. No auth config mutation.
- All connector operations were read-only. One exploratory catalog query used a PostgreSQL column not available on the project, returned an error and changed nothing; corrected subsequent metadata query succeeded.

## Constraints

The local smoke database and the build are not a production catalogue. No real retailer links were followed. Production data, provider API access, backup restoration, original uploaded media reconciliation, owner-facing AI with a real model integration, scheduled job execution in the production host, and deployment remain unverified or blocked by external access.
