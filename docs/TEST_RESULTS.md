# Test results — ALAYA INSIDER

**Updated:** 2026-12-17 UTC · Branch `arena/b1e24f5d-alaya-insider-from-scratch`

## Latest verification (source-only)

- `npx tsc --noEmit`: passed.
- `npm run lint`: passed with zero warnings.
- `npm run build`: passed; generated 90 static pages. Predeploy backup was correctly skipped because this workspace is not the Hostinger deployment directory.
- Focused Jest regression: 3 suites / 34 tests passed (admin navigation, affiliate redirect destination, DB-adoption safety).
- Real-server tombstone/redirect contract: 8/8 passed after build.
- Clean `git archive HEAD` committed-identity verification: passed for 2,248 files. Dirty-worktree identity guard remains intact.
- Isolated HTTP smoke: checked home/catalog/search/category/brand/legal/editorial/compare/saved/admin-login/robots/sitemap returned 200; unauthenticated protected system health returned 401 as expected.
- Full Jest status: not fully green because committed-identity checks intentionally reject the dirty worktree; do not bypass that safety check.

Connected Drive/Dropbox/Vercel reads are discovery only and are not application tests. Supabase was inspected read-only for project/service health, schema/role metadata, backup-object metadata, Auth URL configuration and aggregate counts; this did not verify anon REST reachability, row-level consistency, backup integrity, or restore. No production records, permissions, policies, auth configuration, storage objects, affiliate provider, or deployment were mutated. Detailed blockers and the P0 security risk are in the preservation inventory and deployment readiness document.

**Updated:** 2026-12-17 UTC · Source branch `arena/b1e24f5d-alaya-insider-from-scratch`

## Executed checks

| Check | Result | Notes |
|---|---|---|
| `npx tsc --noEmit` after AdminShell changes | Passed | Latest source typecheck |
| `npm run lint` after AdminShell changes | Passed, 0 warnings | Initial 60 warnings cleared; one native CSV-download anchor has a narrowly documented rule suppression |
| Focused DB adoption + backup verification + affiliate redirect tests | 3 suites, 49 tests passed | Isolated fixtures |
| Jest shard 1/4 | 92 passed, 4 skipped; 889 passed assertions, 65 skipped, 1 todo | Passed at time of run |
| Jest shard 2/4 (first parallel attempt) | 8 contract assertions failed because test server could not start; 92 other suites passed | Build output was absent and shards were launched concurrently |
| Jest shard 2/4 after build | 93 suites passed, 3 skipped; 868 tests passed, 16 skipped | Passed |
| Jest shard 3/4 | 94 suites passed, 2 skipped; 881 tests passed, 25 skipped | Passed |
| Jest shard 4/4 | 1 suite failed (2 tests), 92 suites passed, 2 skipped; 769 tests passed, 27 skipped | Failure: `.build-identity.json` intentionally describes committed base tree and rejects changed working files; preserve release-integrity gate |
| Admin navigation + DB adoption + affiliate redirect subset after final nav edit | 3 suites, 34 tests passed | Includes new admin navigation guard |
| Committed identity in clean `git archive HEAD` tree | Passed; 2,248 files verified | Confirms the manifest is valid for its named commit; edited worktree failure is expected until a new clean commit/release artifact is baked |
| Contract test `slash-tombstone.contract.test.ts` after build | 8/8 passed | Real local Next production server, temporary SQLite fixture, localhost only |
| `npm run build` | Passed | Next.js 16.5.0 webpack production build, 90 static pages generated, route manifest emitted. Build script skipped Hostinger backup because workspace is not a Hostinger deployment directory. Not a deployment verification. |
| HTTP route smoke (local production server with temporary DB) | Public pages responded as expected: home, products, categories, brands, search, about, contact, terms, affiliate disclosure, privacy-policy, cookie-policy, journal, collections, compare, saved, robots, sitemap and admin login returned 200; nonexistent product returned 404 | `/privacy` itself is not a declared/link target (canonical page is `/privacy-policy`). Catalogue in the temporary DB is not production data. `/api/system-health` returned 401 without auth, as expected for a protected endpoint. |
| Mobile/device, interactive browser, accessibility and field Core Web Vitals | Not run | No browser automation package/runner configured; HTTP smoke only does not verify layout or interactions |

## Important interpretation

The full test inventory does not have a final clean all-shards pass because the committed build-identity test correctly detects this uncommitted worktree as different from the manifest. This is an expected release-integrity boundary, not permission to bypass the check. The initial full run also timed out before a build existed; after building, the contract server suite passed. Current source edits made after some checks require fresh typecheck/lint/build and focused test runs before release.
