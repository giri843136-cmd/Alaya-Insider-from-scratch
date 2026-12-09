# Development changelog

## 2026-12-09 — preservation gate, initial audit

- Inspected the supplied prototype archive and existing Next.js repository; documented architecture differences, blockers and next steps in `docs/ALAYA-2-PRESERVATION-AND-AUDIT-2026-12-09.md`.
- Added a read-only SQLite backup and hashed record comparison utility with fixture tests. It does not connect to or alter production.
- No catalogue, product images, taxonomy, affiliate links, authentication, schema or production deployment changed. Production backup/inventory and redesign remain blocked pending a consistent copy of production data and assets.
