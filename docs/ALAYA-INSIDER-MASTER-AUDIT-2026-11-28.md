# ALAYA INSIDER — master implementation and verification ledger

**Reviewed:** 2026-11-28  
**Repository:** `giri843136-cmd/Alaya-Insider-from-scratch`  
**Main commit reviewed:** `623973f437daf620819276196026389ef8c98473`  
**Scope:** security, database integrity, administration, performance, search, customer experience, motion, SEO, accessibility and production verification.

This is a source/CI audit ledger. A green GitHub build does not prove that Hostinger is serving the same commit, that the live database is backed up, or that the site has passed an external penetration test.

## Current status

| Area | Evidence-based status |
|---|---|
| Build, lint, TypeScript and regression CI | Passing on the latest merged change; see the CI evidence below |
| Production dependency audit | Moderate-and-higher production dependency gate passes |
| Full dependency-tree audit | No high/critical findings; moderate test-tool dependency finding remains |
| API security | Several source-level authorization, validation and abuse-control fixes merged; external security testing still required |
| Backup/recovery | Cross-worker verification lease and fail-closed pre-deploy snapshot logic are in source; live Hostinger path and restore still need verification |
| Search/autocomplete | Query inputs bounded before SQL; large-catalogue lookup and autocomplete logic have regression coverage |
| MCP/agent interface | Read-only endpoint remains public; expensive product search has a separate limit and bounded inputs |
| Motion/accessibility | Native reveal marker mismatch fixed; accessibility still needs manual keyboard and assistive-technology checks |
| Live Hostinger deployment | Not confirmed for this main commit by a current Hostinger build log or live `/api/version` response |
| Capacity | Existing source evidence covers a 200,000-product workload; 500,000 products remain unproven |
| Penetration testing | Not performed by this source/CI work |

## Merged implementation batches

The following fixes are merged into `main` and have passed the repository's full CI workflow on their respective pull-request heads:

