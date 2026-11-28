# ALAYA INSIDER — master implementation and verification ledger

**Reviewed:** 2026-11-28  
**Repository:** `giri843136-cmd/Alaya-Insider-from-scratch`  
**Main commit reviewed:** `a1e4ab74a1e374026c44d8074e649bf3febdbd7c`  
**Scope:** security, database integrity, administration, performance, search, customer experience, motion, SEO, accessibility and production verification.

This is a source/CI audit ledger. A green GitHub build does not prove that Hostinger is serving the same commit, that the live database is backed up, or that the site has passed an external penetration test.

## Current status

| Area | Evidence-based status |
|---|---|
| Build, lint, TypeScript and regression CI | PR #197 passed (239 suites / 2,223 tests); PR #198 passed (239 suites / 2,223 tests); PR #199 passed (240 suites / 2,229 tests). Post-merge main CI for `a1e4ab7` passed (240 suites / 2,231 tests, 132 skipped and one todo) |
| Production dependency audit | Moderate-and-higher production dependency gate passed on PR #193 and PR #194 CI |
| Full dependency-tree audit | No high/critical findings; a moderate development/test-tooling `minimatch` advisory remains |
| API security | Per-route and per-method authorization guards, exact public-method allowlists, role-specific handler checks, bounded inputs and shared rate limits are in source/CI. PR #193 prevents a shared untrusted-IP login bucket from locking out every admin; PR #198 uses Node `net.isIP()` to reject malformed IPv4/IPv6 proxy headers before they become rate-limit identities. External proxy-header trust and role-matrix testing are still required |
| Backup/recovery | PR #185 binds verification to an exact manifest; PR #186 distinguishes freshness from integrity; PR #197 aligns the daily snapshot opportunist with the persistent-root bootstrap marker. This is regression-tested in isolated SQLite fixtures. The post-restart production snapshot, off-site backup freshness and separate-copy restore still need live verification |
| Search/autocomplete | Query inputs bounded before SQL; large-catalogue lookup and autocomplete logic have regression coverage |
| MCP/agent interface | Read-only endpoint remains public; expensive product search has a separate limit and bounded inputs |
| Motion/accessibility | Existing reveal system retained. PR #199 adds CSS-only state transitions for the header shadow, mega-panel, mobile drawer, gallery frame swaps, refreshed search results, filter chips and mobile buy bar; first gallery/search paint remains unanimated and reduced-motion is respected. Accessibility still needs manual keyboard and assistive-technology checks |
| Live Hostinger deployment | Latest verified live canary in `DEPLOYS.md` is `a7bb544` (`servedSha == diskSha`, `stale:false`, `warnings:[]`). Current `main` is newer at `a1e4ab7` and is not yet confirmed live |
| Capacity | Existing source evidence covers a 200,000-product workload; 500,000 products remain unproven |
| Semgrep SAST | PR #187 and the post-merge main runs through `a1e4ab7` passed the pinned community security rules with 0 ERROR-level findings; two local-loopback test fixtures remain explicitly excluded. This does not replace CodeQL or penetration testing |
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
- [PR #174 — Hostinger pre-deploy database diagnostics and path alignment](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/174): the pre-deploy snapshot resolver now mirrors the runtime persistent-root order, honors genuinely external `DATABASE_PATH`, rejects symlinks into `hbuilds`, and emits a bounded schema/count summary of up to five alternate database candidates when the selected database lacks the ALAYA `products` table. It does not silently substitute an older candidate or modify source files. CI passed (229 suites, 2,120 tests). The next Hostinger build log is still needed to identify the actual active database path and prove a verified snapshot succeeds.
- [PR #180 — pre-deploy backup stream-size guard](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/180): aborts an off-site archive download as soon as its streamed byte count exceeds the manifest size, then requires exact size and SHA-256 equality before the archive is accepted. An oversized mock-storage regression test verifies cleanup.
- [PR #181 — live external-database evidence for Hostinger builds](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/181): when build-time storage is not the runtime catalogue, the pre-deploy gate consults the live `/api/version` response and requires an external, healthy database, at least one product, and a verified off-site backup. It does not copy or restore a database.
- [PR #185 — bind backup verification to the catalogue snapshot](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/185): persists the exact successful manifest pointer; verifies active products instead of a hardcoded demo SKU; compares manifest product counts with active rows while preserving soft-deleted rows; and creates a fresh snapshot on startup when the live active-product count differs from the last successful backup.
- [PR #186 — report backup freshness and guard content invalidation](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/186): backup verification now distinguishes integrity/recoverability from freshness (VERIFIED / UNPROVEN / NOT-CHECKED). A repository guard walks API write routes and requires content-namespace mutations to invalidate the shared content revision or carry a documented exemption; regression tests prove missing invalidation is caught.
- [PR #187 — independent Semgrep static analysis](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/187): adds a pinned, read-only, token-free Semgrep workflow on pull requests, pushes to `main`, weekly and manual runs; scans the community security-audit rules and retains SARIF for 14 days. The verified PR-head run found zero ERROR-level findings across 630 tracked files and 25 rules, with two explicitly documented local-loopback test files excluded.
- [PR #190 — per-method API authorization contract](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/190): extends the route inventory so every non-public HTTP method must contain its own authorization call; a neighboring GET no longer satisfies a POST or DELETE. Public mutating verbs are allowlisted per route and per method, so adding a new verb to a public route fails CI unless it is explicitly classified. The full suite passed **236 suites and 2,211 tests** (132 skipped, one todo).
- [PR #193 — untrusted-IP login availability](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/193): removes the shared 10-requests-per-minute login quota when Hostinger does not provide a trustworthy client IP. That shared sentinel previously meant a small burst could rate-limit every administrator at once. Trusted IPs keep their per-IP limiter; untrusted-IP requests use the existing per-account five-failure lockout and per-account 2FA limiter. Unknown emails are not persisted as separate lockout identifiers when the source IP is also untrusted. PR-head CI passed **238 suites and 2,218 tests** (132 skipped, one todo), with Semgrep, lint, TypeScript, dependency audits and production build green.
- [PR #194 — unread-message badge and deployment ledger](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/194): adds a server-counted unread-message badge to the admin Messages navigation, capped at `99+` and labelled for assistive technology. The count helper never throws, so an inbox/database read failure cannot block the admin panel. The PR also records live canaries for `742e531` and `a7bb544`; the latest canary verified `servedSha == diskSha`, `stale:false` and `warnings:[]`. PR-head CI passed **238 suites and 2,219 tests** (132 skipped, one todo).
- [PR #197 — daily snapshots use the persistent-root bootstrap](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/197): fixes a mismatch where database bootstrapping created `<persistent-root>/snapshots` and the `snapshots-enabled` marker, and the admin/cron endpoints honored it, but the unattended daily opportunist still stopped whenever `SNAPSHOT_DIR` was unset. The daily path now honors an explicit `SNAPSHOT_DIR` first; otherwise it uses the persistent-root directory only when the bootstrap marker exists; no marker remains a quiet no-op. A Hostinger-shaped integration test runs a real isolated `VACUUM INTO`, checks SQLite integrity and catalogue content, and proves the daily marker prevents a duplicate. PR-head CI passed **239 suites and 2,223 tests** (132 skipped, one todo).
- [PR #198 — strict proxy client-IP parsing](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/198): replaces permissive IPv4/IPv6 regex checks with Node's `net.isIP()`. Malformed IPv6 strings can no longer become a trusted rate-limit identity via `X-Real-IP` or the single-value `X-Forwarded-For` fallback; multi-hop XFF remains rejected. PR-head CI passed **239 suites and 2,223 tests** (132 skipped, one todo).
- [PR #199 — second-wave, first-paint-safe motion](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/pull/199): adds short CSS-only transitions/entrances for the header shadow, mega-panel, mobile drawer, product-gallery frame swaps, refreshed search results, filter chips and mobile buy bar. The LCP gallery frame and server-rendered search results do not animate on first paint; animation classes are gated by `prefers-reduced-motion: no-preference`, and the keyframes animate only opacity/transform. PR-head CI passed **240 suites and 2,229 tests** (132 skipped, one todo).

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

PR #185's full regression suite passed **229 suites and 2,139 tests**. PR #186 added the backup-freshness and content-invalidation contracts; its CI reported **2,177 passing tests**. PR #187's final PR-head CI passed lint, TypeScript, both dependency-audit gates, CSV regressions, production build and the full regression suite: **233 passing suites, 2,173 passing tests, 132 skipped tests and one todo**. Semgrep 1.187.0 separately ran **25 rules over 630 tracked files** with **zero ERROR-level findings**. PR #190's final PR-head CI passed the same gates and reported **236 passing suites, 2,211 passing tests, 132 skipped tests and one todo**; its post-merge Semgrep rerun on `main` also passed. PR #193's final PR-head CI passed the same gates and reported **238 passing suites, 2,218 passing tests, 132 skipped tests and one todo**; its post-merge Semgrep rerun on `main` passed. PR #194's final PR-head CI passed and reported **238 passing suites, 2,219 passing tests, 132 skipped tests and one todo**; its post-merge Semgrep rerun on `main` passed. The post-merge main-branch CI run for `b7620d1` also passed: **239 suites, 2,222 tests, 132 skipped and one todo**; lint, TypeScript, dependency audits, CSV tests and the production build all passed. PR #197, #198 and #199 each passed their PR-head production build and full regression suite with the totals recorded above; Semgrep passed on each relevant PR head. The post-merge Semgrep run on current main `a1e4ab7` passed. The post-merge main CI run for `a1e4ab7` also passed lint, TypeScript, both dependency-audit gates, CSV regressions, production build and the full suite: **240 passing suites, 2,231 passing tests, 132 skipped tests and one todo**. CodeQL remained skipped.

The earlier Hostinger build log supplied for PR #155 showed two module-resolution warnings for `nodemailer` and Node's `fs`. These warnings were not reproduced in the later successful GitHub production build logs after the dependency and browser-safe SEO module changes. This is CI evidence, not proof of Hostinger's current running bundle.

The latest Hostinger install log reports non-fatal `ERESOLVE overriding peer dependency` warnings: the project installs ESLint `10.15.0`, while `eslint-plugin-import`, `eslint-plugin-jsx-a11y` and `eslint-plugin-react` nested under `eslint-config-next` still declare peer ranges only through ESLint 9. npm completed installation and the GitHub lint gate passed. No downgrade to ESLint 9 was made: it is the older, end-of-support major, while the installed Next.js configuration accepts ESLint 10; these are upstream plugin peer-range warnings, not a build failure.

### Remaining dependency finding

The full dependency-tree audit continues to report **17 moderate entries** associated with the `minimatch` advisory GHSA [g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) (CVE-2026-118764). The lockfile shows affected `minimatch@10.2.6` nested under development-only `test-exclude@8.0.0`; the root `minimatch@11.0.9` is patched, and the production-only moderate audit passes. The currently published `test-exclude@8.0.0` still declares `minimatch: ^10.2.2`. Upstream PR [istanbuljs/test-exclude#79](https://github.com/istanbuljs/test-exclude/pull/79) remains open and proposes patched `minimatch@11.0.3` and `glob@14.0.3` floors with a compatibility fixture. A blanket override to minimatch 11 is unsafe for the existing package: upstream issue #68 documents a CommonJS default-export break (`TypeError: minimatch is not a function`) when forcing the major version. No forced override or test-runner downgrade has been applied. Re-check the upstream release, then update the compatible `test-exclude` line and re-audit.

The CI job temporarily sets `npm_config_include=prod` for the production-only audit because the repository's `.npmrc` includes development dependencies for Hostinger's build. This environment override applies only to the audit command; it does not alter the install/build dependency set.

### Checks skipped by GitHub

CodeQL and Dependency Review jobs are reported as **skipped**, not passed. The repository is private and requires the appropriate GitHub Code Security entitlement/setting for those workflows. Once the entitlement is active and Code Security is enabled, set `ENABLE_PRIVATE_CODE_SECURITY=true` as described in `SECURITY.md`. The Semgrep workflow added by PR #187 is an independent fallback SAST layer only; it does not publish results to GitHub's Code Security dashboard and does not replace CodeQL or Dependency Review.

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

1. **Hostinger deployment identity and database gate:** the latest supplied Hostinger log is build `01a22282-9056-701c-9a0b-f71b02206e42`. It checked out `6a55179` (PR #185) and successfully completed `npm run build`, TypeScript, generation of all 77 pages/routes, publishing and Node process restart. Its build marker was `6a5517959efecd9ea0915577945afaf7f6f0d80d`.
   - Build-time source validation found only the unrelated `account-home` SQLite path and no `products` table; the log correctly consulted the live application instead of copying or substituting a database.
   - The live application reported an external database, recovery `ok` and **1 active product**. The newest off-site archive (`2026-11-28T072257-6de1c849`) contained zero products and was not verified. The prior verified archive (`2026-11-27T184200-e9902875`) contained 21 live products; its verification record matched the stored manifest and off-site storage inspection.
   - PR #185's startup reconciliation should generate a fresh snapshot when the active-product count differs from the last successful backup. **The supplied build log is pre-restart evidence and does not prove that this post-restart snapshot completed.** A later live `/api/version` response should confirm `backup.lastRun`, `backup.verification`, and the current product count.
   - Main has since advanced through PRs #186–#199, including the backup, login-throttle, per-method authorization, strict client-IP, inbox badge and motion changes, to `a1e4ab74a1e374026c44d8074e649bf3febdbd7c`. The earlier supplied Hostinger build `01a22282` checked out `6a55179`; the later live canary recorded in `DEPLOYS.md` confirms `a7bb544` was being served with `servedSha == diskSha`, `stale:false` and `warnings:[]`. **The current main commit `a1e4ab7` is not yet confirmed live.** PRs #193, #194 and #197–#199 are repository-merged but are not thereby proven deployed.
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

The current external verification connection could not resolve `alayainsider.com` or retrieve the live site's `/api/version` response. This is a verification limitation in the current tool connection, not evidence that the site itself is down. Do not treat a merge or a GitHub Actions pass as a Hostinger deployment confirmation.

## Motion placement decisions

The existing low-cost motion system remains the preferred implementation: restrained reveal/stagger on product rails, native scroll timelines where supported, JavaScript observer fallback, and reduced-motion behavior. Clothes Rail / Shelf patterns fit homepage merch rails; Outfit Carousel fits selected featured-product rows; Runway Lookbook suits journal/editorial campaigns; Shelf Hero fits category landings. Avoid introducing heavy 3D, autoplay video or a decorative virtual-fitting interface without verified assets, a real feature requirement and a measured runtime budget.

## Security statement

No software change can guarantee that a public website is impossible to hack. The merged work closes specific source-level gaps and adds regression controls; it is not a penetration test, live-host certification or guarantee against unknown vulnerabilities. Security claims require current production verification, controlled external testing, monitoring and a tested recovery path.
