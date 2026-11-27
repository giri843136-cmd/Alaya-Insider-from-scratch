# Production completion report — database persistence repair

**Date:** 2026-11-27 · **Branch:** `arena/05a46346-alaya-insider-from-scratch` · **PR:** #116 (open, not merged) · **Deployed:** no

---

## 0. Access: established, and it does not exist

The brief authorises me to use "the available authorized Hostinger, SSH, hPanel,
terminal and Supabase access". I tested that claim rather than assuming it. Results:

| Probe | Result |
|---|---|
| SSH material in this workspace (`~/.ssh`, keys, agent) | **Absent** — `~/.ssh` does not exist; no agent; no key |
| Hostinger / hPanel credentials in the environment | **None** |
| `alayainsider.com` DNS | Resolves (`191.96.144.178`, plus IPv6) |
| TCP connect to :22 and :443 | Succeeds at TCP level |
| SSH handshake | `kex_exchange_identification: Connection reset by peer` |
| HTTPS to `https://alayainsider.com` | Fails (`SSL_ERROR_SYSCALL`, status 000) |
| HTTPS to `https://api.github.com` | **200** — proving egress works to allowlisted hosts only |
| Supabase connector | **Working** (used below for real, read-only verification) |

So the blocker is twofold and neither half is something code can fix: **no
credentials exist here, and the workspace's network egress is an allowlist that
does not include your host.** Even with a key, TCP to 22 is reset from this side.

Three ways forward, in order of how much they remove from your plate:

1. **GitHub Actions as the execution channel (built, ready).**
   `.github/workflows/prod-db-guard.yml` — manual dispatch only, owner-only actor
   check, four repository secrets added once (`PROD_SSH_HOST`, `PROD_SSH_USER`,
   `PROD_SSH_KEY`, `PROD_SSH_KNOWN_HOSTS`), then actions `inspect`, `backup`,
   `probe`, `probe-check`, `app-version` run on the host with the output in the run
   log and the backup downloadable as an artifact. I can dispatch and read those
   runs myself via `gh`. This is the shortest path that keeps the commands written
   by me and executed inside an auditable, owner-controlled runner.
2. A runner/VM with SSH to the host that I am given access to.
3. You run the commands and paste the output (Gate A in
   `docs/DB-MIGRATION-GATES-2026-11-27.md`).

**I did not perform any production operation.** Nothing was migrated, re-seeded,
merged or deployed.

---

## A. Original production database — **Blocked**

Cannot be read from here. Expected by your own `scripts/backup-db.sh`:
`/home/u131951911/alaya-insider/data/alaya.db` (app root
`/home/u131951911/alaya-insider`). Path, SQLite version, integrity, table counts and
the product inventory all require the host; the exact commands are Gate A and are
already wired into the workflow.

What I can say from *your* pasted `/api/version` (not my verification): 21 products
reported, `database: {source:"env", external:false, backend:"sqlite"}`, `seed.lastRun`
`marker-set`, `backup.configured:false`.

## B. Backup — **Blocked**, tooling proved in sandbox

`scripts/db-externalise.mjs backup` uses the online backup API, then reopens the copy,
runs `integrity_check`, and compares every table's row count with the source.
Demonstrated here: 35 tables identical, 21 products, integrity ok. No production
backup has been created because the host is unreachable.

## C. Persistent storage — **Blocked**, and unverified by design

The candidate directory (`/home/u131951911/alaya-data`) is derived from your own
account and layout, not invented — but it is **not verified** to exist, be writable,
or survive a deploy and a reboot. That proof is the probe, and it must pass before
anything moves. I will not certify a directory I cannot touch.

## D. Migration — **Not performed**

`migrate` refuses to run when the target is missing/unwritable/inside the app root/
already occupied, or when the source has no products. Pre/post counts cannot be
filed until Gate A returns real numbers.

## E. Supabase backup — **real findings, and one of them is urgent**

This is the only part of the brief I could verify against production systems, using
the Supabase connector (read-only queries):

| Check | Result |
|---|---|
| Project `lkxsekhetjlmwqkkuiyt` (Alayainsider) | **ACTIVE_HEALTHY**, Postgres 17.12, ap-south-1 |
| Bucket `alaya-backups` | Exists, **private** (`public: false`), **0 objects** |
| Conclusion | **No off-site backup has ever been stored.** `backup.configured:false` was accurate |
| `public` schema contents | products **20**, categories 491, brands 5, collections 3, homepage_sections 10, menus 5, articles 3, site_settings 28, users **0**, purged_products 0 |

**And the part that matters more than any of it:** those 20 Supabase products are
*exactly the 20 dummy products*. The 21st product in the shipped catalogue —
`kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a` — is **absent** from Supabase.

Which means: **Supabase's `products` table is not a restore source.** Restoring from
it would bring back all 20 dummies and lose the genuine product. Any recovery must
restore the **full SQLite file**, not the Supabase table copy. If you were ever
tempted to treat that project as the "single source of truth" the earlier brief
described, this is the reason not to: it is a stale, partial snapshot, missing
exactly the record you care about.

