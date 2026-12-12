# ALAYA INSIDER — production data recovery and deployment repair

**Status: NOT STARTED against production.** Nothing in this document has been
executed on the host. Every step below is a procedure for the owner to perform
(or authorise), with the verification that must follow it. Where a fact is not
yet known, it says so instead of guessing.

Date: 2026-11-27 · Live build: `2642d48d098f2ccee71ec9ca3a43272e80476a68`

---

## 0. What is true right now (measured, not assumed)

| Fact | Value | Source |
|---|---|---|
| Site serving | HTTP 200 on `/`, `/products`, product pages | public fetch, 13:19–13:24Z |
| Serving build | `2642d48…`, `stale:false`, process started 13:19:03Z | `/api/version` |
| Products | 21 (20 seed dummies + 1 genuine) | `/api/version`, `/api/products` |
| Where the database lives | `source:"env"`, **`external:false`** | `/api/version` |
| Off-site backup | `backup.configured:false`, `lastRun:null` | `/api/version` |
| Objects in `alaya-backups` | **0** | Supabase `storage.objects` |
| Files in the Drive backup folder | **0** | Drive API |
| Deploy type | **Archive** app (log: `==> Restoring previous source`) | Hostinger deploy log |

**The single most dangerous fact:** `external:false` means `DATABASE_PATH` is
set but resolves **inside the deployment directory**. Hostinger builds each
deploy into a new `hbuilds/versions/{build-id}` and re-points `current`;
older versions are deleted. So **the next successful deployment deletes the
database**, and the boot loader refills it from the shipped seed — which is how
the 20 deleted dummies returned. No deployment may happen until this runbook's
Priority 2 gate is signed off.

---

## PRIORITY 1 — Protect the existing SQLite database

### 1.1 Gather the four facts (read-only, ~3 minutes, no changes)

1. **Database path.** hPanel → *your website* → **Environment variables** →
   find `DATABASE_PATH`. Copy the value into a note. **Do not change it.**
2. **Journal mode and WAL presence.** hPanel → **File Manager** → open the
   directory that holds `alaya.db`. Note the **exact file list**
   (`alaya.db`, `alaya.db-wal`, `alaya.db-shm`) and each **size** and
   **modified** time.
   - a `-wal` file present ⇒ the database is in WAL mode (expected: the app
     writes with better-sqlite3 defaults).
   - a `-wal` file whose *modified* time is recent ⇒ writes are still being
     checkpointed, i.e. **the database is live**.
3. **Are writes continuing?** Yes, by design: the boot path writes
   (`content.latestWrite` advanced 12:59:27 → 13:19:03 across the last restart)
   and every admin save, click and analytics event writes too. Treat it as live.
4. **Snapshot mechanism available?** While logged into the admin, open
   `https://alayainsider.com/api/admin/snapshots` in the browser.
   - `configured: true` ⇒ the app can take a **`VACUUM INTO`** snapshot
     (a consistent online copy) — use 1.2A. This is the preferred method.
   - `configured: false`, `reason: "UNSET"` ⇒ `SNAPSHOT_DIR` is not set and the
     app cannot snapshot (it is deliberately mandatory). Use 1.2B.

> Why the app's own mechanism is preferred: `VACUUM INTO` reads the live
> database through SQLite itself, so the copy is consistent by construction and
> is a **single file** with no WAL to pair up.

### 1.2A Preferred — in-app `VACUUM INTO` (no downtime)

1. In the admin, open `https://alayainsider.com/api/admin/snapshots` with
   **POST** (a browser POST bookmarklet, or the admin panel's own snapshot
   button if it exposes one).
2. Expect `201` with `{ ok: true, file: "alaya-20261127T…Z.db", size, integrity: "ok", kept }`.
3. File Manager → the `SNAPSHOT_DIR` directory → download that one file.
4. Continue at 1.3.

### 1.2B Fallback — freeze window (only if `SNAPSHOT_DIR` is unset)

This is the only safe way to take a **pair** of files: `alaya.db` alone is
incomplete while a WAL exists, and two downloads taken minutes apart can
represent two different states.

1. hPanel → the Node.js app → **Stop**. From this instant the app performs no
   writes. (Stop is not a deploy: nothing is rebuilt, nothing is replaced.)
2. File Manager → the database directory → download **all three** files into ONE
   local folder named `alaya-backup-YYYYMMDD-HHMM`:
   `alaya.db`, `alaya.db-wal`, `alaya.db-shm` (skip only those that do not exist).
   Do not rename them.
3. hPanel → **Start**. The same build `2642d48` resumes; the site returns.
4. Continue at 1.3.

**Why this is sound:** with the process stopped the three files are frozen and
mutually consistent as of the stop. SQLite replays the WAL on open and ignores
incomplete (uncommitted) frames, so the set is recoverable. **What would NOT be
sound:** downloading `alaya.db` alone while writes continue, or downloading the
pair minutes apart while the app runs.

