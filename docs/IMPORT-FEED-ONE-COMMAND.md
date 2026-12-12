# Importing a whole feed in one command

You asked: *"either i need to upload ready to publish file or chunks for 150
times"*. Neither. One command, on the server, does the whole file.

```bash
npm run import:feed data/imports/tatacliq-feed-01-full/PUBLISH-READY.csv --dry-run
npm run import:feed data/imports/tatacliq-feed-01-full/PUBLISH-READY.csv -- --yes
```

---

## What it is (and is not)

It is **not a second importer**. It calls the same four functions the admin
panel's import route calls:

| Step | Function | Shared with the panel |
|---|---|---|
| Open the right database | `ensureDbReady()` | yes |
| Fetch + store images | `intakeImages()` | yes |
| Validate every row | `parseImportCsv()` | yes |
| Write the products | `applyRowLoop()` | yes |

So every rule you already rely on still holds: `category` must be an existing
category on the site, a duplicate title is refused, brands are auto-created,
images are allowed only from the permitted supplier hosts, and **publication is
still your decision** — this script writes rows with whatever `status` the file
gave them.

## The workflow

```bash
# 1. Look before you leap. Writes nothing.
npm run import:feed <file.csv> --dry-run

# 2. Pilot: 50 real products, including their images.
npm run import:feed <file.csv> --limit 50 -- --yes

# 3. The whole feed. Safe to interrupt; re-run to continue.
npm run import:feed <file.csv> -- --yes
```

## Why it is safe to interrupt

Each batch is written in its own transaction, and progress is recorded in
`<file>.import-state.json` next to the CSV, keyed on the file's **size, row count
and mtime**.

- Killed at row 40,000? Re-run the same command and it starts at row 40,000.
- Point it at a *different* file and the journal is ignored — resuming at the
  wrong offset would silently skip tens of thousands of real products.
- Images already stored are never downloaded twice, so a re-run never re-pays
  for the images it already has.

`--no-resume` forces a full re-process; a re-import updates existing products
rather than duplicating them (verified: a second run of 150 rows gave
`created: 0, updated: 150`).

## What it costs

Two costs decide how long a full run takes, and both are the supplier's, not
this script's:

| Cost | Reality |
|---|---|
| **Images** | 56,769 photos to download and store. At a couple of dozen per second this is **the** long pole. |
| **Rows** | Fast — batching means seconds per thousand, not minutes. |

Measured here: 380 rows took ~60 s **when every image failed** (each failure
still waits out a timeout and two retries). With the CDN reachable and images
succeeding, the wall-clock is dominated by image transfer.

**Practical advice:** run it under `nohup`/`tmux` so a dropped SSH session does
not stop it, and re-run the same command if it ever does.

```bash
nohup npm run import:feed data/imports/tatacliq-feed-01-full/PUBLISH-READY.csv -- --yes \
  > /tmp/feed-import.log 2>&1 &
```

## When images cannot be downloaded

This is the one thing that will stop a run, and it is worth understanding why the
refusal is correct:

- A row whose image is still an external URL is refused by the parser, and **no
  product row is written** — an import never half-writes a product.
- So if the host cannot reach the supplier CDN, every row is refused and the
  catalogue does not change. That is the honest outcome: no product page ships
  with no picture.

The script says so plainly at the end, and the fix is on the network side (the
supplier CDN must be reachable from the server), not in the file.

**Check first:** if `--limit 5 --yes` produces `created: 5`, images are working.
If it produces `refused: 5` with "external absolute URL", the host cannot reach
the CDN and the full run would only produce 56,769 refusals.

## What the CLI does that the panel cannot

The browser import is bounded by the request: 400 images per submission, and the
host's memory budget. Those bounds are why the panel needs 150 chunks. A CLI run
has no request to finish inside, so it can take as long as the work takes — which
is the whole point of this script.

## Options

| Flag | Meaning |
|---|---|
| `--dry-run` | Report the plan; write nothing. |
| `--yes` | Actually write. Without it the script stops after the plan. |
| `--limit N` | Stop after N rows, for a pilot. |
| `--batch N` | Rows per transaction (default 380, kept under the 400-image ceiling). |
| `--skip-images` | Only reuse images already stored. |
| `--no-images` | Do not touch images at all (rows with external images will be refused). |
| `--no-resume` | Ignore the journal and re-process every batch. |

## Requirements

- Run it **on the server that hosts the site**, with the same environment
  (`DATABASE_PATH`, `ALAYA_MEDIA_DIR`, secrets). It opens the catalogue your site
  reads — not a copy. Check with `--dry-run`: it prints the catalogue size and
  the account the import is attributed to.
- `tsx` is now a dev dependency (`npm install` once). It is what lets these
  scripts import the app's TypeScript directly, instead of a second re-written
  copy of the import rules.
