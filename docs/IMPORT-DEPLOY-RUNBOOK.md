# Getting the import fixes onto the live host

Everything below is already in `main` (`d3cc02f`). This is the host-side half:
what to do on the server after pulling, in the order that stops the most common
failures first.

Owner report these fixes answer: *"its not importing"* / *"still i cant able to
import products"*, on an Admin → Products → Import page that rendered normally
and answered with a red error toast.

## Product CSV template — complete editor field coverage

The downloadable sample is generated from the same `IMPORT_COLUMNS` contract
used by the parser. It includes the editable product fields, not a separate
reduced example:

- **Identity and placement:** name, slug, brand, department, category,
  subcategory, SKU — the same three levels, in the same order, as the product
  editor (a sheet without `department` imports exactly as before).
- **Internal catalogue values:** current price (internal only; not rendered
  publicly), previous price, currency, rating and review count.
- **Merchandising:** Featured, Trending, Editor's Pick and product status.
- **Editorial:** short description, Why We Recommend, Best For, benefits,
  specifications, pros, cons, buying advice and Full Description (HTML).
- **Review basis:** test period, reviewer name, reviewer date, test method and
  verdict.
- **Shopping links:** Global and India active/link/network/tracking ID/CTA
  label, plus the US Amazon.com affiliate URL. The US ASIN is extracted from
  its Amazon.com product URL automatically. Global and India Amazon URLs also
  populate the matching ASIN identity when recognizable.
- **SEO and media:** SEO title, meta description, canonical URL, focus keyword,
  primary image, image source, gallery images, thumbnail and image alt text.

**Cell formats:** use `|` between pros, cons, tags and gallery image paths;
use `;` (or newlines inside a quoted CSV cell) between benefits; use
`Label: Value|Label 2: Value` for specifications. A Full Description cell may
contain HTML and line breaks when the spreadsheet exports it as a quoted CSV
cell. Commas and quotation marks inside cells must be CSV-escaped by Excel or
Google Sheets.

**Image and link rules:** product image paths must be local to the site (for
example `/images/products/example/main.webp`), not copied from a product
listing. Record image source as `owner-photographed`, `owner-generated` or
`supplier-permissioned`. Global and India affiliate links must be absolute
HTTP(S) URLs; the US Shopping field accepts Amazon.com links only. The
`current_price` value remains internal and is not rendered publicly.

**Existing product updates:** an ASIN match updates the existing product.
Columns absent from a CSV leave their stored values unchanged; a column
present with an empty cell explicitly clears that field. A supplied slug may be
custom, but it must be lowercase letters/numbers separated by single hyphens
and unique; it updates the product URL only when the slug cell is nonblank.
An omitted or blank slug preserves the existing URL. Existing `asin`,
`india_asin` and `us_asin` columns remain supported. Older ASIN-only files
still derive Amazon destinations; files containing the dedicated Global,
India or US URL columns only change the destinations explicitly supplied.
New non-Amazon affiliate URLs can be imported without an ASIN. New rows default
to `draft`; the status column also accepts `in_review`, `ready`,
`published`, `archived`, `out_of_stock` and `expired`.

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

---

## "sometimes it shows, sometimes it doesn't" — one edit, several devices

Owner report (2026-11-26): *"details are not sinking each other. some times product is vesibling some times its not vesibling on other devices … what ever the changes i will make on admin pannel it as to sink all over at once it should not change."*

Two unrelated faults produce that exact sentence, and they need **opposite** repairs. Do not guess — measure.

### Step 1 — ask the server, don't ask the browser

Open `https://<domain>/api/version` on **both** devices and compare `content.fingerprint`:

| What you see | What it means | Repair |
|---|---|---|
| Same `sha`, same `content.fingerprint`, pages still differ | a page that device has not reloaded (back/forward cache, a tab open since before the edit) | reload; nothing is wrong server-side |
| Same `sha`, **different** `content.fingerprint` | **two servers, two databases** — the edit landed in one SQLite file and is simply not in the other | this is the dangerous one: see "one database or several" below |
| Different `sha` | one device is on an older build (edge copy, second host, old deploy) | redeploy/restart the host, or purge the edge |

`content.fingerprint` is a 12-hex-char hash of everything an operator edits — name, price, status, slug, category and brand names, and each row's `updated_at`. Any real save moves it; a no-op re-save does not. `content.latestWrite` is the newest `updated_at` in the catalogue, so you can see *when* the last write that reached that host happened.

### Step 2 — the cache floors, now removed

Until this change, catalogue HTML answered:

```
Cache-Control: public, max-age=0, must-revalidate, s-maxage=300, stale-while-revalidate=86400
Surrogate-Control: max-age=300, stale-while-revalidate=86400
```

