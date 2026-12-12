# Development changelog

## 2026-12-09 — preservation gate, initial audit

- Inspected the supplied prototype archive and existing Next.js repository; documented architecture differences, blockers and next steps in `docs/ALAYA-2-PRESERVATION-AND-AUDIT-2026-12-09.md`.
- Added a read-only SQLite backup and hashed record comparison utility with fixture tests. It does not connect to or alter production.
- No catalogue, product images, taxonomy, affiliate links, authentication, schema or production deployment changed. Production backup/inventory and redesign remain blocked pending a consistent copy of production data and assets.

## 2026-12-09 — production preservation foundation (verification only)

- Confirmed the responding production instance reports SQLite with an external database file and persistent media; no host path is exposed, so the file location remains to be confirmed on the host.
- Independently confirmed the private `alaya-backups` bucket is current: 20 dated prefixes, newest `db/2026-12-08T181510-0c7bd94d/` holding one gzip part (2,559,649 B), `catalogue-seed.json` and `manifest.json`. Object metadata only; no bytes downloaded or altered.
- Captured a read-only public observation of production (103 published products, 103 sitemap product URLs, 11 category and 30 brand URLs, `/api/uploads/…` image paths). All 21 slugs from the 2026-11-27 historical production baseline are absent from it; 20 are explained by the authorized dummy cleanup, and Kenhao's absence is unexplained and flagged as a possible loss to be resolved from a snapshot.
- Added offline tooling: asset export/verify (`scripts/export-assets.py`), record baseline with asset reconciliation (`scripts/catalogue-baseline.py`), historical baseline comparison (`scripts/compare-historical-baseline.py`), public observation capture (`scripts/public-observation.py`); backup destinations inside the checkout are now refused. 17 fixture tests pass.
- Wrote `docs/PRODUCTION-PRESERVATION-FOUNDATION-2026-12-09.md`: verified-vs-reported table, exact missing host metadata, backup/export/restore procedures, honest deliverable status, staging plan and next-phase design-integration mapping.
- No production record, asset, bucket object, schema, deployment or configuration changed. Preservation is **not** verified; the gate stays closed until an authorized snapshot is restored and compared.

## 2026-12-09 — restore verification attempt and historical investigation

- Checked every authorized route to the backup bytes: Drive backup folder empty, Dropbox empty, Supabase metadata only (no object download), sandbox egress to the site blocked. Restore, gunzip and PRAGMA checks were therefore **not** performed; preservation remains unverified.
- Added `scripts/verify-backup-restore.py` (manifest → part hashes → concatenate+gunzip → isolated restore → integrity/foreign-key → manifest counts → 21 historical slugs → Kenhao detail → media → public divergence) and `scripts/compare-catalogue-export.py`; 13 new fixture tests, 28 total. Fixed a real defect found by those tests: the archive is one gzip stream split into byte ranges, so per-part gunzip misreported a good backup as corrupt.
- Investigated the 21 historical products without relying on search: 20 were permanently purged by the documented authorized cleanup at 2026-11-27T18:42Z with tombstones; Kenhao's absence remains unexplained at row level, though its four original JPEGs are intact in the build.
- Found a second historical record, the 2026-12-01 admin-panel export (52 products), and established it was effectively replaced: 0 of 52 slugs survive, one product survives under a changed slug, 45 of 47 brands publish nothing, and there are no redirects.
- No production record, asset, bucket object, schema or deployment changed.

## 2026-12-09 — definitive preservation verdict and export procedure

- Generated `docs/PRESERVATION-FINAL-2026-12-09.md` via `scripts/build-preservation-report.py`; the report cannot claim verification without a real restore report and currently states **PRESERVATION NOT VERIFIED** with all seven gates NOT MEASURED.
- Reconciled the 27 Nov public snapshot (21 slugs), the 1 Dec admin export (52 records) and the 9 Dec live catalogue (103 published): the earlier sets share one slug; 2 of 47 exported brands still publish; no redirects exist.
- Proved the Vite prototype is not production data: 24 sequential ids, fictional brands and four fictional retailers, no destination fields, zero overlap with production.
- Recorded the single safe host-side procedure (`VACUUM INTO` + media copy + narrow credential-free record export) and the exact commands that consume it.
- Exit criteria: **NOT PASSED**. No production record, asset, bucket object, schema or deployment changed; redesign remains paused.
