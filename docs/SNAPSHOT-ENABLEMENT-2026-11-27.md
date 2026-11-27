# Enabling production SQLite snapshots — findings and the one blocker

Date: 2026-11-27 · Live build `2642d48…` · `GET /api/admin/snapshots` →
`{"configured":false,"reason":"UNSET"}`

---

## TASK 1 — How the deployed snapshot mechanism actually works

Read from the deployed commit `2642d48` (`src/lib/snapshot.ts`,
`src/lib/snapshot-policy.ts`, `src/app/api/admin/snapshots/route.ts`,
`src/app/api/cron/snapshot/route.ts`).

| Question | Answer (from the code) |
|---|---|
| How is `SNAPSHOT_DIR` resolved? | `path.resolve(process.env.SNAPSHOT_DIR)` — a raw absolute path, no default, no fallback. Read **per request**, not cached. |
| Must the directory exist? | **No.** `checkSnapshotDir()` only resolves the string and tests containment; it never stats the directory. `runSnapshot()` then calls `fs.mkdirSync(dir, { recursive: true })`, so the app creates the last missing segment (and any missing parents) itself — provided the *parent* is writable by the Node user. |
| Can the app create it? | Yes — `mkdirSync(..., { recursive: true })`. Note: `mkdirSync` is **not** wrapped in a try/catch, so an `EACCES` propagates and the route answers **500 with no reason**. Creating the directory first in File Manager removes that failure mode. |
| Must it be writable by the Node process? | Yes — for `mkdirSync`, `VACUUM INTO '…'`, the integrity re-open and the retention `unlink`. |
| Is `DATABASE_PATH` used as the source? | Yes — `runSnapshotUnderPolicy()` passes `dbPath: path.resolve(env.DATABASE_PATH \|\| './data/alaya.db')`. In production `DATABASE_PATH` is set (`database.source:"env"`), so **the snapshot reads the right file without changing `DATABASE_PATH`**. |
| How does `VACUUM INTO` produce the copy? | `db.exec("VACUUM INTO '<target>'")` on the live database. SQLite runs it inside a read transaction and writes a brand-new database file; the source is never modified. |
| Does it include all committed transactions? | **Yes.** The read transaction sees the database as of a single instant, including frames committed to the WAL but not yet checkpointed. Uncommitted work is, by definition, not included — which is correct. |
| How is integrity verified? | The copy is re-opened `readonly` and `PRAGMA integrity_check` must return `ok`. Anything else is **fatal**: the file is deleted (`fs.rmSync`) so a corrupt copy can never masquerade as a backup, and the result is `{ok:false, error}`. |
| How does retention work? | Files matching `/^alaya-\d{8}T\d{6}Z\.db$/` are listed, sorted by name (= by UTC timestamp), and everything beyond `SNAPSHOT_KEEP` (default 7, floored at 1, parsed from the env var) is deleted oldest-first. **The file just written is never deleted.** |
| How does an administrator retrieve a snapshot? | **There is no download endpoint anywhere in the app** (verified: no route reads `SNAPSHOT_DIR` except the two triggers and the listing). `GET /api/admin/snapshots` lists `file`, `size` (bytes), `mtime` (UTC ISO), `exposed` and `resolvedPath` for an authenticated admin only. The file itself is retrieved with hPanel **File Manager**. |
| What triggers a snapshot? | (a) `POST /api/admin/snapshots` — admin session; (b) `POST`/`GET /api/cron/snapshot` — requires header `x-cron-secret: $CRON_SECRET` (alias `x-api-key`); fails closed (401) when `CRON_SECRET` is unset or mismatched. |
| Does anything run unattended? | Yes: `maybeRunSnapshot()` is attached to the analytics/clicks write path and runs **at most once per day**, marker-guarded in `click_maintenance` (`snapshot_daily`). Unset `SNAPSHOT_DIR` is a quiet no-op (`reason:'disabled'`), never an error. So once enabled, expect one automatic snapshot per day plus any manual ones. |
| Path policy | `checkSnapshotDir()` refuses `UNSET`, anything inside the app root (`INSIDE_APP_ROOT`), and anything inside `<appRoot>/public` (`INSIDE_PUBLIC`). Refusals are `409` on both triggers, and the listing reports `exposed:true` for anything that resolves into `public/` or the app root. `path.resolve` does **not** dereference symlinks — a symlinked directory is judged by its lexical path. |

---

## TASK 2 — Is `/home/u131951911/alaya-data/snapshots` acceptable?

| Requirement | Verdict | Basis |
|---|---|---|
| Outside the deployment directory | **Yes, on the documented layout** | Hostinger: server apps live at `~/domains/{domain}/hbuilds/current/nodejs`; `hbuilds/` is replaced on each deploy. `/home/u131951911/alaya-data/…` is outside it. **Confirmed at runtime** by the endpoint itself: the first `GET` after configuring reports `configured:true` (accepted) or `reason:"INSIDE_APP_ROOT"` (refused). |
| On persistent storage | **Architecturally yes, not measurable without a deploy** | The account home outside `hbuilds/` and `public_html` is not touched by deployments (Hostinger docs, "File Structure"). A deploy is the only true test, and we are not deploying. Treat this as reasoned, not proven. |
| Writable by the production app | **Not yet proven** | Only the Node user can prove it. Two mitigations: create the directory yourself in File Manager (so `mkdirSync` has nothing to create), and the first `POST` returns `201` (works) or `500` (cannot write). Both are safe: a failure writes nothing and touches no database. |
| Accessible after a restart | Yes | The path is a constant; env persists across Stop/Start. |
| Preserved across a deployment | Yes if outside `hbuilds/` | Same basis as persistence. `DATABASE_PATH` is unaffected by any of this. |

