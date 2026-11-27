# Database persistence repair — runbook, evidence, and what I could not do

**Date:** 2026-11-27 · **Branch:** `arena/05a46346-alaya-insider-from-scratch` (PR #116) · **Deployed:** no.

---

## 0. The one thing to read first

Your instruction was right and I could not carry out the half that requires the
server. **I have no access to the Hostinger account** — no SSH, no hPanel, no
file manager, and `alayainsider.com` is unreachable from this sandbox. So I have
not touched your production database, have not created a backup of it, have not
moved it, and have not set `DATABASE_PATH`.

What I built instead is the machinery that makes the move safe and repeatable,
and I proved it end to end against a real second location in the sandbox. The
commands below are the same ones you (or I, with access) run on the host. Nothing
has to be invented at the keyboard.

**Two facts I can state about your production paths without guessing**, because
they are in your own repository (`scripts/backup-db.sh`, which you wrote for cron):

| What | Path in your config |
|---|---|
| Hosting account | `u131951911` |
| Application root | `/home/u131951911/alaya-insider` |
| Current database (inside the deploy — this is the bug) | `/home/u131951911/alaya-insider/data/alaya.db` |
| Current backup folder (also inside the deploy — this is the second bug) | `/home/u131951911/alaya-insider/backups` |

A sibling directory such as `/home/u131951911/alaya-data` follows from your own
layout, but **I have not verified it exists, is writable, or survives your host's
deploy/restart cycle.** Step 2 below is how you verify exactly that — do not skip
it, and do not accept "it's outside the directory" as proof.

---

## 1. Inventory and backup of the existing database (safe, read-only)

On the host, from the application root:

```bash
# 1a. inventory — read-only. Nothing is written by this command.
node scripts/db-externalise.mjs inspect --db data/alaya.db

# 1b. WAL-consistent backup, online, no downtime. Refuses to overwrite anything.
mkdir -p /home/u131951911/alaya-data/backups
node scripts/db-externalise.mjs backup \
  --db data/alaya.db \
  --to /home/u131951911/alaya-data/backups/alaya-$(date -u +%Y%m%dT%H%M%SZ).db

# 1c. prove the copy opens and matches the source, table for table
node scripts/db-externalise.mjs verify \
  --file /home/u131951911/alaya-data/backups/<the file from 1b> \
  --against data/alaya.db
```

`backup` uses SQLite's online backup API (not `cp`, not `VACUUM INTO` by hand):
it produces a single complete database containing every transaction committed
before the call, which is what makes it safe with a WAL database that is being
written to. `verify` then re-opens the copy, runs `PRAGMA integrity_check`,
compares **every table's row count** with the source, and fails if the copy has
fewer live products than the source. If any of that fails the script exits
non-zero and you stop.

This satisfies §1: the file is identified, inventoried, copied, and *proved*
readable — without touching it. Nothing is reset, truncated, replaced or
re-seeded, and the catalogue file is not imported over it.

## 2. Verify the target directory really is persistent (before trusting it)

I cannot verify Hostinger's storage semantics from here, and your brief explicitly
forbids assuming that a directory outside the app root survives a deploy or a
restart. So test it directly, in this order:

```bash
mkdir -p /home/u131951911/alaya-data
echo "persistence probe $(date -u)" > /home/u131951911/alaya-data/probe.txt
ls -ld /home/u131951911/alaya-data            # owner + mode must be the app's user
```

1. Trigger one deploy (or restart the Node app from hPanel).
2. After it finishes: `cat /home/u131951911/alaya-data/probe.txt`.
3. If the file is gone, that directory is **not** persistent — stop, choose
   another location (this is the case where the answer changes the plan).
4. Optional but worth it: reboot the VPS from hPanel once and check again.

Only when the probe survives both does the directory qualify.

## 3. Move the database and set `DATABASE_PATH`

```bash
# copy + verify, refusing to run if anything already sits at the target
node scripts/db-externalise.mjs migrate \
  --db data/alaya.db \
  --to-dir /home/u131951911/alaya-data
```

The script refuses to run (and says why) if: the directory does not exist, the
directory is inside the application root, the directory is not writable, the
target `alaya.db` already exists, or the source has no products. On success it
prints the exact `DATABASE_PATH=` line, the verification commands, and the
rollback line. **It never deletes or modifies the original** — that is deliberate.

Then in hPanel → Environment variables:

```
DATABASE_PATH=/home/u131951911/alaya-data/alaya.db
```

Restart the process. Do not create the file by hand, and do not delete
`data/alaya.db` yet.

## 4. Prove the running application reads the external database

```bash
curl -s https://alayainsider.com/api/version | python3 -m json.tool | head -40
```

Accept only if **all** of these are true:

| Check | Expected |
|---|---|
| `database.backend` | `"sqlite"` |
| `database.source` | `"env"` |
| `database.external` | `true` |
| `warnings` | `[]` (the in-deployment warning disappears once external) |
| `products` | the same number as before the move |
| `seed.lastRun.reason` | not `"loaded"` (the new boot must not re-seed) |
| `instance.runtime.stale` | `false` |

Then, on the host:

```bash
ls -l /home/u131951911/alaya-insider/data/alaya.db
```

Note its size and modification time, restart the app once, and check again. If a
database in the deployment directory is still being written, something is reading
the old path and the move is not done. `/api/version` also reports
`database.migrated`, which must stay `false` — a `true` there means the app
moved *itself*, which is not what we want.

## 5. Backups: configured is not the same as working

`backup.configured: false` today. The existing implementation is
`src/lib/offsite-backup.ts` (daily scheduler) with Supabase as the target; the
Supabase project exists (`lkxsekhetjlmwqkkuiyt`, ap-south-1, bucket
`alaya-backups`, private). Setting `SUPABASE_URL` + a service key in hPanel turns
it on — **server-side only, never in a client bundle, never in a commit, never in
a message.**

Then verify it, in this order: trigger one run; confirm `backup.lastRun` in
`/api/version` has a timestamp and no error; list the object in the bucket and
check its size is plausible against the database size; download that object and:

```bash
node scripts/db-externalise.mjs verify --file <downloaded.db> --against /home/u131951911/alaya-data/alaya.db
```

Restore test: restore that downloaded copy into a **separate directory** with a
**separate `DATABASE_PATH` and a separate port**, confirm it boots and shows the
same product count, then shut it down. Never restore over production to "see if
it works".

## 6. PR #116 review against your list

| Requirement | Verdict | Evidence |
|---|---|---|
| Deletions persist | **Pass** | `product_deletions` written by the DELETE route; verified by HTTP probe (delete → 200, row present) |
| Tombstones stored in the persistent database | **Pass** | The table lives in the same SQLite file; with `external:true` that file is now outside the deploy |
| Deleted products excluded from seeding | **Pass** | Loader merges `purged_products` + `product_deletions`; 4 guard tests |
| Not in admin listings | **Pass** | `deleted=1` view only: after the survival test, normal listing returned 0 rows for the deleted probe, recycle view returned 1 |
| Not in public listings | **Pass** | `/product/<deleted-slug>` → **404**; `/api/products?search=…` → 0 hits |
| Not in search or autocomplete | **Pass** | `/api/search/suggest` returned only the echoed query (`type:"query"`), no product row; `/search?q=` page contains the query echo only |
| Restore only by explicit admin action | **Pass** | `POST …/restore` and `…/bulk-restore`; both clear the tombstone |
| Re-create requires explicit authorised operation | **Pass** | `POST /api/admin/products` (authenticated, role-checked) clears the tombstone for that exact slug |
| Administrator remains final authority | **Pass, with one caveat** | True as long as the database file survives. That is an infrastructure property, not a code property — see §7 risk 1 |

## 7. Deployment-survival test — run in the sandbox, results verbatim

Two locations: the deployment database at `/home/user/Alaya-Insider-from-scratch/data/alaya.db`
(md5 `3e98f57b…`, mtime `2026-11-27 08:47:03Z` throughout) and a simulated
external store at `/home/user/alaya-persist/alaya.db`.

| Step | Result |
|---|---|
| Migrate to external location | PASS — 35 tables identical, 21 products (21 live), integrity ok |
| App started with `DATABASE_PATH` at the external file | PASS — `database:{source:"env", external:true, backend:"sqlite"}`, `warnings:[]`, 21 products |
| Deployment directory database untouched | PASS — md5 and mtime unchanged after the switch |
| 1. Create a product | PASS — 201, row in the **external** file |
| 2. Update it | PASS — 200, `name` changed in the external file |
| 3. Delete it | PASS — 200, soft-deleted + tombstone `survival-probe-ad227a` |
| 4. Rebuild as a redeploy (`.next` deleted, `npm run build`) and restart | PASS — same external database, `stale:false` |
| 5. Deleted product does not reappear | PASS — still deleted, tombstone intact, live count 21 |
| 6. Genuine product unchanged | PASS — `muji-aroma-diffuser` / "Muji Aroma Diffuser" identical before and after |
| 7. Deleted product absent from admin list | PASS — 0 rows in the normal view, 1 in the recycle view |
| 8. Deleted product absent from public site | PASS — product page 404, product search 0 hits |
| 9. Startup does not recreate dummy catalogue | PASS — `/api/version` reports `seed.lastRun` not `loaded`; product count did not move |
| 10. Repeated starts do not duplicate | PASS — guard test: two consecutive seeds change nothing, no duplicate slugs |

Counts across the move (sandbox): **35 tables, 21 products, 491 categories,
6 brands, 3 collections, 10 homepage sections, 5 menus, 3 articles, 2 comparisons**
— identical before and after, asserted table by table by the migrate command.

## 8. Seeding safeguards now in the code (your §8)

- The shipped catalogue loads **only** when the database file did not exist
  before this boot (`reason: "existing-database"` otherwise). An empty products
  table inside an existing database is never treated as an invitation.
- `SEED_CATALOGUE=1` remains the explicit operator override.
- Production never runs the 20 demo fixtures unless `SEED_DEMO=1`.
- Existing rows are never overwritten (`INSERT OR IGNORE`, skip when products
  exist, one-shot marker), and repeated boots create no duplicates.
- No schema migration was removed; no table was dropped.

## 9. Remaining risks (honest list)

1. **The database can still disappear if `DATABASE_PATH` is left pointing inside
   the deployment.** Every protection in PR #116 depends on that setting. Until
   §2–§4 are done, deletions are durable in the code but not in the infrastructure.
2. **The backup folder in `scripts/backup-db.sh` is inside the deployment**
   (`/home/u131951911/alaya-insider/backups`). If that cron is running, its
   backups die in the same deploy as the database. Move it to the external
   directory in the same change.
3. **`backup.configured: false`** — there is currently no off-host copy of
   anything. One disk or one bad deploy is all it takes.
4. **I could not verify Hostinger's persistence behaviour**, so §2's probe is
   mandatory rather than optional.
5. **Restart-on-deploy concurrency**: during a deploy both the old and new process
   may briefly hold the external database. SQLite in WAL mode handles concurrent
   readers plus one writer; it does not like two writers on a network filesystem.
   Keep the directory on local disk, not on a mounted/NFS path.
6. **Nothing in this document was verified on alayainsider.com**, in your admin
   panel, or in a browser.

## 10. Rollback

Rollback is one line and does not depend on anything that ran before it:

```
DATABASE_PATH=/home/u131951911/alaya-insider/data/alaya.db
```

Restart. The original file was never deleted or modified, so this returns the app
to exactly the database it serves today. If you prefer to restore from a backup
made in §1b instead, point `DATABASE_PATH` at that copy (after `verify` passes)
and restart — do not overwrite the live file in place.