- [PR #162 — atomic backup-verification leases](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/162): cross-worker lease acquisition uses an atomic conditional upsert and a unique lease token. A stale worker cannot release a newer worker's lease. SQLite and PostgreSQL paths and migration coverage were updated.
- [PR #164 — transparent editorial methodology](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/164): the About page now describes product discovery and editorial curation accurately, does not imply that every item was physically tested, and requires any first-hand testing statement to identify its reviewer, period and method.
- [PR #165 — native scroll reveal selector](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/165): browsers using native view timelines now target the `[data-reveal]` marker actually authored by public pages. Reduced-motion and JavaScript fallback behavior remain intact.
- [PR #166 — affiliate redirect and privilege boundaries](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/166): public redirects have a persistent per-IP quota; click attribution stores only a same-site path rather than arbitrary referrer URLs; another super-admin account can be provisioned only by an existing super-admin.
- [PR #167 — affiliate-link validation](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/167): validates URL, slug, destination type, metadata lengths and control characters; duplicate slugs return a safe conflict response.
- [PR #168 — contact inbox and newsletter failure handling](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/168): admin message update/delete payloads are safely parsed and validated; only the known duplicate-email race is reported as already subscribed, while unrelated storage failures return a retryable error.
- [PR #169 — production dependency audit](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/169): the CI workflow now audits the full tree for high/critical findings and separately fails on moderate-or-higher vulnerabilities in production dependencies.
- [PR #170 — peer-IP diagnostic protection](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/170): the diagnostic requires both explicit `DEBUG_IP=1` and the existing `CRON_SECRET` header. Missing/incorrect credentials get the same 404 response. The runbook passes the secret to curl via standard input rather than shell history or process arguments.
- [PR #171 — bounded autocomplete SQL input](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/171): the shared 100-character normalization is applied before the product-prefix SQL lookup, and the department scope is bounded.
- [PR #172 — MCP tool cost and input limits](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/172): the MCP search inputs are normalized before ranking/SQL; product slugs are bounded and validated; the full-catalogue `find_products` tool is limited to 20 calls per IP per minute and to one such scan per JSON-RPC request/batch.
- [PR #174 — pre-deploy database diagnostics](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/174): aligns persistent-root resolution with runtime storage selection, rejects deployment-tree/symlink paths, and emits bounded read-only diagnostics for the active candidate and up to five older candidates, including product counts and a relative path for `hbuilds` candidates. It never automatically swaps to an older database.
- [PR #175 — fail closed on unverified existing databases](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/175): runtime adoption requires an existing database to pass integrity and foreign-key checks and contain the `products` table. The in-place fallback applies the same validation; unrelated/corrupt files are preserved and startup is refused rather than creating an empty catalogue.
- [PR #174 — Hostinger pre-deploy database diagnostics and path alignment](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/174): the pre-deploy snapshot resolver now mirrors the runtime persistent-root order, honors genuinely external `DATABASE_PATH`, rejects symlinks into `hbuilds`, and emits a bounded schema/count summary of up to five alternate database candidates when the selected database lacks the ALAYA `products` table. It does not silently substitute an older candidate or modify source files. CI passed (229 suites, 2,120 tests). The next Hostinger build log is still needed to identify the actual active database path and prove a verified snapshot succeeds.

Older overlapping pull requests #161 and #163 were closed as superseded by merged PRs #166/#167 and #165 respectively.

## CI evidence

The latest merged batch, PR #172, completed the following workflow successfully:

- npm install and build-time dependency checks;
- full-tree `npm audit --audit-level=high`;
- production-only `npm audit --omit=dev --audit-level=moderate` with `npm_config_include=prod` set for that audit command;
- ESLint;
- TypeScript;
- CSV-import regression tests;
- production Next.js build;
- build-identity generation;
- full Jest regression suite.

The latest pre-deploy database diagnostic batch, PR #174, reported **229 passing suites and 2,120 passing tests**, **11 skipped suites and 132 skipped tests**, and **one todo**. Skipped tests are not counted as passing coverage; their conditions should be reviewed before claiming every integration path was exercised.

The earlier Hostinger build log supplied for PR #155 showed two module-resolution warnings for `nodemailer` and Node's `fs`. These warnings were not reproduced in the later successful GitHub production build logs after the dependency and browser-safe SEO module changes. This is CI evidence, not proof of Hostinger's current running bundle.

The latest Hostinger install log also reports non-fatal `ERESOLVE overriding peer dependency` warnings: the project installs ESLint `10.15.0`, while `eslint-plugin-import`, `eslint-plugin-jsx-a11y` and `eslint-plugin-react` nested under `eslint-config-next` declare peer ranges only through ESLint 9. npm completed installation, and this was not the build-stopping error. The root ESLint/plugin peer mismatch should be resolved by pinning a compatible major or upgrading to compatible plugin versions; no forced dependency change has been made because GitHub CI currently passes lint on the existing tree.

### Remaining dependency finding

The full dependency-tree audit continues to report **17 moderate entries** associated with a nested `minimatch` advisory in the Jest/test-exclusion dependency chain (GHSA: [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249)). The separate production-only moderate audit passes. No blanket `minimatch@11` override or forced Jest downgrade has been applied; compatibility must be verified before changing the test-tool chain.

The CI job temporarily sets `npm_config_include=prod` for the production-only audit because the repository's `.npmrc` includes development dependencies for Hostinger's build. This environment override applies only to the audit command; it does not alter the install/build dependency set.

### Checks skipped by GitHub

CodeQL and Dependency Review jobs are reported as **skipped**, not passed. The repository is private and requires the appropriate GitHub Code Security entitlement/setting for those workflows. Once the entitlement is active and Code Security is enabled, set `ENABLE_PRIVATE_CODE_SECURITY=true` as described in `SECURITY.md`.

The GitHub integration could not read classic branch-protection settings, and the rulesets endpoint returned a plan-restriction response. Therefore this ledger does not claim that `main` protection or rulesets are configured; the repository owner must verify the required settings directly in GitHub.

## Existing foundations retained

- Per-handler server-side authentication and permission checks; JWT expiry, active-user checks, password hashing, login lockout and optional TOTP 2FA.
- Persistent shared rate limiting across application workers, with hashed bucket identifiers and fail-closed behavior when the shared store is unavailable.
- Same-origin checks for cookie-authenticated state-changing requests, with Fetch Metadata fallback when Origin is absent.
- Content Security Policy and security headers; script-capable markup is restricted and sanitized before public rendering.
- Upload validation by file content, path containment, safe SVG allowlists and sandboxed SVG serving.
- External persistent database selection, database recovery protections, cache revision coordination and tombstones for permanently deleted products.
- Pre-deploy backup logic that searches configured persistent storage and deployment history, creates an integrity-checked SQLite snapshot outside the deployment tree, and refuses a repeat Hostinger deployment when a prior database cannot be found or verified.
- Off-site backup verification, deployment identity diagnostics, public sitemap/robots/llms routes and JSON-LD safety helpers.
- Search input normalization, a bounded autocomplete result set, shared catalogue revision invalidation and indexed product-prefix search.
- Reduced-motion-aware reveal observer, editorial hero motion, reading progress, image zoom, responsive product rails and keyboard-accessible horizontal rails.

## Required production and manual verification

These items are **not claimed complete** by source changes or GitHub CI:

1. **Hostinger deployment identity and database gate:** the latest Hostinger log supplied in this conversation is build `01a22218-fab3-7307-8869-a3ef8a46332b`. It checked out `68d27d7` (PR #170) but failed before `next build` at `predeploy-backup.mjs`: `source database has no products table; refusing an unverified snapshot`. That build did not publish. Main subsequently advanced through PR #174 (backup diagnostics) and PR #175 (runtime database validation); the reviewed main commit for this ledger refresh is `01589b942a36fd007a8d02aca3aeee35e37227a0`. PR #174 logs a bounded read-only summary of the active database candidate and up to five alternatives, including product-row counts and relative paths inside `hbuilds` without exposing absolute account paths. PR #175 makes runtime adoption fail closed when an existing persistent/in-place file is corrupt, violates foreign keys, or lacks the required `products` table; it never substitutes an older database automatically. **No Hostinger success log for commit `01589b94` or later has been supplied**, so the production data-path issue remains open until the next build identifies the correct candidate and produces a verified snapshot.
2. **Database path and backups:** confirm the live app's `DATABASE_PATH` / `ALAYA_DATA_DIR` resolves outside the deployment tree, confirm every Node worker uses the same persistent database, inspect the pre-deploy backup result and perform a restore test against a separate copy.
3. **Media persistence:** verify `/api/version` and admin system health report persistent media storage, complete migration checks and confirm uploaded files survive a redeploy.
4. **Trusted client IP:** verify Hostinger's trusted edge overwrites `X-Real-IP`/appends the expected `X-Forwarded-For` hop and that direct-origin access cannot spoof the limiter identity. Use the protected peer-IP diagnostic only for a short, controlled test window.
5. **Authentication/authorization matrix:** test unauthenticated, ordinary editor, product editor, analytics user and super-admin requests against every API family, including role escalation and direct API access that bypasses the UI.
6. **Controlled security testing:** in a non-production environment, test XSS, SQL injection, CSRF, SSRF, path traversal, malicious upload contents, redirect validation and request-size abuse. Source review is not a penetration test.
7. **Server-side outbound requests:** verify destinations and redirects against loopback, private, link-local and cloud metadata IP ranges on the actual Hostinger network.
8. **Performance:** measure real mobile LCP, CLS, INP and TTFB on representative devices and slow connections; review image payloads, font loading, CDN caching, worker memory and database query latency.
9. **Capacity:** rerun the 200,000-product workload on Hostinger and benchmark 500,000 products before making a capacity claim. Existing 200,000-product measurements do not certify 500,000.
10. **Search/customer experience:** test misspellings, spacing, hyphens, apostrophes, alias names, zero results, pagination, combined filters, sorting, stale cache invalidation and mobile autocomplete using the deployed database.
11. **Admin/data integrity:** exercise product create/edit/publish/unpublish/delete/restore, CSV preview/apply/rollback, category/brand edits, cache invalidation, backup restore and persistence after a real redeploy.
12. **SEO/AI discovery:** inspect every route family for title/description, canonical URLs, structured data, sitemap inclusion, internal links, crawlable HTML and robots/AI crawler behavior. Re-run the external AI visibility scan; the last user-provided score was 56/100 and the scan still reported missing content-signal declarations.
13. **Accessibility:** run keyboard-only, screen-reader, reduced-motion, focus visibility, contrast, modal and touch-target checks across public pages and admin.
14. **Trust/legal:** verify contact delivery to a managed inbox, affiliate disclosure, privacy/cookie consent, newsletter consent, product recommendation basis and price presentation on the live site.
15. **Repository controls:** verify `main` pull-request requirements, required CI status checks, force-push/deletion restrictions, secret scanning, push protection and private vulnerability reporting directly in GitHub settings.

The current external verification connection could not retrieve the live site's `/api/version` response. This is a verification limitation, not evidence that the site itself is down. Do not treat a merge or a GitHub Actions pass as a Hostinger deployment confirmation.

## Motion placement decisions

The existing low-cost motion system remains the preferred implementation: restrained reveal/stagger on product rails, native scroll timelines where supported, JavaScript observer fallback, and reduced-motion behavior. Clothes Rail / Shelf patterns fit homepage merch rails; Outfit Carousel fits selected featured-product rows; Runway Lookbook suits journal/editorial campaigns; Shelf Hero fits category landings. Avoid introducing heavy 3D, autoplay video or a decorative virtual-fitting interface without verified assets, a real feature requirement and a measured runtime budget.

## Security statement

No software change can guarantee that a public website is impossible to hack. The merged work closes specific source-level gaps and adds regression controls; it is not a penetration test, live-host certification or guarantee against unknown vulnerabilities. Security claims require current production verification, controlled external testing, monitoring and a tested recovery path.
