# Deleted products coming back — forensics, root cause, repair

**Date:** 2026-11-27 (IST) · **Branch:** `arena/05a46346-alaya-insider-from-scratch` · **Production deploy:** none made by me.

> **Read this first.** Nothing below is a completion claim. Everything marked
> **Proven** was read in the code or observed in this sandbox, and is quoted with
> its evidence. Everything marked **Hypothesis** is a candidate that I could not
> test against your server. Anything that needs your screen says so explicitly.

---

## 1. The facts your own `/api/version` establishes

You pasted this from `alayainsider.com` (2026-11-27):

```json
"database": { "source": "env", "external": false, "migrated": false, "backend": "sqlite" },
"seed": { "lastRun": { "seeded": false, "reason": "marker-set" } },
"backup": { "configured": false, "bucket": null, "lastRun": null },
"products": 21
```

Three of those fields decide the whole incident:

| Field | Meaning | Why it matters here |
|---|---|---|
| `backend: "sqlite"` | The live catalogue lives in a **SQLite file**. | Supabase is **not** your database. It is only an *optional off-host backup target*, and `backup.configured: false` says that target is not configured either. |
| `external: false` | The database file sits **inside the deployment directory**. | Every deploy replaces that directory. The catalogue, the settings, the admin's edits and the seeding markers all live in that one file, so a deploy replaces all of them at once. |
| `backup.configured: false` | There is **no copy of the database anywhere else**. | When the file is replaced there is nothing to restore from, so the boot code falls back to the only catalogue it can find: the one that ships with the build. |

## 2. Root cause of the resurrection — **Proven** in code

1. **The admin delete was a soft delete and wrote no tombstone.**
   `src/app/api/admin/products/[id]/route.ts` ran
   `UPDATE products SET deleted_at = datetime('now'), status = 'archived'` and nothing else.
   The row stayed in the database; only a flag changed.

2. **The only tombstone the seeder respected was the permanent-purge one.**
   `src/lib/seed-catalogue.ts` read `purged_products`, which is written solely by the
   purge/recycle-bin path (`src/lib/product-purge.ts`). An ordinary delete never
   reached it, so the 20 slugs were still perfectly eligible for re-import.

3. **The guards that stop re-seeding live inside the database that gets replaced.**
   `site_settings.shipped_catalogue_seeded` and `site_settings.demo_seed_completed` are
   rows in the same SQLite file. Replace the file and the guards are gone with it —
   the app cannot tell "first ever boot" from "a deploy just wiped the panel's work".

4. **Boot then does exactly what it is designed to do.**
   `ensureDbReady()` → `seedShippedCatalogue()` sees an empty `products` table with no
   marker and imports `data/seed/catalogue.json`, which is the **committed** copy
   containing all 21 products. `data/seed/catalogue.json` still lists the 20 you deleted,
   because deleting them in the panel never touched that file.

5. **Result:** 21 products reappear, including the 20 you had just removed, and
   `persistentSeedPath()` returns `null` because the database is inside the deploy — so
   even the self-maintaining snapshot that would normally preserve your edits has
   nowhere outside the deployment to live.

**Why "about 20–30 minutes"?** My three merges on 2026-11-27 landed at 09:11, 09:36 and
09:53 UTC = **14:41, 15:06 and 15:23 IST**. Each merge produced a deploy; a deploy
produces a fresh database; a fresh database produces a re-seed. That is the cadence you
observed. — **Hypothesis on the timing only.** I could not see your host's deploy log, so
I am not calling the merge-to-deploy link proven for *your* panel; the code path it
triggers *is* proven.

**No 20–30 minute timer exists in the codebase.** I grepped every `setInterval`/`setTimeout`:
the only long-lived ones are a rate-limit sweep, a daily offsite backup, and a 30-second
UI clock. So the resurrection is not a periodic job — it is a boot after the store was
replaced. This is worth stating plainly because it rules out the "filter the demo rows out"
kind of fix entirely: the rows were never demo rows at that point, they were a fresh re-seed.

## 3. What I changed (small, reversible, no destructive SQL)

| File | Change |
|---|---|
| `src/lib/schema.ts` | New table **`product_deletions(slug, deleted_at, deleted_by)`** — created with `CREATE TABLE IF NOT EXISTS` at boot, so no migration step and no data touched. |
| `src/app/api/admin/products/[id]/route.ts` | The delete now records the slug in `product_deletions` (upsert) in addition to the soft delete. |
| `src/app/api/admin/products/[id]/restore/route.ts` | An explicit restore **removes** that slug's tombstone. |
| `src/app/api/admin/products/bulk-restore/route.ts` | Same, inside the existing transaction. |
| `src/app/api/admin/products/route.ts` | Re-creating a product with a previously deleted slug clears the tombstone — an explicit admin decision always wins. |
| `src/lib/seed-catalogue.ts` | The loader skips slugs from `product_deletions` exactly as it already skipped `purged_products`. |
| `src/app/api/version/route.ts` | Publishes a `warnings[]` array (and a matching `warning`) when the database is **inside** the deployment, naming the consequence and the fix. Your current payload would now say so instead of reporting `warning: null`. |
| `src/lib/__tests__/deleted-products-stay-deleted.guard.test.ts` | Four tests that fail if any of the above regresses. |