That let **any** shared cache (CDN edge, corporate proxy, carrier proxy) hold a product page for five minutes and then serve it *stale for up to a day*, while the browser that made the edit — it carries `auth_token`, so it got `no-store` — looked freshly correct. Which copy a device received depended on which proxy answered. That is the "sometimes visible, sometimes not" report, exactly.

Catalogue HTML now answers:

```
Cache-Control: private, no-cache, max-age=0, must-revalidate
CDN-Cache-Control: no-store
Surrogate-Control: no-store
```

- `private` — no shared cache may store it
- `no-cache` — the browser may keep it but must revalidate before every reuse, so back/forward cannot pin a pre-edit price
- `CDN-Cache-Control` / `Surrogate-Control` — the two headers Cloudflare/Vercel and Fastly/Akamai believe **over** `Cache-Control`

Images keep their long cache (`s-maxage=86400`): they are content-addressed — every admin upload gets a fresh UUID filename, and the committed `public/images` files are immutable — so an image URL never means two different pictures.

### Step 3 — purge on write

Every catalogue write (product create/update/delete, category and brand writes) calls `revalidateCatalogue()` (`src/lib/revalidate.ts`), which purges the whole route tree and tells the open client routers that every route they hold is stale. This covers the pages that still carry a `revalidate` window (legal pages, some listings) and the operator's own tab.

### Step 4 — one database or several

If `content.fingerprint` differs between two devices, the host is running **more than one process with its own SQLite file** — separate containers, a serverless deployment with an ephemeral filesystem, or two hosts behind one domain. No cache setting can reconcile that: the second copy was never written.

- A single container with a mounted volume: put `DATABASE_PATH` on the volume and restart **one** instance.
- A serverless platform (writes to `/tmp` are per-instance and lost): SQLite cannot be the store there. Move to a networked database, or the panel will keep "saving" edits that vanish.
- Rolling deploy: `instance.pid` / `instance.startedAt` in `/api/version` shows two processes behind one hostname; that is expected for a minute, not a permanent state.

### What "sync at once" can and cannot mean

A save is visible to the next request any server serves — that is now guaranteed, with no cache floor and a purge on write. It cannot reach a page that is **already open** on another device without that device reloading or navigating; no origin can push into an open tab. If the owner wants push, the honest answer is a reload, not a hidden refresh.

---

## "products: 0" — the live host has no catalogue at all

A live host answered this on 2026-11-26:

```json
{"sha":null,"builtAt":null,"node":null,"environment":"production","servedBy":null,
 "products":0,"images":{"ok":true,"checked":0,"missingCount":0},"productImageFiles":110,
 "content":{"fingerprint":"64d025348216","products":0,"published":0,
            "categories":452,"brands":0,"latestWrite":"2026-11-26T18:59:35Z"},
 "instance":{"startedAt":"2026-11-26T18:59:34.977Z","pid":3748499}}
```

Read it in this order:

| Field | Value | Meaning |
|---|---|---|
| `products` | `0` | **the whole story** — the database on this host has no products, so no page can show one |
| `categories` | `452` | the taxonomy is compiled into `src/`, so it comes back every boot regardless |
| `latestWrite` | boot + 1s | the only write this database has ever had is its own boot seeding |
| `productImageFiles` | `110` | the images **are** deployed — this was never an image bug |
| `sha` | `null` | the build marker was not in the artifact, so the host could not name itself |

### Why

`data/alaya.db` is gitignored (correct — it is a database, not source). The
catalogue that *does* ship is `data/seed/catalogue.json`, and the boot loader
read it **from disk**. A deploy that carries `.next` + `public` + `node_modules`
has no `data/` at all, so the loader returned `reason: 'no-seed-file'` and the
host booted empty while every page rendered perfectly.

### Fixed in the build

- `src/lib/seed-catalogue.ts` imports the same tracked JSON **statically**, so
  webpack inlines it into the server bundle. Disk first (an operator can still
  drop in a file), bundle as the fallback that always ships.
- `/api/version` now reports **why**:

  ```json
  "seed": { "fileOnDisk": false, "bundled": true,
            "lastRun": { "seeded": true, "reason": "loaded", "source": "bundled",
                         "counts": { "brands": 6, "products": 21, "collections": 3 } } }
  ```

  and a plain-English `warning` when `products` is `0`.
- `sha` is no longer allowed to be `null` on a normal build: `next.config.mjs`
  compiles `BUILD_SHA` / `BUILD_TIME` into the bundle at build time, so even a
  host that runs `next build` itself — or ships a partial `.next` — can still
  say which build it is. `buildSource` says whether the value came from
  `marker`, `bundle`, or `none`.

