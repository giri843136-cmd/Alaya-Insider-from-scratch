# ALAYA Insider 2.0 — initial audit and preservation gate

Status: **partial audit, not release approval**. Branch: `arena/cc60ef82-alaya-insider-from-scratch`, base `02fa644aa1c3e3f5372e3edc1c37949ee64f0099`. No production deployment or migration was performed.

## Update 2026-12-09

The definitive, machine-generated status is `docs/PRESERVATION-FINAL-2026-12-09.md` (`scripts/build-preservation-report.py`), with the supporting investigation in `docs/PRESERVATION-RESTORE-VERIFICATION-2026-12-09.md`. Both supersede the preservation details below where they differ. Preservation remains **NOT VERIFIED**: seven explicit gates, none measurable until the database or the December 8 archive is supplied.

## Design reference

The supplied Drive archive `agon-agent_1-f2426965.zip` is a Vite/React prototype, not this Next.js application. Its homepage uses an asymmetric editorial hero, warm ivory, dark ink and gold/green accents, image-led collections, and a search box. Its `src/data.ts` contains sample products and departments; its own preservation report explicitly says no production database is connected and links are demonstrations. Do not import its sample catalogue, images, taxonomy or claims into production. Translate the presentation against existing database-backed components after the production preservation gate is satisfied. Screenshot-level and mobile fidelity have not yet been verified.

## Repository findings

- `package.json`: Next.js 16.5.0, React 19, not the historical Next 14. README architecture section is out of date.
- App Router public pages include homepage, search, products, categories, collections, product details, saved and comparison; `/admin` and many API routes exist. Existence is not proof of full end-to-end functionality.
- SQLite via `better-sqlite3` is default; `src/lib/db-path.ts` resolves a persistent location and refuses certain failed recovery scenarios. PostgreSQL is an opt-in compatibility layer (`src/lib/db.ts`). `src/lib/schema.ts` contains products, category hierarchy, product images, and legacy/global/India affiliate fields, rather than the requested normalized product/offer design. Do not migrate without backup, mapping, validation and rollback.
- Admin authentication/roles are implemented in `src/lib/auth.ts`, routes under `src/app/api/auth`, and admin endpoints; upload validation and media/storage helpers exist. The full security posture has not been audited.
- Search uses `src/app/api/search` and search-index/fuzzy helpers; existing saved/compare functionality includes browser-side helpers. No complete multimodal pipeline has been verified. Admin imports and affiliate redirect/tracking code exist; exact source coverage and live operation need assessment.
- A Cuelinks ownership verification meta tag is present; no Cuelinks API adapter was identified by repository text search. Current official API contract and credentials have not been verified. Do not infer endpoints.
- SEO routes and helpers include sitemap, robots, metadata and structured data. Hosting documentation points to Hostinger, but current production configuration has not been independently verified.
- `data/alaya.db` and production uploads are not present in this checkout. `data/seed/catalogue.json` is a repository seed and is **not** a production inventory. The prototype's counts are not production counts. Backups and baseline of the live catalogue/assets remain blocked until a consistent production copy or appropriately authorized backup is available. No production changes were made.

## Preservation gate

Use the platform's verified backup procedure (`docs/OFFSITE-BACKUP.md`, `docs/DB-PERSISTENCE-RUNBOOK-2026-11-27.md`) and confirm actual backend/location before proceeding. Never assume local seed is production. For a SQLite database, the new offline tool can create a consistent SQLite backup and a hashed row manifest:

```sh
python3 scripts/catalogue-preservation.py backup /private/path/alaya.db /private/backups/alaya-before.db
python3 scripts/catalogue-preservation.py snapshot /private/backups/alaya-before.db /private/backups/before.json
# On a separate validated post-change backup:
python3 scripts/catalogue-preservation.py snapshot /private/backups/alaya-after.db /private/backups/after.json
python3 scripts/catalogue-preservation.py compare /private/backups/before.json /private/backups/after.json
```

