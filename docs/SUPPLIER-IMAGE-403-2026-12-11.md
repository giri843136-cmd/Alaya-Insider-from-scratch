# When a supplier CDN refuses this server — HTTP 403 (2026-12-11)

## The symptom

The Tata CLiQ import (83 rows) reported:

```
Image links found in this file: 408. Copied into your media library: 0 new,
400 failed, 8 waiting for the next run — 408 still unresolved.
… the image host answered HTTP 403
```

The same URLs open fine in a browser, and the permission is not in doubt (it was
granted on 2026-12-11). So this is not a permissions problem.

## The cause

**Hotlink protection.** `img.tatacliq.com` sits behind an edge that checks the
request's `Referer` and `User-Agent`. A browser sends both; this server sends
`User-Agent: AlayaInsiderImport/1.0` and no `Referer`, so the edge answers 403
for every image. Ajio's CDN (`assets.ajio.com`) does not do this, which is why
the Ajio import worked and this one did not.

Nothing about the import was wrong. The refusal was honest: the site could not
hold a file it could not fetch.

## The remedy, now built in

`all-gallery-images-83-FLAT-WEBP.zip` (408 webp files + `manifest.csv`) was
already in the owner's Drive — downloaded from a browser and validated. The
import accepts that archive as a second optional part:

```
POST /api/admin/products/import?preview=1
  multipart/form-data
    file    = the CSV being imported
    images  = the zip of pictures
```

`src/lib/supplier-image-archive.ts` reads it. The rules it keeps:

| Rule | Why |
|---|---|
| Files are bound to links by the **archive's own `manifest.csv`** (`flat_file_webp` → `source_url`) | A wrong photo on the right product is the one error that survives review. Filename arithmetic would cause it; a manifest cannot. |
| A zip **without** a manifest is refused by name | Guessing is worse than stopping. |
| Every file must pass `detectSafeImageMime` | A zip of HTML error pages is refused, not stored as a product photo. |
| The link must still be on the allowlist | An archive is a different **transport**, not a way around provenance. |
| Stored under the key the download path uses (`supplierImageKey`) | A later successful fetch **reuses** the file instead of writing a second copy. |
| Read **before** the download pass | Same reason: no duplicates, and the picture is on disk before any fetch is attempted. |

No zip dependency was added: `zlib` is built in, and the reader is
central-directory driven (local headers may carry zero sizes), bounded before
inflating, and tested against a fixture written by Python's `zipfile` so a bug
shared between reader and test cannot hide.

## Provenance wording

Files supplied this way are recorded as **`owner-supplied-archive`**. That value
is NOT one of the three recorded lawful-provenance tokens the product column
accepts; it exists so an auditor reading the media row can tell a
browser-downloaded file from one this server fetched itself. If a batch needs the
products to pass the publish gate, the image cell must carry
`image_source=supplier-permissioned` — which it already does, because the
permission was granted and the files are the supplier's own listing photographs.

## The general rule

Do not add headers to defeat hotlink protection. Spoofing a `Referer` to get
past a supplier's edge is circumventing a technical control, and a permission to
*use* a photograph is not a permission to *bypass* the shop's delivery rules.
Downloading the file the way a customer would, and uploading it, is honest and
works.

## Still open

- The 8 images deferred by the per-run 400-download ceiling are irrelevant when
  the archive supplies all 408; the archive is read before the ceiling applies.
- Multi-source sync: **now built** (2026-12-11) — see
  `docs/MARKETPLACE-MULTI-SOURCE-2026-12-11.md`. The hourly pass walks every
  registered source (Ajio, Tata CLiQ), and a source with no feed address refuses
  by name instead of being silently skipped.

## A trap worth remembering: `*.zip` is Git LFS here

`.gitattributes` sends every `*.zip` to Git LFS, and CI checks out with
`lfs: false`. So a committed `.zip` fixture arrives in CI as a **pointer file**,
which changes its bytes and makes the source-identity bake read the tree as
dirty:

```
[build-identity] tree is dirty: leaving the committed identity alone
source identity INVALID: .build-identity.json was baked from a DIRTY tree
```

That failed run 48556481428 on a change that had nothing to do with identity.
The guard fixture is therefore committed as `tatacliq-archive-sample.zip.b64`
(base64, plain text, never intercepted) and decoded in the test. If you ever
need a binary fixture, use that form unless LFS is turned on for CI.