### 1.3 Verify the copy (performed here, on the downloaded files)

```
node scripts/verify-db-backup.mjs --dir <folder> --live https://alayainsider.com \
     --json reports/alaya-backup-verify.json
```

Every one of these must be `PASS` before anything else happens:

- `integrity_check` = `ok`, `foreign_key_check` = 0 violations
- table-by-table counts (full list in the manifest)
- product **ids and slugs**, unique, complete
- the **genuine product** `kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a`
- **soft-deleted** rows + `product_deletions` + `purged_products` tombstones
- administrator-managed tables (`site_settings`, `users`, `brands`,
  `categories`, `articles`, `collections`, `hero_slides`, `menus`, …)
- settings keys (keys only — values are never printed) and relationship orphans
- **canonical sha256** of the folded single-file copy
- **restore test**: a second, independent copy is opened from a different
  directory and queried
- **`--live` agreement**: the snapshot's slug set matches the running site — the
  only check that catches a consistent-but-stale copy

The script folds the WAL into one canonical file, writes the manifest, and
**never modifies the input files** (proved by test 2 of the guard suite).

### 1.4 Keep the original untouched

The verifier opens the inputs read-only and writes only to its own temporary
copy. The production database is not opened, migrated, recreated, seeded or
written to by anything in this runbook.

---

## PRIORITY 2 — Protect the backup off-host (gate for everything else)

1. Upload to the Drive folder **“Alaya production database backups”**
   (`1wVSKcAiY0BhKuxZ_UUpUpQlebS0WHIq0`):
   - the canonical `<alaya>.db` (single file, WAL folded),
   - the verification manifest JSON,
   - and — for completeness — the original `alaya.db` / `-wal` / `-shm` set, in a
     subfolder, unchanged.
2. **Independently recoverable** means: download the uploaded canonical file back
   out of Drive, and run the verifier on **that** download. It must pass again,
   and the sha256 must match the manifest. Only then is the gate open.

Until this is done, **no deployment, no env-var save, no `DATABASE_PATH` change**.

---

## PRIORITY 3 — Fix the deployment

### The cause, established from the host's own log and Hostinger's documentation

The app is an **archive** deployment. On redeploy Hostinger runs
`==> Restoring previous source`: for archive apps, “Use previous files”
rebuilds from **`hbuilds/last-source`**, the source of the last successful
deployment. That restored tree has no `.git` (the repository's `.git` is 250 MB;
nobody ships it in an upload), so the postbuild marker could not date the build:

```
✓ Compiled successfully
[build-marker] FATAL: cannot determine HEAD
ERROR: Failed to build the application
```

Two consequences: a correct Next build was discarded, and — because Hostinger
applies environment-variable changes **through a successful publish** — the
Supabase variables never took effect (`backup.configured:false` ever since).

### The requirement kept intact

Production builds must carry a genuine, verifiable commit identity.
**`ALLOW_UNDATED_BUILD=1` is not used** — verified in this workspace that it
would eagerly mask a tampered tree by stamping `sha:null`.

### Option A (recommended) — deploy from Git instead of an uploaded snapshot

hPanel → website → **Deployments** → connect **GitHub** (the Hostinger GitHub
App) → repository `giri843136-cmd/Alaya-Insider-from-scratch` → branch
**`arena/05a46346-alaya-insider-from-scratch`** (the fixes live there; **do not
merge to `main`**) → Node 22, build `npm run build`.

Hostinger then “pulls the code at the pushed commit”; the `last-source` path
disappears and the identity comes from the repository itself. Verify after the
build: `/api/version` must show the sha you pushed.

*If* that build fails with `cannot determine HEAD`, their build tree has no
`.git` either — switch to Option B (nothing is lost: a failed build does not
change `current`).

### Option B (proven here) — upload an archive that carries its own identity

```
node scripts/make-deploy-archive.mjs --out alaya-deploy.tar.gz
```

It refuses a dirty tree, bakes `.build-identity.json` (commit, branch, commit
date, and every tracked file with size + sha256), re-verifies it through the same
reader the build uses, and packs tracked files only — no `data/*.db`, no
`node_modules`, no `.next`, no `.git`.

**Evidence produced in this workspace against the real repository:**

```
commit         7c3c10b4864092cb6112419b2507593bfa0e0441
identity       verified over 1822 file(s)
archive        245.7 MiB, sha256 5b51c3748c051a35300909431a58adc5eaf1b418d51608d3cb46ea8ef8b692fd
```

Extracted **without `.git`** and built exactly as the host does:

```
[build-marker] wrote .next/build-marker.json
  (sha=7c3c10b…, via baked-identity, tree verified over 1822 files)   → exit 0
```

Then one source file was edited after the bake:

```
[build-marker] FATAL: cannot determine HEAD (… source tree no longer matches
  .build-identity.json: 1 file(s) differ — src/lib/db-path.ts (changed) …)   → exit 1
```

