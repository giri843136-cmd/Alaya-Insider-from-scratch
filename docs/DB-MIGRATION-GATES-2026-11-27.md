# Production migration gates — checklist to fill in from the host

**Status: FROZEN on my side.** Until the outputs below arrive I will not migrate,
change `DATABASE_PATH`, re-seed, merge, deploy, or touch a production record.
PR #116 stays open. Nothing in this file has been executed against production.

The order is deliberate: **protect the data → prove the directory → migrate →
prove admin changes survived → only then authorise a deploy.**

---

## Gate A — Inspection (read-only; you run it, I review it)

Paste back the full output of:

```bash
cd /home/u131951911/alaya-insider
node scripts/db-externalise.mjs inspect --db data/alaya.db --json
curl -s https://alayainsider.com/api/version
ls -l data/alaya.db data/alaya.db-wal data/alaya.db-shm 2>/dev/null
ls -l backups 2>/dev/null | tail -5
```

**What I will check before saying anything else**

| Check | Rule | Why |
|---|---|---|
| `integrity: "ok"` | must be `ok` | A copy of a broken database is not a backup |
| `products.live` | must equal **1** | You have one genuine product; anything else means ghost rows are still live |
| `products.softDeleted` | expected 20 | Confirms the 20 dummies are deleted, not missing |
| `products.tombstones` | recorded after PR #116 only | Zero is expected today — the old code never wrote them |
| `tables.users`, `site_settings`, `categories`, `brands`, `collections`, `homepage_sections`, `menus`, `articles`, `comparisons`, `affiliate_links` | non-zero where you have edited | These are the admin-managed records that must survive |
| `markers` | both seed markers present | If absent, a boot has already re-seeded once |
| `journalMode` / side files | `wal` with `-wal`/`-shm` | Tells me whether a plain `cp` would have been unsafe (it would) |
| `envDatabasePath` | `/home/u131951911/alaya-insider/data/alaya.db` or similar | Confirms the app is reading the file we think it is |

If `products.live` is not 1, I will stop and we investigate before any copy is made.

## Gate B — Backup you can prove (before the move)

```bash
mkdir -p /home/u131951911/alaya-data/backups
node scripts/db-externalise.mjs backup --db data/alaya.db \
  --to /home/u131951911/alaya-data/backups/first-verified.db
node scripts/db-externalise.mjs verify --file /home/u131951911/alaya-data/backups/first-verified.db \
  --against data/alaya.db
```

Paste both outputs. I need to see `integrity ok`, `all N tables match row-for-row`,
and the product line. A copy that has not been reopened and counted is not a backup.

## Gate C — Prove the directory is persistent (the step I cannot do for you)

```bash
ls -ld /home/u131951911/alaya-data          # owner and mode
df -hT /home/u131951911/alaya-data          # must be local disk, not NFS/SMB
echo probe $(date -u) > /home/u131951911/alaya-data/probe.txt
```

Then: trigger **one deploy**, check `cat …/probe.txt`; then **reboot the VPS**,
check again. Paste `ls -l` of both. Rules I will apply:

- File survives deploy **and** reboot → directory qualifies.
- Gone after either → it does not, and the plan changes (we look for another path).
- Filesystem is network-mounted → we stop; two app processes writing SQLite over a
  network mount risks corruption, which is worse than the problem we are solving.
- Owner is not the app's user, or mode is not writable → we fix permissions first.

## Gate D — Off-site backup, handled separately (as you asked)

A backup in the same hosting account is not disaster recovery — a billing problem,
a suspended account or a host-level loss takes both copies with it. The off-site
target that already exists in the code is Supabase (`src/lib/offsite-backup.ts`,
bucket `alaya-backups`, private, `backup.configured: false` today).

To be called configured *and working*, all five must be shown, not assumed:
one run recorded with a timestamp and no error in `/api/version`; the object
listed in the bucket with a plausible size; the object downloaded; the download
passing `verify` against the live file; and a restore into an **isolated** directory
on a spare port, never over production.

Credentials go into hPanel environment only — never into a commit, a document, or
a message. Until Gate D passes, the honest statement is: **there is no off-site copy.**

## Gate E — Migration

Only after A–C pass:

```bash
node scripts/db-externalise.mjs migrate --db data/alaya.db --to-dir /home/u131951911/alaya-data
```

It refuses on a missing/unwritable/inside-the-root/already-occupied target and on a
product-less source, and it prints the row-count comparison and the exact
`DATABASE_PATH` line. It does not delete the original — keep it until Gate F passes.

## Gate F — Prove the running app reads the new file

`/api/version` must show `database.external: true`, `source: "env"`, `backend: "sqlite"`,
`warnings: []`, `seed.lastRun.reason` not `"loaded"`, `stale: false`, and the same
product count as Gate A. Then restart once and confirm `data/alaya.db` in the
deployment is not being written again.

## Gate G — Administrator changes must survive

1. Edit one setting or product detail in the panel; confirm it persists after a restart.
2. Create a draft product, delete it, confirm the tombstone and its absence from the
   storefront, admin list and autocomplete.
3. Redeploy; confirm all of the above is still true and no dummy product returns.

## Gate H — Deployment authorisation

Only after G passes. **I will not merge or deploy before that, and I will not say
"persistence is fixed" until the Hostinger deployment-survival test has actually passed
on your host.**

---

## Stop rules (any one stops the sequence)

- `integrity` is not `ok` on the source or the copy.
- Live product count differs between source and copy.
- The probe file does not survive deploy or reboot.
- The directory is on a network filesystem.
- Any step asks to drop, truncate, reset or overwrite a database.
- Anything would require deleting the original before Gate F passes.
