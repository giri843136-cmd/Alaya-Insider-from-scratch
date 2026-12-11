# The Tata CLiQ catalogue: 56,769 products, and the one thing that blocks them

**Status:** the CSV is finished, audited, and publish-ready. It is *not* blocked by
its own contents. It is blocked by a **403 from the image host**, which is a
transport problem and has one honest solution: bring the pictures as files.

---

## 1. What is actually wrong

Every row of the feed points its photograph at `img.tatacliq.com`. The importer
downloads that photograph **on the server** and stores it, because a product
image must be a file on this site with recorded provenance — never a link to
somewhere else. Tata CLiQ's CDN answers the server with:

```
HTTP 403
```

The same URL opens fine in a browser. That is not a permission problem and it is
not a malformed file: it is edge protection that treats a script as a script and
a browser as a browser. Evidence, from the panel itself: chunk 001, **380 rows
read, 380 image downloads refused with HTTP 403**, no parse errors.

Measured in this sandbox on 2026-12-09: `img.tatacliq.com` does not even complete
a TLS handshake from here (`SSL_ERROR_SYSCALL`). So no amount of retrying,
chunking or cleverness on the server side will produce these pictures.

## 2. Why the admin panel's zip box is not the answer either

The panel accepts *one* `images.zip` beside the CSV, with a `manifest.csv` that
binds each file to its exact source URL. That is the right shape, and it is how
the 83-product batch was imported. It is capped at **64 MB and 5,000 files**,
because it is read inside a single web request.

This catalogue carries **53,487 distinct photographs** — roughly 1.6 GB. That is
twenty-five times the byte ceiling and eleven times the entry ceiling. One upload
cannot hold it, and 27 hand-made zips is the same "do it 150 times" the CLI
exists to end.

## 3. What was built instead

**A multi-volume archive that one command builds, and one command imports.**

```
images/
  manifest.csv           one row per picture: file → source_url + sha of nothing guessed
  part-001.zip …         each under 40 MB and 2,000 files
  download-report.json   every picture that could not be obtained, by URL
```

Rules that did not change:

| Rule | Why |
|---|---|
| A file is bound to a link by the archive's **own manifest** | Filename arithmetic is how one product gets another product's photo |
| The link must still be on the permitted supplier allowlist | An archive is a different **transport**, not a way around provenance |
| Every file must pass `detectSafeImageMime` | A zip of HTML error pages is refused, not stored as a product photo |
| Stored under `supplierImageKey` — the key the download path uses | A later successful fetch **reuses** the file instead of writing a second copy |
| One manifest for all volumes | A volume boundary can never change a binding |

`src/lib/supplier-image-archive-volumes.ts` owns the plan, the manifest writer
and the zip writer. `scripts/build-image-archive.mjs` is the door you run on a
machine that can reach the supplier. `scripts/import-feed.mjs --images <dir>`
stores the volumes before any download is attempted.

## 4. Doing it

**Step 0 — find out whether your machine may fetch them at all.** Do not skip
this; it is eight requests and five seconds:

```bash
node scripts/build-image-archive.mjs data/imports/tatacliq-feed-01-full/READY-TO-PUBLISH.csv \
  --out images --check
```

If it prints refusals with HTTP 403, **stop**. Your connection is being treated
like the server was, and building the archive there will spend hours producing
nothing. The script says so itself and exits; it also stops automatically after
20 consecutive 403s rather than grinding through 53,000.

If it prints `OK jpg … KB` for all eight, continue.

**Step 1 — build the archive.** Resumable; Ctrl-C is safe, re-run to continue:

```bash
node scripts/build-image-archive.mjs <feed.csv> --out images
```

One request per picture, `AlayaInsiderArchiveBuilder/1.0` as the user agent, a
contact address, **no `Referer`, no spoofed browser**. Getting past a hotlink
filter by pretending to be Chrome is circumventing a control, and a permission to
*display* a photograph was never a permission to defeat the shop's delivery
rules. If the honest request is refused, the answer is "not this machine", not
"try a different header".

**Step 2 — import it, with the feed, in one command:**

```bash
node scripts/import-feed.mjs <feed.csv> --images images --yes
```

That is the whole workflow. The run prints how many pictures the archive supplied
and how many could not be stored, and refuses to start if the archive supplied
nothing — rather than importing 56,769 rows that would all be refused for an
external image URL.

## 5. If your machine is also refused

Then the pictures can only arrive the way the 408-image archive did: downloaded
from a browser, by hand or by whatever browser tooling you trust. Save them to a
folder, record each file against the URL you took it from, and build the manifest
from what is on disk:

```bash
node scripts/build-image-archive.mjs <feed.csv> --out images --manifest-only
```

That reads `images/files/` and `.download-state.json`, writes `manifest.csv` and
packs the volumes. It will not invent a file for a picture that is missing: rows
whose photograph is absent are refused honestly at import rather than shown with
a borrowed image.

There is no third door. A proxy, a cookie, a scraped gallery, or a spoofed header
would all work technically and all fail the same standard: the site would be
holding photographs it obtained by defeating a control.

## 6. What the audit says, unchanged

| Check | Result |
|---|---|
| `validateProductPublish()` over the file | 56,769 checked, **0 blocked** |
| Import into a clean database | 56,769 created, **0 refused** (with images resolvable) |
| Rows carrying `status=published` | 56,769 |
| Missing category / brand / image / recommendation / affiliate link | 0 |
| Duplicate slugs / duplicate titles | 0 |
| Tests / typecheck / lint | 3,119+ pass · `tsc` clean · 0 errors |
| Distinct photographs needed | **53,487** |
| 403s from `img.tatacliq.com` | **every request, from this server** |

## 7. The honest limits, again

- One supplier photograph per product; the gallery is not invented.
- `rating` is 0 everywhere — no buyer reviews were copied in.
- Prices drift until the hourly sync.
- 14 rows have no `subcategory` (non-blocking).
- If a volume's manifest names a file no volume holds, **that is reported** —
  the count is in `download-report.json`, not swallowed.
