# The migration path for *this* host — no SSH, no deploy

**Date:** 2026-11-27 · Discovered while preparing Step 3 of the owner's authorisation.
**Read this before spending any time on SSH secrets.** Two findings change the plan.

---

## Finding 1 — your own runbook says there is no shell on this host

`DEPLOYS.md`, line 4:

> "Deploys are push-driven: merging or pushing to `main` deploys automatically on the
> Hostinger hPanel Node.js runtime (**no deploy script, no pm2, no SSH** — env vars
> live in hPanel). Rollback = revert-and-push."

`RUNBOOK.md`, line ~394, under **PLATFORM TRUTH (2026-09-23)**:

> "there is no VPS and no on-box shell on this host … Mutating the LIVE DB requires
> hPanel tooling during a maintenance window: last resort only."

If that is still true, the SSH-based guard workflow I hardened cannot be used — not
because of a missing secret, but because there is nothing to connect to. If your plan
has since gained SSH/terminal access, say so and the workflow is ready to go.

## Finding 2 — GitHub refuses to dispatch the workflow

```
$ gh workflow run prod-db-guard.yml --ref arena/05a46346-...
HTTP 404: Not Found (.../actions/workflows/prod-db-guard.yml)

$ gh api repos/{owner}/{repo}/contents/.github/workflows?ref=main
404 Not Found            # the directory does not exist on main
$ gh api repos/{owner}/{repo}/actions/workflows
{"total_count":0}        # GitHub registers no workflows at all
```

A `workflow_dispatch` workflow only becomes dispatchable once it exists on the default
branch. Getting it there means pushing to `main` — and pushing to `main` is the deploy
event that can replace the live database. The channel cannot bootstrap itself, and the
one way to bootstrap it is the action we are trying to make safe.

## What this leaves: two mechanisms already in the deployed build

Both shipped earlier today and are live on `5877bf0` — **no SSH, no deploy, no
migration script required.**

### Step A — an off-host copy first (safety net)

`POST /api/admin/backup` already exists, admin-authenticated, described in the source as
"THE OFF-HOST COPY, ASKABLE AND RUNNABLE FROM A PHONE". It writes a full database
snapshot to the private Supabase bucket and answers with timestamps and counts only —
never the key, never a URL carrying one. The bucket (`alaya-backups`) is already there
and private; it currently holds **0 objects**.

1. hPanel → Environment variables, add (server-side only):
   - `SUPABASE_URL` = `https://lkxsekhetjlmwqkkuiyt.supabase.co`
   - `SUPABASE_SERVICE_KEY` = the project's **service_role** key
   - `BACKUP_BUCKET` = `alaya-backups` (optional; this is the default)
2. Restart the app from hPanel.
3. While logged into the admin, run this once in the browser console on
   `alayainsider.com` (it uses your own session — nothing to install):

   ```js
   await (await fetch('/api/admin/backup', { method: 'POST' })).json()
   ```

   `GET /api/admin/backup` first, if you want to see whether it is configured before
   triggering. A configuration gap returns 200 with `skipped: true` and a reason — that
   is an answer, not an error.
4. Tell me when it returns `ok: true`. I will verify the object from my side through
   the Supabase connector: its existence, its size and its timestamp. The app already
   records per-part SHA-256 (PR #109).

Until this step succeeds there is still **no off-host copy of your data**, and every
later step is being taken without a net.

### Step B — move the database out of the deployment, by removing one variable

The code was already written to do this. `src/lib/db-path.ts`:

- `EXTERNAL_DIR = 'alaya-data'` → the location is `<parent of app root>/alaya-data`,
  i.e. `/home/u131951911/alaya-data/alaya.db` — the same directory proposed earlier.
- `canWriteDir()` **creates the directory itself** (`mkdirSync` recursive) and proves it
  writable with a probe file.
- If `DATABASE_PATH` is **unset** and `<parent>/alaya-data/alaya.db` does not exist, the
  app **copies** the live database — including `-wal` and `-shm`, so nothing committed
  is left behind — to the external path on first boot, and reports `migrated: true`.
- If the external file already exists, it wins, "always … a stale copy inside the deploy
  must never take over just because a deploy recreated it."

So:

1. hPanel → Environment variables → **remove `DATABASE_PATH`**.
2. Restart.
3. The app creates `/home/u131951911/alaya-data`, copies the database there, and starts
   using it. The original file is a **copy source only** — it is not deleted.

Nothing is seeded on that boot: the products table is not empty, the seed marker is
present, and PR #116's guard also refuses to seed a database that already existed.

### Step C — prove it, before anything else happens

`GET https://alayainsider.com/api/version` must show:

| Field | Expected |
|---|---|
| `database.backend` | `"sqlite"` |
| `database.source` | `"external"` |
| `database.external` | `true` |
| `database.migrated` | `true` on the migrating boot, `false` afterwards |
| `database.reason` | absent (a reason string means the parent directory was **not** writable and nothing moved) |
| `products` | unchanged |
| `seed.lastRun.reason` | not `"loaded"` |
| `warnings` | `[]` |
| `backup` | `configured: true` once Step A is done |

Then confirm in the panel that your genuine product is still there and the 20 dummies
are not. **Only after `external: true` is confirmed** does deploying PR #116 become
safe: from that point a deploy replaces the app directory, not the database, so the
deletion tombstones survive it.

## Stop conditions

- `/api/version` shows a `database.reason` → the parent directory is not writable by the
  app user; nothing moved; report it and do not hand-create files.
- `database.migrated: true` but `products` differs from before → stop, and restore from
  the Step A copy.
- Step A returns `ok: false` or `skipped: true` → do not proceed to Step B; there would
  be no off-host copy to fall back on.

## Why not just deploy the guard endpoint?

Because a deploy is the event that can replace `data/alaya.db`, and asking you to deploy
a tool to protect the database that the deploy might destroy is the wrong order. Step A
and Step B both run on the code that is already live.
