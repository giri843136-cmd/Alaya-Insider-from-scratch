# Getting the import fixes onto the live host

Everything below is already in `main` (`d3cc02f`). This is the host-side half:
what to do on the server after pulling, in the order that stops the most common
failures first.

Owner report these fixes answer: *"its not importing"* / *"still i cant able to
import products"*, on an Admin → Products → Import page that rendered normally
and answered with a red error toast.

---

## 1. Deploy, then restart the app

Pull `main` (≥ `d3cc02f`) and **restart the Node app**, not just the site.

`next start` loads `.next` at boot, so a running process keeps serving the old
build no matter what has been pulled — a restart that is skipped looks exactly
like "the fix did nothing".

## 2. Set the import memory budget (one time)

There are now **two** ways to record it. Both store a number a human read off
the host; neither invents a default, and with neither the gate refuses.

**A — from inside the panel (no hPanel access needed).** Open
**Admin → Products → Import** while the gate is closed. The amber banner shows
the container ceiling Node can measure, the process's current serving baseline,
and a suggested figure; type the number, tick the confirmation, press
**Record limit**. Stored in `site_settings.import_mem_budget_mib`, and System
Health reports which source is in force.

**B — hPanel → Advanced → Environment Variables → `IMPORT_MEM_BUDGET_MIB`.**
This one wins over anything recorded in the panel, always.

- Value in **MiB of total process RSS**, set *below* the host's real memory
  limit (a 512 MB container: `300`; a 1 GB container: `600`).
- It is an environment variable, **not a file** in this app, and there is no
  built-in default: the gate refuses to write into a database whose ceiling
  nobody measured.
- Without it, **every** upload — Preview included — returns HTTP 413 and Apply
  stays locked.

Verify: **Admin → System Health** shows *Product import — Ready, memory budget
N MiB* and the source it came from (`env` or `recorded in panel`). If it shows an amber *Blocked* tile, the variable is not reaching the
process (check it was saved for the right environment, then restart).

## 3. Import the car charger

Two working routes — pick one:

| Route | File | Notes |
|---|---|---|
| **Brand first** (better) | `product-research/import/kenhao-67w-3-port-car-charger.csv` | Admin → Brands → add `KENHAO` (slug `kenhao`) **first**. The importer refuses unknown brands by ruling (P4) and never auto-creates one. |
| **No brand needed** | `product-research/import/kenhao-67w-3-port-car-charger-no-brand.csv` | Imports into any catalogue as-is, `brand_id` empty. Create the brand afterwards and re-import the branded file — the ASIN match attaches it without a duplicate. |

Then: **Admin → Products → Import** → choose the file → **Preview (writes
nothing)** → check it says *1 row, 1 would-create* → **Apply import**.

Re-running either file is safe: the ASIN (`B0CRY1MG68`) is the stable key, so a
second run reports *matched existing product by asin — updated in place*.

## 4. If the panel answered "Unauthorized"

Fixed in `d3cc02f` — the panel sends both the cookie and the token in
`localStorage`, and the bearer token used to win outright, so a stale
`localStorage` token 401'd every admin **write** while pages kept loading.

On a host still running older code, the same-state workaround is immediate:
**DevTools → Application → Local Storage → delete `auth_token` → reload.**
The cookie takes over and import works.

---

## What "not importing" can say, and what each one means

The import page now keeps a refusal on screen (persistent red panel, with a
Copy button) instead of a four-second toast.

| Message | Layer | Meaning |
|---|---|---|
| `Import refused: the host memory limit is unknown — IMPORT_MEM_BUDGET_MIB is not set` (413) | memory gate | step 2 — either route |
| `Unknown brand "KENHAO" — create it in the admin first` | row rule (P4) | step 3, brand-first route or the no-brand file |
| `File refused: missing required column "name"` (422) | file shape | the 49-column *reading* sheet (`…-full.csv`) is not importable — it has no `name`/`category` header. Use one of the two files in step 3. |
| `Unauthorized` (401) | session | step 4 |
| `Request failed (HTTP 5xx)` | server | nothing was written; check Admin → System Health, then the app log |

## Verification after the deploy

1. **Admin → System Health** → *Product import — Ready, memory budget N MiB*.
2. **Admin → Import** → Preview the file → counts render, Apply unlocks.
3. Product page loads: `/product/kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a`.
4. System Health counts increase by one.

Nothing in this flow requires the brand page, prices, ratings or images — the
row carries our own words and the ASIN only; Amazon-owned data stays out of the
catalogue (see `product-research/internal/verification-us.csv`).

---

## Images open on one device and not on another

That is not a device problem. It is almost always one of these two, and the
panel can now tell you which.