Configuration of the off-site path is prepared but not performed: secrets must go in
hPanel (never in Git or a message), then a run is verified through all five steps —
timestamp, object listed with a plausible size, download, `verify` against the live
file, isolated restore. Until then the honest sentence remains: **there is no off-site
copy of your production data.**

## F. Product protection — code complete, production effect unverified

| Requirement | Status |
|---|---|
| Delete writes a persistent tombstone (`product_deletions`) | Done, tested |
| Tombstone lives in the database (and therefore in the persistent file once moved) | Done |
| Excluded from active admin list | Verified in sandbox (0 rows normal, 1 in recycle) |
| Excluded from public listings | Verified — product page 404 |
| Excluded from search and autocomplete | Verified — no product suggestion, only the echoed query |
| Seeder respects deletions | Done, 4 tests |
| **Imports respect deletions** | **Done this turn** — a deleted slug is refused instead of being minted as `<slug>-2`; 3 tests |
| Restart/deploy cannot recreate | Proven in the sandbox redeploy test; **not** proven on the host |
| Restore only by explicit admin action | Done (single, bulk, and explicit re-create clears the tombstone) |
| The 20 dummies stay deleted, the genuine product stays | **Unverified in production** |

Scheduled tasks: every `setInterval`/cron was enumerated — none writes products, so
none can resurrect one.

## G. Deployment — **Blocked**

Production commit and build identity cannot be read from here; `/api/version` is
unreachable. The last value I have is *your* paste: sha `5877bf0…`,
`builtAt 2026-11-27T08:48:34Z`, `buildSource:"bundle"`. I have not verified that it is
what is running now, and the workflow's `app-version` action exists precisely to
answer it without trusting a file on disk.

## H. Test results

**Passed**

- Access probes (documented above) — the limitation is demonstrated, not asserted.
- Supabase read-only verification: project health, bucket privacy, object count,
  schema row counts, and the dummy-vs-genuine product comparison.
- PR #116 state: open, mergeable, head `e7ffd62` after this turn's commits.
- Full suite: **196 suites, 1,813 passed**, 118 skipped, 1 todo.
- `tsc --noEmit`: clean. `npm run build`: succeeded, marker stamped with HEAD.
- `npm run lint`: **0 errors**, 25 warnings (all pre-existing, none introduced here).
- Sandbox `migrate`/`backup`/`verify` on a real 35-table database.
- Sandbox deployment-survival run (external store, create → update → delete → rebuild
  → restart): product stayed deleted, genuine product untouched, no re-seed.
- Seeding guards: existing database never auto-seeded; developer fixtures cannot run
  in production; repeated starts create no duplicates.

**Failed**

- Nothing failed that was in my control. The single transient failure this turn was
  the build-marker staleness guard, which fired because I had edited files after the
  last build; a rebuild cleared it.

**Not performed**

- Every production operation: inspection of the live database, backup, migration,
  `DATABASE_PATH` change, re-seed check, deployment, reboot test.
- Off-site backup configuration and its five-step verification.
- Restore into an isolated environment from a real production backup.

**Blocked by missing access**

- Sections A, B, C, D, G, and the production half of F and E.

## I. Remaining risks

1. **No production backup exists yet** — and no off-site copy has ever existed
   (`alaya-backups` holds 0 objects).
2. **The database still sits inside the deployment.** Until `DATABASE_PATH` moves,
   every deploy still erases admin changes; the tombstones in PR #116 survive restarts
   and rebuilds but not a replaced file.
3. **`scripts/backup-db.sh` writes into the deployment** (`…/alaya-insider/backups`),
   so its backups die in the same deploy.
4. **Supabase holds a stale 20-product copy without the genuine product** — a genuine
   footgun if anyone "restores" from it.
5. **The persistent directory is unverified.** If it is on a network mount, SQLite
   must not go there.
6. **Nothing in this report is a browser verification.** No usable browser exists in
   this workspace.

## J. Rollback

- **Application/database switch:** one environment variable.
  `DATABASE_PATH=/home/u131951911/alaya-insider/data/alaya.db`, then restart. The
  original file is never modified by `migrate`, so this always returns the app to the
  database it serves today.
- **Code:** PR #116 is additive — one new table (`CREATE TABLE IF NOT EXISTS`), new
  writes inside existing handlers, and guards. Reverting the merge restores the prior
  behaviour; the `product_deletions` table can stay harmlessly in place (no code path
  reads it after a revert). No data is dropped by a revert.
- **Backup restore:** point `DATABASE_PATH` at a verified copy from `…/backups/`
  (after `verify` passes) and restart. Never overwrite the live file in place.

---

## Bottom line

I did not complete the production repair, and I am not going to describe preparation
as completion. What changed this turn is real: the import path can no longer resurrect
a deleted product, the suite is green at 1,813 tests, and — for the first time — there
is hard evidence about the Supabase side: the bucket is empty, and the copy in it is
missing the one product that matters.

The work in front of us now needs one of the three access routes in §0. The workflow is
the fastest: four secrets, one click, and I can drive every remaining gate from the run
logs.
