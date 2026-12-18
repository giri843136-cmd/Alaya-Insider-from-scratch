# Deployment readiness — ALAYA INSIDER

**Updated:** 2026-12-17 UTC · Branch `arena/b1e24f5d-alaya-insider-from-scratch`

## Status: NOT READY FOR PRODUCTION RELEASE

### Completed and verified locally

- Dependency install from lockfile completed (scripts disabled).
- One optimized Next.js 16.5.0 build completed successfully (90 static pages generated).
- TypeScript passed after the latest admin navigation edit.
- Lint passed after the latest changes with zero warnings.
- Local production server started on `0.0.0.0:3000` using a disposable `/tmp` SQLite path and a development-only signing secret.
- Public route HTTP smoke returned expected status codes on that isolated server; admin login returned 200; unauthenticated system health returned 401.
- 8/8 real-server tombstone/redirect contract assertions passed after the build.

### Release blockers

- Supabase access is now available read-only; the live project reports healthy services, but no row-level before baseline was exported and no backup bytes/checksum or isolated restore was verified. Private bucket metadata shows multipart catalogue backup candidates only.
- **P0 security risk:** `anon` has SELECT/INSERT/UPDATE/DELETE grants on all 32 public tables; RLS is disabled on 30 and policies are absent on the two RLS-enabled tables. Actual public REST reachability has not been tested. Do not deploy until exposure is validated and remediation is staged/tested; do not apply blind production privilege changes.
- Supabase Auth currently reports localhost as site URL and no redirect allow-list. Confirm intended production auth configuration and validate flows.
- Production media inventory and active business-domain deployment identity remain unverified. Vercel metadata showed a `main` deployment at the initial-commit SHA; this is insufficient to establish active production identity.
- No current production provider credentials/capability proof; affiliate destinations cannot be live-validated.
- The current working-tree build identity intentionally rejects uncommitted tree changes. A clean committed release artifact/CI check is needed; do not bypass manifest validation.
- Latest nav/test changes need final lint, typecheck, build and regression test rerun.
- No end-to-end browser/device accessibility or Core Web Vitals measurement.

### Deployment / rollback

No deployment was attempted. There is no release identifier and no production rollback action to report. Use the verified production host's existing immutable release/backup process only after current DB and media snapshots are restored and compared; this document does not authorize deploy.

### Single consolidated external dependencies

1. Reauthenticate the connected Supabase account (the earlier project-list request returned HTTP 401), then provide authorized production DB snapshot/manifest and demonstrate restore in isolation.
2. Production media inventory/snapshot and DB-reference reconciliation.
3. Sanitized active deployment/runtime metadata and backup destination verification.
4. Existing affiliate provider account/API access for non-destructive live link/feed validation.