Outputs are private: backups contain all database data; manifests contain IDs and hashes. Do not commit or publish them. The command does not overwrite existing files, uses SQLite's backup API and integrity check, and opens source read-only. The compare exits 1 for any added, removed, changed or missing tracked rows/tables or schema changes, and 2 for errors. Review intentional changes explicitly; complete-row hashes also flag legitimate changing counters/timestamps. Manifests deliberately omit raw links, paths and product data, so detailed diagnosis needs secure access to the backup. Hashes are not encryption and can leak information through guessing.

Tracked tables: products, categories, brands, product_images, affiliate_links. This is **not a complete production inventory**: additional relationship/offer tables, media files, image bytes, SEO pages/settings, database-independent assets and Postgres need their own backup and comparison. Missing tables fail comparison, including if missing in both snapshots; investigate schema differences rather than treating them as preserved. Archive uploads and public assets separately with a verified cryptographic file manifest and test a restore in isolation. Compare counts, IDs, hierarchy, links, paths, SEO URLs, and full file hashes before accepting the redesign. Do not run against the live DB without an operator-approved procedure and secure storage. For Postgres use its consistent native backup tooling instead; this utility is SQLite-only.

## Next work / release conditions

1. Obtain a secure, consistent production backup plus approved representative asset export; establish baseline and restore test. Do not paste secrets into chat.
2. Audit remaining schema, integrations, production deployment, auth and runtime state. Extend preservation coverage to all relevant tables and asset files.
3. Adapt design to existing dynamic homepage/navigation/cards and existing taxonomy; no replacement images or demo data. Test mobile and desktop against the reference.
4. Design additive offers/feed schema and migration/rollback, then build secure imports and review flows. Implement provider-independent visual search only with approved product images, verified providers and explicit operational budgets.
5. End-to-end and staging acceptance, compare preservation reports, verify affiliates and obtain production approval. No production deployment until these gates pass.

## Actual checks in this phase

- Python preservation utility: 4 fixture tests passed (backup, no overwrite, changed/deleted rows, absent table/source).
- TypeScript `npx tsc --noEmit`: passed.
- Three focused Jest suites: 29 tests passed (search normalization, upload validation, Amazon destinations).
- Development preview with isolated `.tmp/preview.db`: homepage and search returned HTTP 200. This is not a production-data or visual acceptance test.
- Full build, full test suite, browser/mobile QA, production baseline, live affiliate/AI tests and staging release: not performed.

## Update 2026-12-09 (2) — design refinement implemented

The "Premium Editorial Commerce" refinement is implemented in the existing Next.js app and
verified in an isolated preview: 220 internal routes crawled with zero failures, build and
typecheck clean, 2833 tests passing. Full record, evidence and the exact deploy blocker are in
`docs/DESIGN-REFINEMENT-2026-12-09.md`. This is **not deployed**: the production host deploys by
pushing `main`, which is forbidden from this branch, and the preservation gate remains
NOT VERIFIED (0 of 7 gates measured).

## Update 2026-12-09 (3) — discovery by image implemented

Workstream 5 is implemented and verified end-to-end against the real catalogue in an
isolated preview: upload a photo → the correct published product → PDP → retailer offer →
302 to the affiliate destination. Full record in `docs/DISCOVERY-2026-12-09.md`.

Two things there deserve your attention specifically:

1. **There is no AI key, and I did not pretend otherwise.** The feature runs on a local
   word/colour descriptor that says so in every response and in the UI. Real
   `gemini-embedding-2` activates from `/admin/discovery` once a key exists; the cache
   self-invalidates because the model name is part of the key.
2. **The repository's "no field reaches a model" security invariant no longer held**, and
   I replaced it with a stronger one rather than renaming `gemini` to dodge the check.
   `src/lib/discovery/prompt-fence.ts` is the single boundary, and the guard now fails the
   build if any other module reaches a model.

Still not deployed; still not preservation-verified (0 of 7 gates).