**No alternative is better.** A path inside the deploy would be refused by the
policy anyway — correctly. `/home/u131951911/alaya-data/snapshots` also sits
beside the directory intended for the externalised database
(`/home/u131951911/alaya-data/alaya.db`), so database and snapshots end up on
the same volume with the same ownership.

---

## TASK 3 — The blocker: hPanel env save cannot be used today

Hostinger's own documentation (Environment Variables, updated 2026-07-22):

> Saving **redeploys the application** so the new values take effect in both
> build and runtime.

And for this app a redeploy is exactly what fails: it is an **archive** app, so
the rebuild restores `hbuilds/last-source` (no `.git`) and the postbuild marker
refuses the build. Production evidence that a *failed* redeploy does not apply
env vars: `backup.configured` has been `false` on every measurement
(13:19Z, 13:22Z, 13:47Z) since the Supabase variables were added.

**So: `SNAPSHOT_DIR` cannot be applied through the hPanel save without a
successful build — and applying it that way would trigger a deployment, which is
forbidden before a verified backup.** That is a genuine deadlock, not a
preference.

### The one non-deploy way that actually works (proven here)

`next start` loads env files from the app directory at start-up. Verified in
this workspace against the installed Next 16.3.2:

```
$ printf 'HOSTNAME=dotenv-probe-4731\n' > .env.local
$ env -u HOSTNAME npx next start -p 3459
$ curl /api/version   →  "servedBy":"dotenv-probe-4731"
```

and precedence (a host-injected variable is never overridden):

```
$ printf 'HOSTNAME=from-dotenv-file\n' > .env.local
$ HOSTNAME=from-real-env npx next start -p 3460
$ curl /api/version   →  "servedBy":"from-real-env"
```

So a **restart alone** applies it. Procedure (no build, no deployment, no
database change):

1. File Manager → create `alaya-data/snapshots` under `/home/u131951911/`
   (so the directory exists and its ownership is visible).
2. File Manager → open the running app directory
   (`…/hbuilds/current/nodejs` — the folder that contains `package.json` and
   `.next/`) and create **`.env.local`** containing exactly:

   ```
   SNAPSHOT_DIR=/home/u131951911/alaya-data/snapshots
   SNAPSHOT_KEEP=7
   ```

   No secrets in this file, deliberately.
3. hPanel → the Node.js app → **Restart** (Stop then Start). Nothing is built,
   nothing is replaced, the site keeps serving `2642d48`.
4. `GET /api/admin/snapshots` → expect `configured:true`.

**Caveats, stated plainly:**

- This file lives *inside* the deployment, so the next deploy deletes it and
  snapshots silently stop. Re-apply through hPanel at that point (which works
  once the build is fixed), and always re-check `configured` after a deploy.
- Hostinger documents direct edits under `hbuilds/` as unsupported. This is a
  bridge to obtain the first verified snapshot without deploying; it changes no
  code and no data.
- It cannot override anything: a real environment variable always wins (proven
  above).

---

## TASK 4 — First production snapshot

Once step 4 above says `configured:true`:

1. Admin session → `POST /api/admin/snapshots` → expect `201` with
   `{ ok:true, file:"alaya-YYYYMMDDTHHMMSSZ.db", size, integrity:"ok", kept }`.
   (Alternative trigger: `POST /api/cron/snapshot` with `x-cron-secret`.)
2. File Manager → `/home/u131951911/alaya-data/snapshots` → confirm the file,
   its size and its timestamp (UTC).
3. Download that one file and verify it here:

   ```
   node scripts/verify-db-backup.mjs --dir <folder> --live https://alayainsider.com \
        --json reports/alaya-snapshot-verify.json
   ```

   That runs: `integrity_check` · `foreign_key_check` · every table count ·
   product ids/slugs · the genuine product · soft-deleted rows and both
   tombstone tables · admin tables · settings keys · relationship orphans ·
   canonical sha256 · an independent restore test · and, with `--live`, an
   agreement check against the running site's **product slug set and its
   products / categories / brands counts** (a count mismatch fails it — that is
   the stale-copy detector, covered by test 7).
4. A single `alaya-…Z.db` file is already a `VACUUM INTO` output: no WAL to pair
   up, so the "two files from different instants" hazard does not exist here.

Nothing in this task writes to the source database, seeds, or deletes records.

---

## TASK 5 — Exposure

| Requirement | Status |
|---|---|
| Directory not publicly accessible | Outside `<appRoot>/public` and outside the app root — served by nothing. The policy refuses `public/` explicitly, and the listing flags `exposed:true` if it ever happens. `/api/uploads/[filename]` is contained to `uploads/images` by `realpathSync` + separator, so it cannot reach a snapshot. |
| Admin authentication preserved | `GET`/`POST /api/admin/snapshots` both call `getAuthUser()` and return `401` otherwise; the cron route fails closed without `CRON_SECRET`. |
| No public download endpoint | None exists, and this work adds none. Retrieval is File Manager only. |
| No DB contents in `/api/version` | It reports `{configured, bucket, lastRun}` for backups and booleans + a source label for the database — never a path, never a row. |

Two things worth knowing: `GET /api/admin/snapshots` returns each entry's
`resolvedPath` (fine for an authenticated admin, but it is a filesystem path),
and `x-cron-secret` must not be enabled unless `CRON_SECRET` is a real random
value.
