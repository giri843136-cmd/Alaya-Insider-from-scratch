# Pre-deployment safety review — GO / NO-GO

**Date:** 2026-11-27 (IST) · **Commit:** `3722495` · **Branch:** `arena/05a46346-alaya-insider-from-scratch`
**Production right now:** `2642d48`, pid 180163, `backup.configured:false`, `database{source:"env",external:false}`, 21 products / 452 categories / 6 brands, last write 15:49:51Z — **unchanged by this review**.

---

## 1. Verdict

| Question | Answer |
|---|---|
| Can the recovery mechanism silently lose the current database? | **No.** Adoption is fail-closed: no database is opened (and therefore nothing is seeded) unless the previous one was verified. |
| Is the recovery mechanism proven? | **In sandbox, yes** — 10 scenario tests. **In production, no** — it has never run there. |
| Should I trigger the deployment? | **I cannot** — there is no Hostinger deploy trigger in my toolset. This remains the single missing authorization. |
| Is it safe for *you* to press Deploy? | **Conditional GO**, once the branch is on `main` — see §6 for the exact residual risk. |

---

## 2. The eight failure scenarios

All ten tests live in `src/lib/__tests__/db-adoption-safety.guard.test.ts`; the resolver's rules in `src/lib/persist-root.ts`, the policy in `src/lib/db-adopt.ts`.

| Scenario | Behaviour | Verified |
|---|---|---|
| Previous DB healthy | Adopted via `VACUUM INTO`, verified, published atomically. Counts recorded (products 22 incl. a just-committed row). | sandbox |
| Previous DB missing, **first ever** deploy | Declared `fresh` with a reason; nothing to lose. | sandbox |
| Previous DB missing, **host has deployed before** | **Refused** (`failed`) — `hbuilds/last-source` / `versions/` prove a catalogue existed. | sandbox |
| Previous DB corrupted | **Refused.** Target never created, no `.incoming-*` debris, corrupt source preserved byte-for-byte. `getDb()` throws. | sandbox |
| Persistent directory not writable | Real file served **in place**, flagged `recovery:"in-place"` + "NOT protected". If a previous DB exists but is unreachable → **refused**. | sandbox |
| Copy interrupted | `renameSync` made to fail mid-publish: target absent, no debris, source intact. | sandbox |
| WAL / SHM present | `VACUUM INTO` includes committed WAL frames (proved with an open writer and `wal_autocheckpoint=0`); **no sidecar is ever copied separately**. | sandbox |
| Older build holds the DB | Adopted when the live build has none; `current` wins over any version dir. | sandbox |
| New deployment dir has no DB | Previous build's DB adopted; nothing created in-deploy. | sandbox |

---

## 3. Consistency

Adoption never copies `alaya.db`, `-wal` and `-shm` independently. It runs SQLite's own `VACUUM INTO` inside a read transaction: every **committed** transaction is in the output (WAL included), no uncommitted one is, and the file is self-contained (no sidecars).

Every adopted database is checked before publication: `integrity_check = ok`, `foreign_key_check` empty, and a row count per table (`counts` in `/api/version`, no paths). The copy is fsynced and `rename`d atomically, so the live path is either absent or complete — never partial.

---

## 4. How the path resolves on Hostinger

Running from `/home/u131951911/domains/alayainsider.com/hbuilds/current/nodejs`:

1. `ALAYA_DATA_DIR` — unset.
2. `../alaya-data` → `/home/u…/hbuilds/current/alaya-data` — **rejected**: contains an `hbuilds` segment (a deploy deletes it).
3. `$HOME/alaya-data` → `/home/u131951911/alaya-data` — accepted after a real write+unlink probe.

That directory is the parent of the `alaya-data` location already discussed, is outside `hbuilds`, is not replaced by a deploy, and is the same answer for every process/restart (deterministic function of cwd + home). Snapshots go to `<root>/snapshots`, enabled only by the marker that bootstrap writes — never by a guess.

---

## 5. What the deployment will do to the previous database

1. Hostinger installs the new build and starts Node.
2. The app resolves `/home/u…/alaya-data`, finds no DB there.
3. It looks at `hbuilds/current/nodejs/data/alaya.db` (the file serving today), then older `versions/*` — newest first.
4. It `VACUUM INTO`s the first one that verifies, into the persistent root, and records counts.
5. It opens **that** file. Seeding does not run (the DB is not empty).
6. Daily snapshots then write `alaya-data/snapshots/alaya-YYYYMMDDTHHMMSSZ.db`.

**The previous file is never modified, moved or deleted** — it stays exactly where it is, whatever happens.

## 6. How it is recovered if something goes wrong

- `alaya-data/alaya.db` exists → delete it (File Manager is not required; any redeploy with the file removed re-adopts from the build directory, which still holds the original).
- Snapshots survive in `alaya-data/snapshots/`.
- The original `data/alaya.db` inside the deployment is untouched until the *next* deploy replaces that directory.

---

## 7. What remains uncertain (stated plainly)

1. **Whether `~/alaya-data` is writable by the Node user on your host.** Proven only in a sandbox. If it is not, the app serves the current file in place (no data loss) and says so — it will not start a fresh catalogue.
2. **Whether Hostinger deletes the previous version directory before the new process starts.** If it does, adoption finds nothing — and because `last-source` proves a prior deploy, the app **refuses to seed** rather than presenting an empty catalogue. The data would then have to be restored from a snapshot or the original file; this is the one window the code cannot close from inside.
3. **No off-site backup exists** (Drive folder 0 files, `alaya-backups` 0 objects). The Supabase credential is a runtime env var, which needs a deploy — circular until the first deploy lands.
4. **I cannot take a production backup before the deploy** for the same reason.

## 8. What is required

- **GO:** merge to `main` and press **Deploy / Redeploy** once in hPanel. That is the only action needed, and it is not a technical step.
- **NO-GO:** any deploy from a source that lacks this commit — that would destroy the live database.
- **Blocked by access:** everything in §7.4 and §7.3.
