# ALAYA INSIDER — master implementation audit

**Date:** 2026-11-28  
**Repository baseline:** `8e3b15d87679631601b8e3caf682e01908bf2f5b`  
**Scope:** security baseline, admin/data consistency, performance, search, motion, SEO, accessibility and deployment verification.

## Implemented in this change

- Shared SQLite-backed rate-limit counters, visible across Node workers connected to the same persistent database. Bucket identifiers are SHA-256 digests; raw IPs and route keys are not stored in clear text.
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
- Automated CI on pull requests and pushes to main: lint, Jest, TypeScript and production build.
- Regression tests for shared limiter behaviour, cookie-authenticated cross-origin writes, cron-secret handling and CSP directives.

## Existing foundations retained

- Server-side admin authentication and per-handler authorization checks.
- JWT expiry, active-user lookup, password hashing, login lockout and optional TOTP 2FA.
- External persistent SQLite database, revision-based cache coordination and tombstones for permanently deleted products.
- Off-site backup verification and production build identity diagnostics.
- Existing reduced-motion-aware reveal observer, editorial hero motion, reading progress, image zoom, responsive product rails and keyboard-accessible horizontal rails.

## Required verification — not claimed complete by this source change

1. Confirm Hostinger serves this exact commit and all Node workers share the same external database file.
2. Run the full authenticated/unauthenticated API matrix, including role and permission escalation attempts.
3. Verify Hostinger overwrites `X-Forwarded-For` at the trusted edge. Without that, per-IP limits fall back to the untrusted bucket.
4. Test uploaded-file signatures, extension/MIME mismatch, SVG handling and storage outside the executable application surface.
5. Perform controlled XSS, SQL injection, CSRF, SSRF, path traversal and request-smuggling tests in a non-production environment.
6. Verify every server-side fetch destination and redirect policy against private, loopback, link-local and metadata IP ranges.
7. Measure Core Web Vitals on real mobile devices and a representative slow connection.
8. Re-run the 200,000-product workload on Hostinger and benchmark 500,000 products before claiming that capacity. Existing evidence measures 200,000; it does not certify 500,000.
9. Inspect route families for metadata, canonical URL, structured data, sitemap inclusion and crawlable HTML.
10. Run keyboard-only, screen-reader, reduced-motion and contrast checks across public pages and admin.
11. Verify legal consent and analytics loading with the owner's actual analytics configuration.
12. Test backup recovery on a separate copy before any production restore.
13. Confirm `/api/version` reports `mediaStorage.persistent: true` on Hostinger and verify existing media files were copied to the external folder. New uploads, public serving, admin deletion, image integrity checks and storage diagnostics now use the same path.
14. The admin's Hostinger cron configuration must move any `?secret=` credential for Amazon price or GeoLite2 jobs into the `x-cron-secret` header. Query-string authentication has been removed.

## Motion placement decisions

The site already has an IntersectionObserver reveal layer, editorial hero motion, reading progress, image zoom, product rails and reduced-motion handling. This change adds a restrained stagger to product rail cards.

MotionSites-inspired patterns fit as follows: Clothes Rail / product shelf for homepage merch rails; Outfit Carousel for featured-product rails; Runway Lookbook for journal and campaign pages; Shelf Hero for category landing pages. A full 3D scene, autoplay video or virtual fitting feature is not introduced: verified assets, runtime budget and true fitting functionality are not yet established.

## Security statement

No software change can guarantee that a public website is impossible to hack. This change closes specific gaps found in source review; it is not a penetration test or certification. Security claims require successful automated checks, live configuration verification and controlled external testing.
