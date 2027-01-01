# The off-host copy of the catalogue

The database lives outside the deployment (`../alaya-data/alaya.db`), so a deploy can no longer
replace it. This covers the other failure: the **host** — a disk, a snapshot restore, a billing
lapse, a bad `rm`.

Once a day, by itself, the site puts a dated, verifiable copy of the catalogue in a private
Supabase Storage bucket.

| | |
|---|---|
| Project | `Alayainsider` (`lkxsekhetjlmwqkkuiyt`), ap-south-1 (Mumbai) |
| Bucket | `alaya-backups` — **private**, created for this purpose |
| Layout | `db/<YYYY-MM-DD>T<HHMMSS>-<random>/catalogue.db.gz.part-NN`, `…/catalogue-seed.json.gz` (`.gz.part-NN` when split; plain `.json` before 2 January 2027), `…/manifest.json` (legacy `db/<YYYY-MM-DD>/…` folders remain readable) |
| Retention | 14 days in code, but pruning is **held** for this project (`isApprovedCleanupTarget`), so storage only grows until the owner approves a retention plan |
| Schedule | restore-verification starts immediately after database initialization; a backup upload runs on boot if verification is missing/failed or the last good upload is > 24 h old, then daily |

## Turning it on

Two variables in the host's environment — **never in the repository**:

```
SUPABASE_URL=https://lkxsekhetjlmwqkkuiyt.supabase.co
SUPABASE_SECRET_KEY=<secret key from Supabase → Project Settings → API>
```

`BACKUP_BUCKET` is optional (defaults to `alaya-backups`). The app also accepts `SUPABASE_SERVICE_KEY` or `SUPABASE_SERVICE_ROLE_KEY`; for compatibility with an existing Hostinger variable, `SUPABASE_API_KEY` is accepted only when its value starts with `sb_secret_` (publishable keys are rejected). Restart, then:

```
curl https://alayainsider.com/api/version     →  backup: { configured: true, lastRun: … }
```

Backup verification is bound to the exact immutable manifest path. A successful verification
of yesterday's archive cannot silently bless a newer upload. The boot scheduler checks whether
the latest successful upload is the one recorded as restored; if not, it re-verifies the latest
manifest. A failed recent upload is not retried into a pile of identical archives; the normal
daily cadence gets the next attempt.

For deployment safety, a verified archive must be no more than **30 hours old** (the daily
schedule plus a six-hour grace window), and the verification timestamp must be at or after that
archive's creation time. The build also checks that a newer successful upload does not exist
without its own verification. If these checks fail, the build stops instead of treating an old
green verification as current.

Nothing else is required: restore-verification starts immediately after database initialization on
the next boot. If the existing copy cannot be restored, a fresh copy is uploaded and verified.

### Prove it now instead of waiting for tomorrow

Log in to the admin panel in the browser, then:

```js
fetch('/api/admin/backup', { method: 'POST' }).then(r => r.json()).then(console.log)
```

`{ ok: true, parts: 1, bytes: …, products: …, manifest: 'db/2026-11-27T182445-a1b2c3d4/manifest.json' }`.

## How it takes the copy

1. `VACUUM INTO` — SQLite's own consistent snapshot of a live database (WAL included). A plain
   file copy of a busy SQLite database can capture a half-written WAL; this cannot.
2. gzip as a **stream** — memory stays flat however large the catalogue is (200,000 products ≈
   125 MB → a few tens of MB gzipped).
3. split into **32 MiB parts** — under every provider's per-file default, and one failing part
   never corrupts the rest.
4. write a **manifest** — every part with its byte size and SHA-256, plus the product count and
   the restore instructions. This is what makes a restore provable instead of hopeful.

## Restoring (the only part that is manual, and only when you need it)

Set `URL` and `KEY` in your shell (the same two values), then for a given day:

```bash
BACKUP=db/2026-11-27T182445-a1b2c3d4
mkdir -p restore && cd restore

# every part, in order
for i in 01 02 03; do
  curl -fsSL -H "apikey: $KEY" \
    "$URL/storage/v1/object/alaya-backups/$BACKUP/catalogue.db.gz.part-$i" \
    -o "part-$i" || break
done

curl -fsSL -H "apikey: $KEY" \
  "$URL/storage/v1/object/alaya-backups/$BACKUP/manifest.json" -o manifest.json

# verify before trusting
sha256sum part-*        # compare with manifest.json → parts[].sha256

cat part-* > catalogue.db.gz && gunzip -f catalogue.db.gz
```

Then, on the host:

```bash
mv catalogue.db ../alaya-data/alaya.db      # the path the app actually uses
rm -f ../alaya-data/alaya.db-wal ../alaya-data/alaya.db-shm
# restart the app
```

The optional `catalogue-seed.json.gz` next to it (join any parts in order, then gunzip) is the fallback copy a boot uses when the database
is missing — restoring both means a rebuilt host starts from the same catalogue.

## What it does not do

- **It does not back up images.** They are files in `public/images` and `uploads/`; at scale they
  belong in object storage, which is a separate decision.
- **It does not run on the Postgres backend** (`DB_BACKEND=postgres`): a database server has its
  own backup tooling, and copying a file would be pretending.
- **It never logs or returns the key.** `/api/version` reports `configured`, the bucket name and
  the outcome of the last run — nothing that could be replayed.
