# Production deployment authorization gate — result

**Date:** 2026-11-27 (IST) · **Branch commit:** `50b4b59` · **PR:** #116 OPEN, MERGEABLE
**Production (16:34:47Z):** `2642d48`, **pid 1278033, restarted 16:31:55Z**, `buildSource:"bundle"`, `database{source:"env",external:false}`, `backup{configured:false}`, 21 products / 452 categories / 6 brands, `latestWrite 16:31:56Z`.

> The restart at 16:31:55Z is useful evidence in itself: the process was replaced and the catalogue came back with the same 21 products and a fresh write timestamp. **Restarts preserve data; deploys do not.** That is exactly the distinction this work exists to remove.

---

## VERDICT: **NO-GO today** — three gate items cannot be verified from here

The recovery code is ready and proven in sandbox. The deployment is **not** authorized, because three of your seven conditions depend on facts only the host can show, and deploying on an assumption is precisely the failure mode we are fixing.

---

## 1. Deployment source: archive (high confidence), GitHub (not excluded)

| Evidence | Reading |
|---|---|
| `buildSource:"bundle"` | The running build's marker came from a shipped bundle, not from a `.git` checkout. |
| A hPanel env save rebuilds from `hbuilds/last-source` (proven earlier: the rebuilt app had no `.git` and the marker refused to date it) | Consistent with **ZIP/archive deployment**, where `last-source` is the uploaded source. |
| The August–November pattern: changes appear, then revert after a deploy | Archive redeploy restores a *snapshot of the source*, including its old `data/seed/catalogue.json`. |

**What this means, stated plainly:** if your app is archive-deployed, **merging PR #116 changes nothing in production** — Hostinger will keep rebuilding from the ZIP it already has. A new archive must be built from the merge commit and uploaded.

**Not verifiable from here:** the hPanel deployment type, and therefore whether a Git pull is even possible. I will not guess.

**Archive SHA-256:** cannot be produced before the merge, because the identity bake must be taken from the exact commit being shipped. The existing archive (245.7 MiB, `sha256 5b51c374…8b692fd`) predates all of today's work and **must not be deployed**.

## 2. Previous-version retention: unverifiable, and the code no longer depends on the documented layout

I cannot read disk/inode usage or the live `hbuilds` tree. Two-versions retention is a *statement in the docs*, not an observation.

So the code was hardened instead of trusting it:

- a **bounded recursive scan** of `hbuilds` (depth ≤ 4) finds `data/alaya.db` in any layout — not just `versions/{id}/nodejs/data/`;
- candidates are **de-duplicated by realpath**, because `hbuilds/current` is a symlink into `versions/`;
- ordering is **newest mtime first** (live build only breaks ties), so a stale copy shipped inside an archive cannot outrank the file with today's writes;
- a verified but **empty** database is a last resort — a populated candidate always wins, so an unused seeded file cannot resurrect deleted products;
- if the previous directory is already gone but `last-source`/`versions/` prove a prior deploy → **refuse to seed**.

## 3. Persistent storage: deterministic; verification happens on the first boot after deploy

Resolution from `hbuilds/current/nodejs`: `ALAYA_DATA_DIR` unset → sibling `../alaya-data` **rejected (inside `hbuilds`)** → `$HOME/alaya-data` accepted after a real write+unlink probe. Same function, same inputs, same answer for every process and restart.

Writability on *your* host is still **unproven** — it is proven only in a sandbox. `/api/version` now reports `database.persistRoot{source, chosen}` alongside `external`, `recovery` and per-table `counts`, so the first boot after the deploy answers your four questions without touching a terminal:

| Your check | Field to read after deploy |
|---|---|
| outside `hbuilds` | `database.external: true` |
| writable | `database.recovery: "ok"` + `persistRoot.chosen: true` |
| persistent | `database.source: "external"` on later boots |
| SQLite can write | `counts.products = 21` and `latestWrite` advancing |
| same for all processes | `source`/`external` identical across restarts |

## 4. Data preservation

Consistent `VACUUM INTO` (committed WAL included, uncommitted excluded), `integrity_check` + `foreign_key_check` + per-table counts verified **before** publication, fsynced and atomically renamed. Sources are never modified, moved or deleted. Seeding runs only when no database has ever existed. On failure: refuse, preserve, report.

## 5. Rollback plan

| | |
|---|---|
| Previous production build | `2642d48` (built 09:53:22Z), currently serving |
| Database source | `hbuilds/current/nodejs/data/alaya.db` (in-deploy; `DATABASE_PATH` is set, `external:false`) |
| Target persistent location | `/home/u131951911/alaya-data/alaya.db` |
| Recovery mechanism | adoption on boot → daily `VACUUM INTO` snapshots in `<root>/snapshots` |
| Previous-build rollback | redeploy the previous archive ("Use previous files") — it restores that build **with its own directory**, so the old database is reachable again |
| If the persistent DB cannot be opened | `getDb()` throws, no seeding, site returns errors rather than an empty catalogue; the original file is untouched |
| Destruction risk | none introduced by this code: nothing overwrites the only recoverable database |

## 6. Off-site backup: still NOT complete

`alaya-backups` 0 objects, Drive folder 0 files. The Supabase credential is a runtime variable; setting it requires a redeploy — circular until the first deploy lands. **No off-site backup exists today.** I will not call it complete until I can show a real object and its integrity check.

## 7. GO conditions (all three, in order)

1. You confirm the deployment type (hPanel → your app's deployment screen). If **archive**: a fresh ZIP must be built from the merge commit and uploaded — merging is not enough.
2. I build that archive from `main` after PR #116 merges and report its SHA-256 and baked commit (`sha=… via git`, no `ALLOW_UNDATED_BUILD`).
3. Deploy, then I verify `/api/version`: `external:true`, `recovery:"ok"`, `counts.products:21`, `persistRoot.source:"home"`, and the first snapshot file — before anything else is attempted.

**What is proven:** the adoption mechanism, all 12 failure scenarios, consistency, fail-closed behaviour, build identity.
**What is uncertain:** deployment type, retention window, writability on your host, and any off-site copy.
**What is blocked:** triggering the deploy, reading hPanel, and uploading an archive — all require the host account or an API token connected here.