Verified by removing `data/` entirely and booting a fresh database: 21 products,
6 brands, 3 collections, 3 articles, 2 comparisons, 40 affiliate links — served
`source: "bundled"`, storefront rendering.

### Still true, and still the owner's decision

A host whose filesystem is **ephemeral** (serverless, container without a volume)
loses `data/alaya.db` on every restart. The seed makes it *look* right after a
boot, but anything typed into the admin disappears with the next restart, and
two instances will disagree — that is what `content.fingerprint` in
`/api/version` detects. For durable edits the host needs a real volume, or the
Postgres backend the repo already supports:

```
DB_BACKEND=postgres DATABASE_URL=postgres://…   # schema: db/postgres/schema.sql
```

---

## "I import, and then I have to ask for a change" — the loop, closed

Owner (2026-11-26): *"make sure i cant request you to make changes for every time when i will import products. what ever i will do on admin that should be the final everywhere same should run."*

### What a CSV can now carry

The import contract used to stop at `seo_description`. Every field below was
editable in the panel and **impossible to import**, so a product had to be
finished by hand — or by asking for a code change. All are optional columns:

| Column | Format | Notes |
|---|---|---|
| `gallery_images` | `url1\|url2\|url3` | stored as the gallery array |
| `thumbnail` | one URL | card image |
| `image_alt` | text | falls back to the product name |
| `previous_price` | number | the struck-through price |
| `canonical_url` | absolute `http(s)` URL | a value that is not usable is **refused**, not stored |
| `focus_keyword` | text | the SEO target |

An old 26-column file still imports unchanged: absent cells keep the stored
value on update and stay empty on create, exactly like the panel.

### What an import now does

An import is a catalogue write like any other. Both paths — one transaction and
the sliced batch — invalidate the search index and the route cache, so
autocomplete and every page see the new rows on the next request. The same is
true of restore, bulk-restore, Amazon link fixes and category writes.

### Making the panel the shipped catalogue (no script, no developer)

**Products → Download snapshot** gives you the exact seed file.
**Products → Save snapshot on server** writes `data/seed/catalogue.json` on the
host that is serving you — the file the boot loader reads *first*, before the
copy bundled into the build. It re-reads what it wrote and refuses to report
success if the file does not parse.

Verified end to end: save the snapshot from the panel, boot a **fresh empty
database**, and it comes up with 21 products, 6 brands, 3 collections, 3
articles, 2 comparisons and 40 affiliate links — `seed.lastRun.source: "disk"`.

If the host wipes its filesystem on restart, the server-side save lasts until
then; **download** the file and commit it as `data/seed/catalogue.json` instead,
and the bundle carries it forever.

---

## The data-flow map (admin save → public page) and every place it can break

```
Admin panel (ProductEditor / any editor)
   │  writeAdmin() — sends the whole form + expected_updated_at
   ▼
API route  (middleware: /api/admin/* → no-store, admin session required)
   │  validation → 400 / 403 / 409 (stale tab) / 422 (publish blockers)
   ▼
SQLite (data/alaya.db, or Postgres when DB_BACKEND=postgres)
   │  one statement per write; the row is read back after it
   ▼
invalidateContent(area) + invalidateSearchIndex()
   │  revalidatePath('/', 'layout') + the area's paths
   ▼
Public page — every (public) page is force-dynamic, so it re-renders per request
```

Where it used to break, in the order the owner would notice:

| # | Break | Symptom | Fixed |
|---|---|---|---|
| 1 | Shared caches allowed to hold HTML (s-maxage=300 + SWR=86400) | product appears on one device, not another | middleware: `private, no-cache` + CDN/Surrogate `no-store` |
| 2 | Most write routes invalidated nothing | "I changed it, the site still shows the old value" | `invalidateContent(area)` on all 16 content routes |
| 3 | Import invalidated nothing | new products missing from autocomplete | import calls both invalidators |
| 4 | A stale tab's save overwrote a newer one | "my change reverted itself", no error | 409 conflict token, ms-resolution `updated_at` |
| 5 | Boot re-populated hard-coded SEO copy | edited titles revert on restart | fill-only `CASE WHEN … = ''` |
| 6 | Deploys shipped no `data/` | `products: 0` on the live host | seed inlined into the bundle |
| 7 | Only a developer script could ship the catalogue | every re-import needed a code change | panel snapshot export / save-on-server |

### Using the conflict guard

The editor sends `expected_updated_at` automatically. A 409 means somebody saved
this record after you opened it: **reload, then re-apply your change**. Nothing
was overwritten. A payload without the token is never checked, so scripts and
imports keep working exactly as before.
