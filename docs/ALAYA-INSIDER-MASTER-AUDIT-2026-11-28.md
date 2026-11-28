# ALAYA INSIDER — master implementation audit

**Date:** 2026-11-28  
**Repository baseline:** `8e3b15d87679631601b8e3caf682e01908bf2f5b`  
**Scope:** security baseline, admin/data consistency, performance, search, motion, SEO, accessibility and deployment verification.

## Implemented in this change

- Shared SQLite-backed rate-limit counters, visible across Node workers connected to the same persistent database. Bucket identifiers are HMAC-SHA-256 digests keyed from the required production auth secret; raw IPs and route keys are not stored.
- Fail-closed behaviour for SQLite-backed rate-limited routes when the shared limiter cannot be reached.
- Verify raster-image magic bytes on upload and again before serving; derive stored extensions from detected content, not the user-supplied filename. Permit SVG only after rejecting script-capable, external-resource and animation features; serve it with a sandbox CSP. Sanitise the original filename stored as metadata.
- Header-only cron authentication for Amazon-price and GeoLite2 jobs; query-string secrets are rejected to keep credentials out of URL logs.
- Same-origin checks for cookie-authenticated POST, PUT, PATCH and DELETE requests, with Fetch Metadata as fallback when Origin is absent. Explicit Bearer API clients retain their non-cookie flow.
- Stronger production CSP: `unsafe-eval` is development-only; `object-src 'none'` and `manifest-src 'self'` are added.
- A restrained stagger reveal for existing homepage product rails, reusing the one-shot, reduced-motion-aware observer already present.
- A dependency-free HTML allowlist sanitizer applied before article and legal-page HTML is inserted into the public DOM; strips script-capable tags, event handlers, inline styles, SVG/MathML and unsafe URL schemes while keeping semantic article formatting and the approved product-marker link styling.
- Admin user creation no longer assigns a predictable fallback password; server requires 12–72 UTF-8 bytes and validates email, username and display-name lengths. User-directory reads now require the privileged user-management permission.
- Disabling 2FA requires the current password, is throttled, invalidates every session with a millisecond timestamp, and clears the session cookie.
- Search analytics redacts emails, phone-like sequences and long opaque tokens; a bounded cleanup removes up to 5,000 rows older than 90 days during daily search traffic.
- A GitHub Actions CI workflow definition for lint, Jest, TypeScript and production build. The repository currently records failed workflow runs with zero jobs exposed, so it has not yet executed these checks and is not counted as a pass.
- Regression tests for shared limiter behaviour, cookie-authenticated cross-origin writes, cron-secret handling, CSP directives, account security, admin PII access, media persistence, upload validation, HTML sanitization and search server rendering.
- The `/search` page now obtains the initial result set from the same server API handler and includes those results in its first HTML render; the client avoids a duplicate first request and continues to fetch on retry or a new query.
- Uploaded SVG support now uses a static element-and-attribute allowlist (geometry and definitions only), no namespace aliases, scripting, CSS, animation, embedded document or external href. Permitted SVGs are served with a sandbox CSP.
- The product page now uses `safeJsonLd` rather than plain `JSON.stringify` for product data inside the JSON-LD script element.
- Contact submissions, subscriber lists/exports, media management, system health and backup operations now require `permissions.all`; newsletter pagination is capped at 200. CSV exports quote cells, neutralise spreadsheet formula prefixes and are marked `no-store`.
- The initial-admin seed password, admin-created passwords and self-service password changes require at least 12 characters and no more than 72 UTF-8 bytes (bcrypt's input limit).

## Existing foundations retained

- Server-side admin authentication and per-handler authorization checks.
- JWT expiry, active-user lookup, password hashing, login lockout and optional TOTP 2FA; 2FA disable now requires current-password confirmation.
- External persistent SQLite database, revision-based cache coordination and tombstones for permanently deleted products.
- Off-site backup verification and production build identity diagnostics.
- Existing reduced-motion-aware reveal observer, editorial hero motion, reading progress, image zoom, responsive product rails and keyboard-accessible horizontal rails.

## Required verification — not claimed complete by this source change

1. Confirm Hostinger serves this exact commit and all Node workers share the same external database file.
2. The GitHub Actions workflow runs currently conclude as failure while creating zero jobs/check-runs. Enable/repair the repository runner before treating lint, test, typecheck or build as verified.
3. Run the full authenticated/unauthenticated API matrix, including role and permission escalation attempts.
3. Verify Hostinger overwrites `X-Forwarded-For` at the trusted edge. Without that, per-IP limits fall back to the untrusted bucket.
4. Perform end-to-end upload tests on Hostinger for signatures, extension/MIME mismatch, SVG safe/unsafe cases, directory persistence and redeploy retention.
5. Perform controlled XSS, SQL injection, CSRF, SSRF, path traversal and request-smuggling tests in a non-production environment.
6. Verify every server-side fetch destination and redirect policy against private, loopback, link-local and metadata IP ranges.
7. Measure Core Web Vitals on real mobile devices and a representative slow connection.
8. Re-run the 200,000-product workload on Hostinger and benchmark 500,000 products before claiming that capacity. Existing evidence measures 200,000; it does not certify 500,000.
9. Inspect route families for metadata, canonical URL, structured data, sitemap inclusion and crawlable HTML.
10. Run keyboard-only, screen-reader, reduced-motion and contrast checks across public pages and admin.
11. Verify legal consent and analytics loading with the owner's actual analytics configuration.
12. Test backup recovery on a separate copy before any production restore.
13. Confirm `/api/version` reports `mediaStorage.persistent: true` on Hostinger and verify existing media files were copied to the external folder. New uploads, public serving, admin deletion, image integrity checks and storage diagnostics now use the same path.
14. The Hostinger cron configuration must move any `?secret=` credential for Amazon price or GeoLite2 jobs into the `x-cron-secret` header. Query-string authentication has been removed.
15. Enable/repair GitHub Actions so the new CI workflow receives a runner and can produce real lint/test/type/build results. The current runs have zero jobs and a failed conclusion, so none of those checks has passed.

## Motion placement decisions

The site already has an IntersectionObserver reveal layer, editorial hero motion, reading progress, image zoom, product rails and reduced-motion handling. This change adds a restrained stagger to product rail cards. The existing horizontal product rails are the appropriate low-cost home for Clothes Rail / Shelf patterns; journal and campaign pages are suited to Runway Lookbook; category pages can use Shelf Hero. The first set of product rail cards now uses the existing observer. No heavy 3D engine or autoplay has been added.

MotionSites-inspired patterns fit as follows: Clothes Rail / product shelf for homepage merch rails; Outfit Carousel for featured-product rails; Runway Lookbook for journal and campaign pages; Shelf Hero for category landing pages. A full 3D scene, autoplay video or virtual fitting feature is not introduced: verified assets, runtime budget and true fitting functionality are not yet established.

## Security statement

No software change can guarantee that a public website is impossible to hack. This change closes specific gaps found in source review; it is not a penetration test or certification. Security claims require successful automated checks, live configuration verification and controlled external testing.