**Why this is not a filtering workaround:** the tombstone is written by the same request
that performs the delete, it is lifted by the same request that restores the product, and
it is consulted by the loader at the only moment the loader can do damage. It changes
*what the database knows about a deletion*, not *what the storefront is allowed to show*.

**What this fix cannot do, stated honestly:** the tombstone lives in the same SQLite file
as everything else. If a deploy replaces that file, the tombstone is replaced with it and
the 20 products return. Code alone cannot survive a store that is thrown away; the store
has to stop being thrown away.

## 4. The two changes only you can make (production settings, not code)

1. **Move the database outside the deployment.** In hPanel, set
   `DATABASE_PATH` to a folder *next to* the application root, e.g.
   `/home/uXXXX/domains/alayainsider.com/alaya-data/alaya.db`.
   Then `external` becomes `true`, deploys stop replacing it, `persistentSeedPath()`
   starts working (the catalogue snapshot is rewritten outside the deploy on every
   save), and the panel finally outlives a release.
2. **Configure the off-host backup** (`backup.configured: false` today). The code already
   has the runner (`src/lib/offsite-backup.ts`, daily). With it on, a replaced database can
   be restored instead of re-seeded from the build.

Until (1) or (2) is done, **any** product you add, edit or delete in the panel is at risk
from the next deploy — that is the honest state of the current host, and the new
`warnings[]` field in `/api/version` now says so out loud.

## 5. Acceptance table for the delete-and-stay-deleted requirement

| # | Requirement | Status | Evidence |
|---|---|---|---|
| 1 | Admin delete removes the product from the panel and storefront | **Passed (sandbox)** | `DELETE /api/admin/products/<id>` → 200 `{success:true}`, row `deleted_at` set, `status='archived'` |
| 2 | The deletion is recorded durably enough for the seeder to obey | **Passed (sandbox)** | Tombstone row written on delete, cleared on restore, verified by SQL query |
| 3 | A rebuilt/emptied database does **not** re-import a deleted slug | **Passed (test)** | `deleted-products-stay-deleted.guard.test.ts` "after a deploy wipes the database…" |
| 4 | An explicit restore brings the product back on purpose | **Passed (sandbox)** | restore → 200, row `draft`, tombstone removed |
| 5 | Nothing else in the catalogue was disturbed | **Passed (sandbox)** | Live catalogue count unchanged at 23 during the probe; probe row hard-deleted afterwards |
| 6 | The rest of the catalogue still arrives on a genuinely empty host | **Passed (test)** | Same guard: kept slug present, only tombstoned slugs suppressed |
| 7 | Survives on **alayainsider.com** | **Blocked** | Needs a deploy of this branch, which requires your authorisation; and needs the `DATABASE_PATH` change above for the wipe half |
| 8 | Verified in a real browser (desktop + mobile) | **Blocked** | No usable browser in this sandbox — no `libnspr4`/nss/atk/gbm, installs blocked |
| 9 | Visible in **your** panel as you read this | **Not done** | Nothing is deployed to production; the panel today runs the old code |

## 6. Other results from the wider audit (short form)

| Area | Status | Note |
|---|---|---|
| No in-code 20–30 min catalogue timer | **Passed** | Every `setInterval` enumerated; none touches products |
| Seeding is one-shot once the marker exists | **Passed** | `reason: "marker-set"` in your payload confirms it on the host |
| No `DROP`/`TRUNCATE`/mass `DELETE` in the repair | **Passed** | Only `CREATE TABLE IF NOT EXISTS`, single-row writes, single-row deletes |
| Schema change is additive and auto-applied at boot | **Passed** | `initializeDatabase()` runs on every boot; no manual migration |
| Full test suite | **Passed** | 194 suites, **1,805 passed**, 118 skipped, 1 todo |
| TypeScript / production build | **Passed** | `tsc --noEmit` clean; `npm run build` succeeded |
| Supabase as single source of truth (brief §3) | **Failed — premise does not match the host** | The store is SQLite. Making Supabase authoritative would be a migration, which your brief forbids; the supported path is SQLite outside the deploy + Supabase as the off-host copy |
| Admin authoritative over all manual content | **Partially addressed** | Products now have a deletion record; categories/brands/collections/journal still rely on their own tables being replaced only when the file is replaced — the `DATABASE_PATH` change is what protects them |
| RLS / security posture audit | **Not tested** | No database or host credentials reachable from this sandbox |
| Uploads (`productImageFiles: 110`) | **Not tested** | Files sit inside the deployment too; the same wipe logic applies, unverified |
| Live production checks (search, panel, mobile) | **Blocked** | `alayainsider.com` is unreachable from here |