A 245.7 MiB upload may be impractical from a phone. That is the reason Option A
is preferred; Option B remains the proven fallback.

### Ordering gate

The deployment in this priority **deletes the in-deploy database**. It may only
run after Priority 2 is signed off **and** the external database exists
(Priority 5, step 5.1). The safe combined order is:

**1 → 2 → 5.1 (upload DB to external path) → 3 (one deploy) → 5.2 (env save) →
4 (Supabase env + backup) → 6 (verify).**

---

## PRIORITY 4 — Restore the off-site backup (Supabase)

The authentication fix is in `ca85ca2`: a new-format `sb_secret_…` key is sent
as **`apikey` only** (never as `Bearer`); a legacy `eyJ…` service-role JWT still
gets `apikey` + `Bearer`. Five call sites, pinned by 5 guard tests. Bucket and
backup format unchanged.

After the deployment in Priority 3 succeeds, the env vars still need to be
**saved** (a save is what applies them):

1. hPanel → **Environment variables** → `SUPABASE_URL`, `SUPABASE_SECRET_KEY` →
   **Save** (this triggers a redeploy; by now the build works and the database
   is external, so it is safe).
2. Confirm `GET /api/version` → `backup.configured: true`, `bucket: "alaya-backups"`.
3. Admin → `POST /api/admin/backup` → expect `200 {ok:true, …}`.
4. Verify in Supabase: `select * from storage.objects where bucket_id='alaya-backups'`
   → the day's objects, `manifest.json` written **last** (its presence means the
   upload completed), each part with a `sha256`.
5. Download the object back and verify: manifest → per-part sha256 → reassemble →
   `integrity_check`. **A backup that has not been restored is not yet a backup.**

---

## PRIORITY 5 — Externalise the database (only after 1–2 pass)

Hostinger's layout is `~/domains/{domain}/hbuilds/versions/{id}/nodejs`, so the
“directory next to the deployment” default is still *inside* `hbuilds`. The
external path must therefore be an absolute one outside it.

1. **Before any deploy:** File Manager → create `/home/u131951911/alaya-data/`
   → upload the **verified canonical** `alaya.db` there.
2. hPanel → Environment variables → `DATABASE_PATH` =
   `/home/u131951911/alaya-data/alaya.db` → **Save** (redeploy).
3. Verify: `/api/version` → `database: { source:"env", external:true }`; products
   21; `content.fingerprint` matches the pre-change baseline; the genuine product
   page returns 200; admin login works and **one** deliberate edit persists
   across a restart.
4. Rollback (any time): set `DATABASE_PATH` back to the old value and restart.

---

## PRIORITY 6 — Complete PR #116 (deleted products cannot return)

Code paths verified in this workspace:

- `src/lib/seed-catalogue.ts` skips slugs found in **`purged_products`** *and*
  **`product_deletions`** when loading the shipped catalogue.
- `src/lib/import-apply.ts` never lets an import resurrect it under a
  *different* URL. **Amended 2026-11-30:** a row naming a product that is still
  in the bin now RESTORES that row (same id, same URL) and says so; a purged
  slug is re-created under the same URL with its record cleared. The owner hit
  the old blanket refusal as 51 dead rows after deleting his own import.
- An explicit Restore in the panel (or a deliberate re-create) clears the
  tombstone — authority stays with the administrator in both directions.
- Guard suites: `deleted-products-stay-deleted`, `import-respects-deletions`,
  `purge-semantics`, `purge-rulings` — all green.

**The honest boundary:** a tombstone lives *in the database*. If a deploy
replaces the database, nothing can remember the deletion — that is exactly the
resurrection the owner saw. So “cannot return after **deployments**” is delivered
by Priority 5 (persistent database), not by the tombstone table alone. Restarts
and imports are covered by code; deploys are covered by persistence.

---

## What has already been done here (and what has not)

**Done, in this workspace, on branch `arena/05a46346-alaya-insider-from-scratch`:**

- `scripts/verify-db-backup.mjs` — the verifier above, with 6 guard tests
  (good set passes; inputs untouched; wiped page fails integrity; missing
  genuine product fails; `--live` passes on a match and **fails on a stale copy**).
- `scripts/make-deploy-archive.mjs` + `scripts/lib/source-identity.mjs` — the
  verified-identity archive, with 9 guard tests; `next.config.mjs` and
  `scripts/write-build-marker.mjs` consume the same resolver, so the compiled
  `BUILD_SHA` and the postbuild marker cannot disagree.
- Supabase key-format fix (`ca85ca2`), 5 tests.
- Full suite at the last commit: **1839 passed, 118 skipped, 1 todo, 0 failed**.

**Not done, and not claimed:** nothing has been deployed, merged, seeded,
migrated or written to production. The database has not been exported yet
because only the owner can stop/download the files or run an admin snapshot.