**1. The files are not on that deployment.** The catalogue row travels in the
database; the picture travels with the build. A host that never received
`public/images/products/…` renders the page and 404s on the `<img>`.

→ Open **Admin → System Health → Product images**. It lists every reference that
does not resolve on *this* host, by path. If it lists them, the deploy did not
carry `public/images/` — pull the commit that added the images and rebuild.

**2. The optimizer cannot run on that host.** Next serves pictures through
`/_next/image?url=…`, which needs `sharp` (correct platform binary), AVIF
support and room in the request budget. When it fails, every `<Image>` breaks on
every device while the files themselves are perfectly fine.

→ Test it directly: open
`https://<your-domain>/images/products/kenhao-67w-3-port-car-charger/kenhao-67w-car-charger-angle.jpg`
(raw file, must be an image) and
`https://<your-domain>/_next/image?url=%2Fimages%2Fproducts%2Fkenhao-67w-3-port-car-charger%2Fkenhao-67w-car-charger-angle.jpg&w=1080&q=75`
(the optimizer, must also be an image).
If the first works and the second 500s, set **`IMAGE_UNOPTIMIZED=1`** in hPanel
environment variables and restart: `next/image` will emit the original file URLs
instead of `/_next/image`. Pictures load everywhere again — bigger, but present.

Both URLs, verified on a healthy build:

| URL | Expected |
|---|---|
| `/images/products/kenhao-67w-3-port-car-charger/kenhao-67w-car-charger-angle.jpg` | `200 image/jpeg` · 194,792 B |
| `/_next/image?url=…angle.jpg&w=1080&q=75` | `200 image/jpeg` · 69,939 B (WebP/AVIF negotiated) |

---

## "It works here but not on other devices" — settle it in one line

The page is server-rendered with conservative CSS, so a browser is rarely the
difference. **Which build answered** usually is: a phone on mobile data can
reach a different host or a CDN edge running an older build, or hold a cached
page, while the machine next to the origin sees the new one.

Open this on **both** devices — same URL, no login needed:

```
https://<your-domain>/api/version
```

```json
{ "sha": "1bbc606…", "builtAt": "2026-11-26T17:49:51.434Z", "node": "v22.22.3",
  "products": 21, "images": { "ok": true, "checked": 23, "missingCount": 0 } }
```

| What you see | What it means |
|---|---|
| **Same `sha` on both** | Both devices have the same code. The difference is rendering — send me the page URL and what the screen shows. |
| **Different `sha`** | One device is on an older build: a stale cache, a CDN edge, or a second host. Purge the cache / redeploy, then compare again. |
| **`images.ok: false`** | That host is missing files from `public/images/…` — the deploy did not carry them. `missingCount` says how many. |
| **404 / no JSON** | That host is not running this build at all (older deploy), so the endpoint does not exist there yet. |

The answer is `Cache-Control: no-store` on purpose: a cached copy of "which
build are you" would answer nothing.

---

## Why no images appear on the live host (both the site AND the admin)

The admin renders thumbnails with a plain `<img src="/images/…">` — it does not
go through Next's optimiser. So when **both** the storefront and the admin show
no pictures, the files themselves are not on that host. It is not a browser, not
a device, and not the optimiser.

`public/images` is **235 MB** in this repo:

| Path | Size | Files | What |
|---|---|---|---|
| `public/images/categories` | **233 MB** | 918 | department / category art |
| `public/images/products` | **2.9 MB** | 113 | product photography |
| `public/og-default.jpg` | 64 KB | 1 | social card |

A deploy pipeline with an upload cap, a ZIP limit, or a "source only" mode drops
that tree silently: the app runs, every page renders, and every picture 404s.

### Check it in ten seconds

```
https://<your-domain>/api/version
```

```json
{ "sha": "…", "products": 21, "productImageFiles": 113,
  "images": { "ok": true, "checked": 23, "missingCount": 0 } }
```

- `productImageFiles: 0` → the deploy never carried `public/images/products`.
- `images.ok: false` with paths listed → those specific files are missing.
- `productImageFiles: 113` and `images.ok: true` → the files are there; the
  problem is elsewhere (cache, CDN, or the browser).

### Fixing it

1. **Best:** deploy with `git pull` on the host, which carries the whole tree,
   then restart the app.
2. **If the pipeline cannot carry 235 MB:** upload `product-images.zip`
   (2.4 MB, 113 files, just the product photography) into `public/` and unzip
   so it becomes `public/images/products/…`. Category art can follow separately.
3. Re-open `/api/version` — `productImageFiles` must stop being 0 before any
   other diagnosis makes sense.
