# FINDINGS — Batch 2 re-verification passes (2026-09-21)

Owner-defined format: six passes, each run as a human would, each returning FINDINGS ONLY —
ranked, with the live observation pasted next to every claim. No fixes in these commits.
Deploy evidence for every observation: `x-app-rev` + build marker, both reading the commit
shown under each pass header. No adjectives without a command output beside them.

---

## PASS A — anonymous visitor on a phone, no cache, no login

Method: iPhone Safari UA (`Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 …)`), fresh curl per
request (no cookie jar, no cached anything), plus headless Chrome `--window-size=390,844`
(post-hydration DOM) where the server HTML and hydrated DOM differ. Deploy evidence at
time of every fetch below: `x-app-rev: 8e9ca59` (read 08:02:05Z and again on the 404 route).

### A1 — BLOCKER: `/products` serves ZERO products without JavaScript

Server HTML carries no product links at all; only after client hydration do 20 appear.

```
curl -sS -A "$UA" https://alayainsider.com/products          -> 200, 35,852 bytes
  grep -oE 'href="/product/[^"]+"'                           -> 0 matches
headless Chrome dump-dom (390x844, virtual-time 12000ms)     -> 54,646 bytes
  grep -oE '/product/[a-z0-9-]+' | sort -u                   -> 20 products
```

Impact: a no-JS visitor (and every crawler that does not execute JS) sees an EMPTY product
listing; on a slow phone the first paint of the site's main listing page is blank. Home and
`/category/home` DO server-render their product links (6 and 9 respectively), so the listing
page is the outlier. Cross-ref: this same observation is input to pass E (indexability).

### A2 — BLOCKER: `/category/fashion` is empty even AFTER full hydration

A top-nav category (linked 4x from home) has no products at all — not a rendering issue,
an empty inventory behind a promoted navigation link.

```
home hrefs: href="/category/fashion" x4
headless Chrome dump-dom of /category/fashion, post-JS product links -> 0
```

Impact: an anonymous visitor clicking "Fashion" from the nav lands on a page with nothing
on it. (Sibling category `/category/home` serves 9 server-rendered product links.)

### A3 — HIGH: category image `home.jpg` serves 200 with ZERO bytes

The host serves an empty image where the repo file is 211 KB — a deploy/upload defect,
not a repo defect (file on disk is intact).

```
prod:  curl -o /dev/null -w '%{http_code} %{size_download}B type=%{content_type}'
         https://alayainsider.com/images/categories/home.jpg
       -> 200 0B type=image/jpeg
repo:  ls -la public/images/categories/home.jpg -> 211018 bytes (Aug 21 14:55)
```

Impact: broken/blank image wherever `home.jpg` is referenced. All other sampled images
were not individually probed — this pass flags the class: verify every referenced image
returns nonzero bytes (recommended owner/host check, or a follow-up pass).

### A4 — MEDIUM: home page has no `<h1>`

```
curl -sS -A "$UA" https://alayainsider.com/ | grep -oE '<h1[^>]*>' -> 0 matches
(product and category pages DO have h1, e.g. "Le Creuset Dutch Oven 5.5 Qt")
```

### A5 — MEDIUM: 404 page wears the homepage title, no h1

```
curl /this-page-does-not-exist-xyz -> 404, 19,510 bytes
  <title>Alaya Insider — Better Products. Better Choices.</title>   (generic home title)
  <h1> -> NONE
Headers: x-app-rev: 8e9ca59 PRESENT (canary covers the 404 route)
```

Impact: a mistyped URL gives a dead end with no wayfinding text of its own.

### Observed-good (negative findings — checked, nothing found)

- 11 paths crawled anonymous: `/`, `/products`, 2x `/product/*`, 2x `/category/*`,
  `/brands`, `/collections`, `/journal`, `/journal/best-kitchen-essentials-2024`,
  `/compare`, plus one deliberate 404 — every real page 200 with a sensible title.
- Viewport meta present (`width=device-width, initial-scale=1`).
- Home HTML carries zero `undefined` / `NaN` / `[object` / `ERR_` markers.
- Home exposes a full nav: products (incl. `?sort=popular`, `?editors_pick=true`),
  journal, collections, 6 categories, 6 product cross-links, policy pages.
- Security headers intact on every sampled response (established earlier this session
  against `x-app-rev: ead4dfa`; unchanged policy).

---
*(passes B–F append below, one per commit, same rules)*

## PASS B — a buyer deciding whether to click out

Method: every public page fetched (`x-app-rev: 6900dda` at fetch time), scripts/styles
stripped, one sentence per line; claim-shaped greps (commerce verbs, order/shipment words,
refund/return/warranty, payment, stock, guarantees, price-accuracy promises, testing
overclaims) run over ALL 20 sitemap product pages + 16 other public pages. Line numbers
below refer to the tag-stripped text dumps of this pass (sentence text quoted verbatim,
which is the durable locator).

### B1 — HIGH (TASK 15's named target, still live): "Honest Review" overclaim

TASK 15 ("remove 'Honest Review'/testing overclaims") is open in the queue; pass B
confirms the phrase is still served:

```
muji-aroma-diffuser  <title>:  "Muji Aroma Diffuser — Honest Review | Alaya Insider"
journal/aesop-skincare-review <title> + h1 (dump lines 1, 19, 21):
  "Honest Review: Aesop Skincare Range"
home.txt:160 + journal.txt:32: card labels "Honest Review: Aesop Skincare Range"
```

Why it matters: "Honest Review" asserts hands-on verdict authority for affiliate content
that discloses "We may earn a commission…" on the same page. Not a commerce-verb blocker
(implies nothing about orders/payment/delivery), but it is the credibility overclaim
TASK 15 exists to remove, and it is cited in 6 live surface references.

### B2 — LOW/MEDIUM: "Buy-It-For-Life" positioning in product title

```
le-creuset-dutch-oven <title>: "Le Creuset Dutch Oven 5.5 Qt — Buy-It-For-Life | Alaya Insider"
body: "Home cooks who want buy-it-for-life cookware"
```

Editorial durability positioning, not a site-service promise — outside the owner's blocker
class, flagged for TASK 15's judgment alongside B1.

### B3 — Observed-good: the only price sentence on any product page is a DISCLAIMER

```
every sampled product page (e.g. p-lc.txt:41,47,50):
  "We don't publish prices here — Amazon's price changes constantly. Tap to see
   today's price and availability."
```

The site explicitly disclaims price accuracy and routes the buyer off-site for the live
number. CTA labels are "Buy on Amazon" / "Check price on Amazon.in/.com" — no native
checkout is implied anywhere.

### B4 — Observed-good: zero commerce-verb, guarantee, or stock claims sitewide

Full sweep output: all 20 product pages returned "clean" on the combined
commerce/guarantee/testing grep except the B1 title hits; 16 other public pages likewise.
No "we ship/deliver/process/sell", no "your order", no refund/return/warranty text, no
"in stock", no "best/lowest price", no "updated daily", no "we tested"/"hands-on" body
claims. Affiliate disclosure present on product pages (p-lc.txt:88: "We may earn a
commission from qualifying purchases… This does not affect the price you pay.").

---
*(passes C–F append below, one per commit, same rules)*

## PASS C — a content editor doing a full day's work

Method: local production boot (`next start`, port 3112) against a THROWAWAY COPY of the
real schema (`data/alaya.db` → temp scratch), admin session via seed credentials
(never printed), every step executed as the real routes receive them; prod admin was
touched ZERO times. Findings only — no code changed in this commit.

Environment finding (not counted against the editor-day): the repo's local `.env`
`AUTH_SECRET` is byte-identical (hash-verified) to `DEV_FALLBACK_SECRET`, the sentinel
literal published in `src/lib/auth-secret.ts` — the same 49-char length as the leaked
prod value. If prod's value equals the sentinel, session signing is broken by a public
constant; if it merely matches the leaked tarball value, that is the known burn. Either
way the rotation ruling's bar is now explicit: the new value must differ from BOTH the
leaked value and the source-tree sentinel.

### C1 — BLOCKER (the owner's brand bug, reproduced exactly)

The product editor sources brand options from `GET /api/brands`, whose rows carry NO id
(`name,slug,description,is_featured,logo,product_count,seo_title,seo_description,
website_url` — ids omitted; public `/api/categories?admin=true` DOES carry ids, 48 rows).
Any submission wired to that list fails FK validation:

```
POST /api/admin/products {"brand_id":"pass-c-brand"} (slug) -> 400
  field_errors.brand_id: "Selected brand does not exist — choose a brand from the list"
POST /api/admin/products {"brand_id":"Pass C Brand"} (name) -> 400 (same message)
POST /api/brands (admin, real POST) -> 201 {"id":"c5c3fa6e-…"}   (ids exist server-side)
product create with a REAL brand id -> 201                          (FK contract is fine)
```

The message instructs the editor to choose from the very list whose every option fails.
Root cause is the wiring (no id-bearing brand option source), not user error. No
`/api/admin/brands` twin exists in the tree; the write-namespace guard did not catch the
READ because it scans NON-GET calls only (its own documented pattern) — the admin page
fetches `GET /api/brands` through `adminFetch`, which the allowlist rule never examined.

### C2 — HIGH: two admin save paths present as NOTHING on failure

```
PUT /api/articles/<id> {"subtitle":"…"}            -> 500, EMPTY body
  server log: SqliteError: NOT NULL constraint failed: articles.title
PUT /api/settings {"settings":{"k":"v"}} w/ malformed shape -> 500, EMPTY body
  server log: TypeError: Cannot convert undefined or null to object
  (correct shape works: {"settings":{…}} -> 200)
```

An editor who hits either sees only a failed save. The articles PUT is a whole-row
UPDATE: any partial payload NULLs every omitted NOT NULL column. (Hero-slides PUT has
the same whole-row pattern but defaults omitted fields — a silent-reset hazard of its
own: `status||'draft'`, `eyebrow||''`.)

### C3 — HIGH: brand editing is a 405 — no PUT handler at `/api/brands`

```
PUT /api/brands {"id":…,"name":…} -> 405 (route has no PUT export)
```

Meanwhile `/admin/brands/page.tsx` PUTs to `/api/brands/<id>` — which DOES work
(200, name validated). The flat-URL 405 is a dead endpoint the namespace audit should
note; page-level editing works.

### C4 — MEDIUM: publish gate is good design; discovery is the gap

Publish with an incomplete product -> 422 with named, recoverable blockers ("Primary
image is required", "Category is required", …, "At least one affiliate destination is
required") — a complete payload publishes 200. CSV import of 10 rows without ASINs
fails informatively per-row (`needs india_asin and/or us_asin`); with them, 10/10 land.
No silent failure found in either path.

### C5 — MEDIUM: misleading credential errors on the password surface

```
POST /api/auth/change-password {"currentPassword":…,"newPassword":…} -> 400
  (camelCase field names; server reads current_password/new_password)
```

A field-NAME mismatch on this route presents as "wrong current password" — a wrong
message AND a wrong mental model, and it burns a lockout counter for a mistake that is
not credential-guessing. The REAL rotation loop then verified clean with correct field
names: change 200 → old password 401 → new password 200 (sessions before the change
are invalidated; the earlier session lost admin writes as designed). Note: the restored
"original" seed password was REJECTED by policy — the seed value itself is weaker than
what changeOwnPassword enforces (a one-line owner item: the seed should meet the app's
own bar or rotation should be mandatory even absent the leak).

### C6 — Verified-working list (negative findings)

create draft 201; edit 200 (partial-PUT safe on products — status-only PUTs left
name/description intact); unpublish/archive/restore 200; image upload 201 (returns
`/api/uploads/<uuid>.png`); brand create/edit 200-201; category create 201; comparison
create 201 (fresh session; POST lives on public `/api/comparisons`, auth-gated);
hero reorder 200 with verified round-trip; settings round-trip 200 (nested body);
import 10/10 with valid ASINs; login/lockout/2FA-off path clean.

---
*(passes D–F append below, one per commit, same rules)*

## PASS D — a security reviewer with zero credentials

Method: local scratch boot only (prod touched ZERO times — no anonymous probes were sent
at the live site beyond the session's already-recorded header checks). All 56 route files
× {GET, POST} = 112 anonymous probes, plus targeted follow-ups. Recorded per the owner's
format: status code + JSON field NAMES for every route — values never captured. Full raw
sweep preserved in session temp (112 lines); the decision-relevant results follow.

### D1 — Observed-good (the headline): the anonymous wall is solid

```
/api/admin/* (10 probes incl. build/comparisons/products/import/snapshots) -> 401 all
users, media, settings, analytics, activity, system-health,
n newsletter + newsletter/export, affiliate-links, creators/* (5),
collections/[id], comparisons/[id], articles/[id], categories/[id],
upload (POST), uploads/[filename] (POST)                                   -> 401 all
cron trio (amazon-prices, geolite2, snapshot)                              -> 401 all
  (CRON_SECRET-gated; anonymous GET of cron/* is 401, not 405 — correct)
method mismatches across the tree                                          -> 405 (38 probes)
missing rows (products/brands/collections/pages/[slug], uploads/[file])    -> 404, generic messages
```

Zero authenticated-shaped data leaked anonymously anywhere in the sweep. Public 200s
return exactly the projected shapes (products: name/slug/names/seo/short_description —
no ids; comparisons: title/slug/descriptions/fields; search: three public collections).

### D2 — MEDIUM: three public routes answer malformed input with hard 500s

```
POST /api/auth/login    {} (no body)      -> 500 {"error":"Login failed"}
POST /api/contact       {} (no body)      -> 500, empty body
POST /api/newsletter    {} (no body)      -> 500, empty body
```

Invalid-INPUT reported as server-FAILURE. The same tree demonstrates the correct
contract (admin products: 400 with per-field messages; settings: 500 only on truly
unexpected shapes). 500s on bad input pollute error monitoring and mask real outages.

### D3 — LOW: `?admin=true` has three different meanings across public GETs

```
/api/categories?admin=true  -> honored: 6 public rows anon; 48 full rows WITH ids (session)
/api/products?admin=true    -> ignored (shape identical without flag)
/api/brands?admin=true      -> ignored
/api/collections?admin=true -> ignored
/api/articles?admin=true    -> 401 (flag treated as privileged request)
```

No leak found (the flag never widens anonymously), but one query parameter meaning
three things is drift the task-26/35b projection rules should eventually collapse.

### D4 — LOW: server-side fields on public 200s (recorded, no boundary crossed)

```
/api/collections  -> created_at, is_active, product_count
/api/hero-slides  -> ids + full slide config
/api/homepage     -> is_visible, is_dismissible, section internals
```

Display/config data, not credentials — listed because pass D records field names for
every public 200.

### D5 — Observed-good: uploads path traversal contained

```
/api/uploads/..%2F..%2F.env -> 400;  ..%2Fpackage.json -> 400
/api/uploads/....//package.json -> 308 -> /api/uploads/..../package.json -> 404
/api/uploads/%2e%2e%2fpackage.json -> 400        (all followed, none escaped)
```

### D6 — method-405 residue (dead endpoints, namespace-audit input)

`POST /api/brands` (no flat-URL PUT/POST-pair), `GET /api/creators/*` (only POSTs exist
on test/settings/onelink/cache), `GET /api/upload`, `POST /api/homepage` — 405s confirm
the surface matches its docs; noted for the batch-2 allowlist work.

---
*(passes E–F append below, one per commit, same rules)*

## PASS E — a search engine

Method: Googlebot UA, full sitemap (53 URLs) crawled — canonical, robots meta, h1 count,
JSON-LD parse-checked — then the reverse direction: every internal link found across all
53 pages re-fetched, hunting linked-404s and crawlable-but-unsubmitted pages. Deploy
evidence: canary `x-app-rev: 1b5a2c2` at crawl time.

Sitemap inventory: 53 URLs = 20 products + 14 category pages + 4 collections +
3 journal articles + 11 hub/policy pages. robots.txt: allows all, disallows
/admin/ /api/ /go/, sitemap pointer present.

### E1 — HIGH: ZERO canonical tags sitewide

```
all 53 sitemap pages: <link rel="canonical"> -> none (canon:- on every row)
crawlable duplicate-surface URLs, all 200, none canonicalized:
  /products?sort=popular   /products?editors_pick=true
  /journal?category=buying-guides|comparisons|how-to|ideas|inspiration|product-reviews|trends
```

Nothing tells a crawler which URL is authoritative; filter permutations are free to
compete with (and dilute) the canonical listing pages.

### E2 — MEDIUM: 49 live, linked, crawlable pages are NOT in the sitemap

Crawlable graph is ~100+ unique internal links; the sitemap submits 53. The missing
class: ALL child-category pages (/category/fashion/dresses|tops|co-ords|workwear|shoes,
/category/lifestyle/fitness|self-care|…, /category/travel/packing|travel-tech|…),
ALL 5 brand detail pages (/brand/aesop|away|bang-olufsen|le-creuset|muji),
/cookie-policy, /compare (linked from home nav). Every one returned 200. Net effect:
the site's own navigation promotes pages it never submits for indexing.

### E3 — MEDIUM: home page carries no h1 and no structured data

```
/ -> h1:0, ld:0   (every product page: h1:1, ld:1 [Product+Brand — valid]
                   every category: h1:1, ld:1 [BreadcrumbList — valid]
                   every article: h1:1, ld:1 [Article+Person — valid])
```

JSON-LD parse failures across the crawl: ZERO — the existing markup is valid. But the
site's front door has no WebSite/Organization schema and no h1 for the crawler's
top-level summary.

### E4 — Observed-good (negative findings)

```
LINKED-BUT-404 across the entire internal link graph: NONE
noindex on any sitemap page: none (53/53 indexable)
sitemap URLs returning non-200: none (53/53 = 200)
robots.txt: correct disallows, sitemap declared
```

Cross-ref: pass A2's empty /category/fashion — its 5 child pages ARE linked (and live)
while the parent serves zero products.

---
*(pass F appends below, one per commit, same rules)*

## PASS F — an infrastructure operator on the shared hPanel host

Method: real row counts read from a scratch copy of the prod schema (data/alaya.db,
Sep 19 snapshot); every performance number below is MEASURED on a local production boot
of the real tree (120 timed requests per configuration, `curl %{time_total}`), not
inferred. The 100× configuration was verified live before timing: the running process
was asked how many users it serves (`/api/users` → 100) — an earlier unverified run was
VOIDED and discarded when this check exposed an EADDRINUSE boot serving the 1-user
database. Local hardware ≠ host hardware; the deltas, not the absolute values, are the
finding.

### F1 — Real row counts (prod schema copy)

```
products 29 | categories 49 | brands 7 | articles 4 | collections 3 | comparisons 3
hero_slides 6 | affiliate_links 40 | affiliate_clicks 19 | activity_logs 31
users 1 | site_settings 30 | pages 4 | contact_submissions 1 | newsletter_subscribers 3
page_views 0 | search_logs 0 | amazon_clicks 0 | amazon_price_cache 0 | menus 0
```

### F2 — Snapshots: NEVER RAN

No `snapshots` table exists in the prod schema copy. The snapshot feature (TASK 19/31
territory, `/api/admin/snapshots`, cron wiring documented) has never executed against
this database. Zero point-in-time recovery exists today.

### F3 — Heap ceiling: NOT DOCUMENTED anywhere in the repo

Grep across TASK-QUEUE/RUNBOOK/DEPLOYMENT for heap/memory/RAM/mb: zero hits. The
operator cannot know the documented ceiling because it was never written down. The
shared-host reality (hPanel Node app, SQLite, single process) implies a modest limit
but the repo records no number — this is a documentation finding, flagged for TASK 31
whose DB-durability proposal already notes the constraint.

### F4 — MEASURED: per-request cost of the middleware active-user DB check

Same tree, same boot procedure, 120 timed requests each; session = logged-in request
(exercises hasValidSession's users-table lookup on EVERY request); anon = no cookie.

```
1 active user   (verified live: serves 1)
  session avg 12.59ms  max 103.06ms
  anon    avg 10.80ms  max  33.06ms
  => session-check overhead ≈ 1.79ms/request

100 active users (verified live: serves 100)
  session avg 13.38ms  max 114.25ms
  anon    avg 10.90ms  max  32.68ms
  => session-check overhead ≈ 2.48ms/request
```

Extrapolation from MEASURED deltas (not inference): the indexed-by-id lookup scales so
weakly that 100× the user table costs ≈ +0.7ms/request total (+0.007ms per user).
At current size (1 user) the check is ~1.8ms/request; at 100 users, ~2.5ms. Even at
100 logged-in users hammering every page, the check consumes <2.5ms — on a shared host
whose page budgets are dominated by SSR render time (10-12ms locally) and edge latency,
this is noise. The claims-enforcement DB check is NOT a capacity risk at 100× scale.

### F5 — Operator observations (facts, no fixes)

- Prod serves through the edge at ~10-13ms/request locally rendered; hcdn currently
  forces no-store everywhere (TASK 11 verdict), so the origin absorbs 100% of traffic.
- The DB is a single SQLite file with no snapshot history and no documented memory
  ceiling — the two operational unknowns an operator would ask about first.
- Validation/gate costs measured in pass C are per-write (not per-request) and do not
  appear in any hot path.

---
*End of Batch 2 — six passes complete. Findings-only ledger; fixes are queued, not
implemented, per the owner's no-fixes-in-batch-2 rule.*

---

# Brand-bug Step 3 — admin error-path sweep (2026-09-21)

Method: every persisting action's failure path probed live against a scratch
stack (real schema copy, local port 3112, session auth as the seed admin);
messages quoted verbatim from the API; data reality verified in SQLite after
each probe. Toast behavior taken from source (13 definitions inventoried).

## The finding class, not the wording: failure and success are indistinguishable

Every admin surface defines its own toast with a **3-second auto-dismiss** —
13 independent definitions, zero shared component (ProductEditor.tsx:78-82,
brands/categories/hero/homepage/users/settings/media/import at 3000ms,
amazon 3500ms, import page 4000ms, products list & articles inline variants).
The failure branches call the *same* `showToast(msg)` as success branches:

- `brands/page.tsx:32-49` — any 5xx → "Server error — please try again" (a
  status-class stub that names no field and no cause), shown 3s, then gone.
- `ProductEditor.tsx:95-166` — save/publish/unpublish/upload all end in the
  same 3-second toast; a 422 publish-blocker list and a 500 are equally brief.

Consequence (observed in code, and the never-disproven Add-Product failure
history now has its candidate proven): **a failed save and a saved product
look identical after three seconds**. The form stays filled; there is no
persisting error surface anywhere in admin. A non-developer cannot tell
"saved" from "silently dropped" except by remembering a message that vanished.

## Per-control results (trigger → seen → data reality → distinguishable?)

| # | Control / trigger | User sees | What happened to data | Non-dev can tell? |
|---|---|---|---|---|
| 1 | Product create, unknown brand | 400 `field_errors.brand_id: "Selected brand does not exist — choose a brand from the list"` (names the field) | **Nothing written** | Yes — but toast 3s, then indistinguishable |
| 2 | Product create, duplicate slug | 400 `field_errors.slug: "Another product already uses this URL slug — pick a different one"` | **Nothing written** (verified: 0 rows) | Yes — same 3s limit |
| 3 | Product create, missing name | 400 field error, named | Nothing written | Yes — same 3s limit |
| 4 | Brand create, empty name | 400 `"Brand name is required"` | Nothing written | Yes — same 3s limit |
| 5 | Brand create, typo field (`namo`) | 400 `"Brand name is required"` — the typo'd field is silently ignored, error names the wrong problem | Nothing written | Misleading but recoverable |
| 6 | Product PUT, nonexistent id | 404 `"Product not found"` | Nothing written | Yes |
| 7 | Category create, empty name | 400 `"Category name is required"` | Nothing written | Yes |
| 8 | CSV import, 10 mixed rows | **Per-row outcomes: line, product name, exact reason for each of 4 failed rows**; persistent results panel (line/name/status table), plus `imported: 5, failed: 4` | 5 rows inserted; **3 "invalid" rows imported anyway** (see below) | Yes for rejected rows — NO for silently-mutated ones |
| 9 | Settings PUT, flat body (wrong shape) | 500 `"Failed to update settings"` — no hint the body shape is wrong | Nothing written | No — cause invisible (malformed input should be 400) |
| 10 | Hero slide PUT, partial body | 200 success toast | **Every omitted field reset to its `\|\|` default: status→'draft', all text→''** — silent data destruction with a success message | NO — worst finding in the sweep |
| 11 | Article PUT, partial body | Hard 500 (`NOT NULL constraint failed: articles.title`), admin shows 3s "save failed" class toast | UPDATE never ran (single statement) | No — cause is server-side SQL, message is generic |
| 12 | Password change, wrong current password | 400 `"Current password is incorrect"` | Nothing changed | Yes |
| 13 | Publish with incomplete data | 422 with named, per-field blockers | Nothing written | Yes — good design; still 3s toast |

Verdict: the **validation layer is genuinely good** (field-named, truthful,
nothing written on refusal). The failure is upstream of wording: every one of
these messages shares a 3-second coffin. Fix class = surface + persistence,
not copywriting.

## CSV import — the owner's five deliberately-invalid rows, disk-verified

| Owner's invalid class | Outcome | User learns |
|---|---|---|
| Unknown brand (by name) | **IMPORTED** — `ensureBrand()` silently CREATED "Ghost Brand That Never Existed" (verified in `brands` table) | Nothing — a new brand row appeared with no consent |
| Duplicate slug | **IMPORTED** as `sweep-import-valid-2` — `uniqueSlug()` auto-suffixed with no warning in the row outcome | Nothing — silent mutation |
| Missing required field (category) | Rejected with line + name + `"missing category"` | Everything needed |
| Invalid ASIN | Rejected: `invalid india_asin "NOTANASIN"` (quoted value) | Everything needed |
| Image path that does not exist | **IMPORTED** — `/images/does-not-exist-9x7y.jpg` stored verbatim (no existence check anywhere in the import path) | Nothing — broken image surfaces later, unattributed |

Answer to the owner's question: the tool **does** report per-row outcomes for
rows its parser rejects (line, product, reason — the persistent table renders
only failing rows). The defect class here is different and worse: **the three
invalid classes the parser doesn't know about are silently mutated or
accepted**, so the per-row report can be entirely truthful and the user still
won't learn what the import actually did to their catalog. A validation
costume over a different defect: consent-free brand creation, silent slug
mutation, unverified image paths.

## Silent-destruction audit (source-verified, live-probed where safe)

1. **hero-slides PUT** (`/api/hero-slides/route.ts`): id-bearing PUT defaults
   ALL omitted fields — `status\|\|'draft'`, every text field `\|\|''` — so a
   partial update wipes the rest of the slide and returns success. Fix shape:
   merge over existing row (or require full payloads explicitly).
2. **articles PUT** (`/api/articles/[id]/route.ts`): same whole-row UPDATE
   from sparse body → 500 on missing title. Same fix shape.
3. **settings PUT**: `Object.entries(undefined)` on malformed body → 500
   "Failed to update settings"; should be a 400 naming the expected shape.

These three are the data-destruction/500 class the owner asked to be reported
separately from message wording: the control SUCCEEDS or 500s while the data
reality is wrong or unexplained.

---

# Re-verification sweep (2026-09-22, tip 6315a68) — C/D re-run live + Batch 2 A–F re-run

Method identical to the sessions above: scratch stack = real schema copy
(`data/alaya.db` + WAL → `data/c-sweep.db`, throwaway), local production boot of the
current build (`x-app-rev: 6315a68`, verified on the scratch server itself), admin
session via a password reset INSIDE THE SCRATCH COPY ONLY (prod admin touched zero
times). Deploy evidence for every prod fetch below: `x-app-rev: 6315a68`.
Environment corrections recorded honestly: the dead session's scratch server was found
still listening on 3112 (killed, PID-identified as this repo's `next start -p 3112`
before termination); the scratch stack initially 500'd every admin write because the
auth layer refuses to verify sessions without `AUTH_SECRET` (a var the earlier env
template lacked) — fixed in scratch env, then all probes re-run.

## Part C — error-path sweep RE-RUN at 6315a68 (17 probes, every result disk-verified)

Step 4's persistent-toast layer is verified present in source and guarded by
test (`admin-persistent-failure.guard.test.ts` 4/4 green at this tip). Re-probing the
server contracts at the current tip produced: the validation class still truthful,
hero's silent destruction REPRODUCED, plus four NEW rows for the ledger:

| # | Trigger (verbatim probe) | User sees | Data reality (disk-checked) | Non-dev can tell apart? |
|---|---|---|---|---|
| R1 | Hero slide PUT, partial body `{id, headline}` | `200 {"success":true}` | **eyebrow/description/cta wiped to '', status published→draft** (reproduced; step-4 toasts did not change this route) | NO — success message over destruction |
| R2 | Settings PUT, flat body (wrong shape) | `500 {"error":"Failed to update settings"}` | Nothing written (site_settings rows unchanged) | No — cause invisible |
| R3 | Article PUT, partial body (no title) | 500 empty body | Nothing written (single-statement UPDATE never ran) | No — generic |
| R4 | Product create: unknown brand / duplicate slug / missing name | 400 with `field_errors.<field>` named | Nothing written (products stayed 27) | Yes |
| R5 | Brand create: empty body / typo field `namo` | 400 `"Brand name is required"` | Nothing written (brands stayed 6) | Yes (typo case names the wrong problem) |
| R6 | Category PUT, rename WITHOUT slug (API-shaped body) | `500 {"error":"Failed to update category"}` — log: `NOT NULL constraint failed: categories.slug` | Nothing written | No — the UI always derives slug so the editor-day path works; the API trap is latent |
| R7 | Category PUT, UI-shaped body | 200, name+slug updated on disk | Written correctly | Yes |
| R8 | Editor-archive then restore (PUT status published→archived→published) | archive 200; restore attempt → `422 {"blockers":["Category is required","Brand is required"]}` | Row was archived with `deleted_at` still NULL; the 422 is TRUTHFUL (that row genuinely has NULL brand/category) but the editor must fill two fields to undo one click | Partially — blockers are named and recoverable |
| R9 | Products-LIST archive (DELETE twin) on an already-deleted row | 404 `"Product not found"` | Nothing written | Yes |
| R10 | Password change, wrong current password | 400 `"Current password is required."` (snake_case fields; camelCase payload was ignored) | Nothing changed (hash verified) | Misleading class — same as old C5, still present |
| R11 | Password rotate loop (correct fields) | 200 `{"success":true,"signedOut":true}`; old session then 401 on next write | Hash rotated; rotation-back required fresh login (sign-out-everywhere WORKS as designed) | Yes |
| R12 | Media upload, text file disguised as upload | 400 `{"error":"File type not supported"}` | Nothing written | Yes |
| R13 | Media upload, valid PNG | 201 `{"id","url","filename"}` → `/api/uploads/<uuid>.png` | File stored | Yes (success quiet-ish, correct) |
| R14 | Hero reorder `{order:[...one bogus id]}` | `200 {"success":true}` | All REAL ids reordered correctly; bogus id silently ignored — no per-id report | Partially: the real reordering worked, but a typo'd id is silently dropped |
| R15 | Hero PUT with neither settings/id/order | 400 `{"error":"Invalid request"}` | Nothing written | Yes |
| R16 | Articles-list archive of nonexistent id (DELETE) | `200 {"success":true}` | **Nothing written — silent no-op** (no existence check in the articles DELETE handler) | NO — success message over nothing |
| R17 | `/api/admin/hero-slides/<id>` (id IN THE URL, the shape the hero page's own editor uses) | **500 plain-text "Internal Server Error"** (no JSON, no field names) | Nothing written; the PUT contract expects id in the BODY | No — unexplained server failure |

NEW findings this pass, ranked:
1. **R1 hero partial-PUT destruction — UNCHANGED since the dead session flagged it.**
2. **R17/R2-class: three admin routes answer wrong-shape or wrong-URL requests with a
   bare 500 (two of them plain-text, not JSON)** — hero-slides/<id> URL-PUT,
   settings flat body, article partial body. The UI never sends these shapes today,
   but nothing marks the contract.
3. **Products-list `handleBulkDelete` (src/app/admin/products/page.tsx:64-73) never
   checks `res.ok`** — it loops the DELETEs then shows "N products archived"
   unconditionally. Source-verified (not yet live-probed): a failed bulk archive
   presents as success. Single-row archive DOES check (lines 51-60).
4. **The products-list filter "Archived" can never list its own archives**: the list
   DELETE sets `deleted_at` (soft delete) while the list query hard-filters
   `deleted_at IS NULL` — the confirm dialog's "This can be undone" is only true for
   the editor's status-archive path. 16 rows currently sit in that invisible state.
5. **Articles DELETE is a silent no-op on a bad id** (R16) — minor, same class.

## Part D — CSV import, the owner's ten fault rows, re-run at 6315a68

Two runs (run 1 = ten rows; run 2 = corrected ASIN lengths so the slug classes could
actually fire — honesty note: run 1's row-4/5/6/9/10 faults were MASKED by my own
malformed ASIN column shifting fields; the API truthfully reported the ASIN problem
each time).

Per-row outcome reporting (the owner's question): **CONFIRMED WORKING** — every
refused row came back with line number, name, and reason:

```
run1: imported 4, failed 6
  line 5  name ""        -> "missing name; missing category; invalid india_asin …"
  line 8  Bad Asin Row   -> "invalid india_asin \"NOTANASIN\""
  line 9  Bad Status Row -> "invalid india_asin …; invalid status \"explode\""
  …every failure names its line and cause; successful rows return their slug.
```

Disk truth after both runs (scratch db):

```
products 27 -> 31; brands 6 -> 8
"Ghost Brand That Never Existed XYZ" row EXISTS (consent-free brand creation,
  imported silently — row itself reported ok with NO warning)
"Sweep Valid Control" and "Sweep Valid Control" with slugs
  sweep-valid-control + sweep-valid-control-2 (duplicate silently suffixed, no
  warning in the row outcome)
"Sweep Broken Image Row" primary_image = /images/does-not-exist-9x7y.jpg stored
  verbatim (no existence check)
"Sweep Text Price Row" current_price = NULL with only a warning
  ("current_price not numeric") — imported anyway
long-name row imported with a 270-character slug (no length cap anywhere)
```

Verdict unchanged from the dead session's finding, now re-proven at 6315a68: per-row
reporting is real for parser-level refusals; the four silent classes (brand creation,
slug suffixing, image-path acceptance, missing-value acceptance) still sail through as
`ok: true` with an empty warnings array. Backlog item for owner ruling stands.

## Batch 2 passes A–F re-run at 6315a68 (findings deltas only; full method above)

### Pass A re-run (prod, iPhone UA, no cache; canary `x-app-rev: 6315a68`)

```
/products server HTML: 200, 35,852 bytes, href="/product/…" -> 0; post-hydration DOM -> 20   [A1 UNCHANGED]
/category/fashion server HTML -> 0 product hrefs; post-hydration DOM -> 0                     [A2 UNCHANGED]
/images/categories/home.jpg -> 200 211212B image/jpeg                                          [A3 FIXED since 8e9ca59 (was 0B)]
home <h1> count -> 0                                                                           [A4 UNCHANGED]
/this-page-does-not-exist-xyz -> 404, generic home <title>, no h1, canary present              [A5 UNCHANGED]
```

### Pass B re-run (buyer claims; canary `x-app-rev: 6315a68`)

```
8 pages fetched (/, /products, 2 products, /journal + 2 articles incl. the real slug
  /journal/aesop-skincare-review, /compare): commerce/guarantee/stock/shipping/price-claim
  grep -> ZERO hits on every page
"Honest Review: Aesop Skincare Range" -> still live: <title> + h1 + JSON-LD headline (3 surfaces)
affiliate disclosure present on the article ("We may earn a commission from qualifying
  purchases… does not affect the price you pay")
all 3 journal links from /journal -> 200 (no dead article links)
```

B1 stays open (TASK 15); B4's clean sweep re-confirmed at the new tip.

### Pass C re-run — covered by Part C above (scratch editor-day at the current tip).

### Pass D re-run (zero credentials, scratch boot; 16 probes + field-name pass)

```
/api/admin/products|brands|users|settings|snapshots (GET)  -> 401 {"error"}   [names only: error]
POST /api/admin/upload, PUT/DELETE on admin twins           -> 401 {"error"}
GET /api/products                                           -> 200 (public projection)
POST /api/auth/login  (bad creds)                           -> 401 {"error"}
POST /api/newsletter (bad email) / POST /api/contact ({})   -> 400 {"error"}
```

Every anonymous response body carried exactly one JSON field: `error`. No shape, no
stack, no field names beyond it. The malformed-input 500 class (old D2) was re-confirmed
only on the admin settings/articles routes (Part C R2/R3); the public trio behaved as 400s
in this run.

### Pass E re-run (search engine; prod; canary `x-app-rev: 6315a68`)

```
robots.txt: unchanged (Allow /, Disallow /admin/ /api/ /go/, sitemap pointer)
sitemap.xml: 51 <url> entries = 20 products + 15 categories + 3 journal + 3 collections + 10 hub/policy
  (dead session recorded 53 — current prod truth is 51; delta is 2 fewer hub/policy URLs, not a crawl error)
canonical <link rel=canonical>: NONE on /, /products, product page, article  [E1 UNCHANGED]
JSON-LD: home 0 blocks, /products 0 blocks, product 1 (Product+Brand, parses),
  article 1 (Article+Person, parses) — zero invalid blocks found                       [E3 UNCHANGED for home]
all 72 unique internal home links -> 200 (zero linked-404s)                             [E4 holds]
sitemap minus home-linked: 14 product URLs unlinked from home (reachable via /products
  client-side only — ties to A1)
```

### Pass F re-run (operator; real prod schema read-only, measured on scratch boot)

```
real row counts (data/alaya.db, read-only): products 27 | brands 6 | categories 48 |
  articles 3 | users 1 | hero_slides 6 | affiliate_clicks 19 | newsletter_subscribers 3 |
  activity_logs 24 | contact_submissions 1 | page_views 0 | search_logs 0 |
  amazon_clicks 0 | amazon_price_cache 0 | media 0 | redirects 0
snapshots: backups dir holds three Sep 4-5 .db files ONLY — nothing since Sep 5;
  the snapshot feature has never produced a snapshot (F2 unchanged)
documented heap ceiling: still NOWHERE in RUNBOOK/DEPLOYMENT/TASK-QUEUE (grep: 0 hits)  [F3 unchanged]
middleware session check, MEASURED on this boot (20 timed authed requests per config,
  curl %{time_total} mean; smaller n than the dead session's 120 — same method):
  users=1   -> 5.17 ms/request    anon -> 1.89 ms    (delta ≈ 3.3 ms incl. full /admin SSR)
  users=100 -> 5.97 ms/request    (delta vs 1-user ≈ +0.8 ms for 100× the table)
  => PK point-lookup scaling stays sub-millisecond per 100× users; not a capacity
  risk at 100× (consistent with the dead session's 1.79→2.48 ms measurement)
```

## Ledger ranking for the owner (this session's deltas)

1. Hero partial-PUT silent destruction (R1) — reproduced again; still the worst row.
2. Bulk-archive toast that never checks `res.ok` (finding 3) — new, source-verified.
3. Archive-and-vanish class (finding 4) — new; 16 rows already in that state.
4. Wrong-shape 500s incl. plain-text (R17/R2/R3/R6) — new rows for the old class.
5. Articles DELETE no-op (R16), hero reorder silent-bogus-id (R14) — minor same-class.
6. Import silent-accept classes — unchanged, awaiting owner ruling (backlog).
7. A1/A2/A4/A5, B1, E1/E3 — all re-confirmed live at 6315a68; A3 fixed in prod.

No fixes in this commit, per the standing rule.

---

# Owner rulings 2026-09-22 (P0–P5) — census, audits, proposals (REPORT ONLY, no code)

Owner's ordering accepted: P0 archive-and-vanish, P1 hero partial-PUT, P2 2xx-must-mean-it-happened
(as a guard), P3 the 500 class, P4 import quartet decided, P5 the /products server-render strategic
finding. Code on P1–P4 is PROPOSED below and NOT written; P5 is report-only; P0 is census-first by
explicit instruction. One correction from the owner adopted after measurement (see C-1).

## P0 — READ-ONLY CENSUS of soft-deleted rows (the owner's requested report)

Reachability stated plainly: production is Hostinger hPanel with no SSH/on-box shell
(DEPLOYMENT.md platform-truth header), the SQLite file is not in git (.gitignore data/*.db), and
no admin endpoint exports raw rows. What IS reachable and was used: the local working copy of the
production database (data/alaya.db, the same file every deploy has been built from; last written
2026-09-21 16:01:43), read **readonly:true** (SQLite refuses writes on the handle — verified by
connection flag, not by discipline).

```
tables carrying a deleted_at column (full schema scan): products, articles
products: total=27  soft_deleted=16  alive=11
articles: total=3   soft_deleted=0   alive=3

the 16, by name, with soft-delete timestamps (ORDER BY deleted_at):
  2026-08-21 10:16:51  archived  QA-FB-PRODUCT            (qa-fb-product)
  2026-08-21 10:16:51  archived  QA-BROWSER-PRODUCT       (qa-browser-product)
  2026-08-21 10:38:42  archived  QA-FINAL-REG-PRODUCT     (qa-final-reg-product)
  2026-08-21 10:38:42  archived  QA-FINAL-REG-POSTLOGIN-PROD
  2026-08-21 10:40:01  archived  hack                     (hack)
  2026-08-21 10:43:08  archived  Muji Aroma Diffuser
  2026-08-21 10:43:08  archived  Aesop Resurrection Hand Wash
  2026-08-21 10:43:08  archived  Le Creuset Dutch Oven 5.5 Qt
  2026-08-21 10:43:08  archived  Bang & Olufsen Beoplay H95
  2026-08-21 10:43:08  archived  Away Carry-On
  2026-08-21 10:43:08  archived  Muji Cotton Bed Sheets
  2026-08-21 10:43:08  archived  Aesop Parsley Seed Cleanser
  2026-08-21 10:43:08  archived  Le Creuset Stoneware Mug
  2026-08-21 10:43:08  archived  Bang & Olufsen Beosound A1
  2026-08-21 10:43:08  archived  FINAL-TEST               (final-test)
  2026-08-22 04:49:47  archived  QA-FINAL-REG-PRODUCT-UPDATED (qa-reg-test-1787374186)
```

**The census finding that changes the fix order: the destruction NEVER REACHED PRODUCTION.**
The 9 real catalogue rows destroyed at 10:43:08 (one timestamp — a bulk action) are alive on the
live site right now, verified row by row:

```
for s in muji-aroma-diffuser aesop-resurrection-hand-wash le-creuset-dutch-oven
         bang-olufsen-beoplay-h95 away-carry-on muji-cotton-bed-sheets
         aesop-parsley-seed-cleanser le-creuset-stoneware-mug bang-olufsen-beosound-a1:
    https://alayainsider.com/product/<s> -> 200  (all nine)
prod sitemap (fetched 2026-09-22, canary 6315a68): lists all nine /product/<s> URLs
```

That this proves aliveness, not a filter leak, was checked both ways: the sitemap generator
(src/app/sitemap.ts:27) and the public product page (product/[slug]/page.tsx:23) both hard-filter
`status='published' AND deleted_at IS NULL`. A 200 + sitemap listing is therefore only possible if
prod's own database row is alive. The 16-row destruction exists ONLY in the local working copy —
one bulk click on 2026-08-21 against the machine the site was being built from, never pushed.
Prod is untouched: 0 of 27 catalogue rows lost. (Prod truth = 27 alive, matching local's alive
set of 11 + the 16 supposedly-deleted rows.)

Composition of the 16: 7 QA/test junk rows (QA-*, FINAL-TEST, hack), 9 real catalogue products,
and nothing else. 3 additional alive rows carry status='archived' with deleted_at NULL (Muji LED
Desk Lamp, Travel Organizer Set, Ultrasonic Humidifier) — the editor-archive class, which IS
visible under the existing status filter. So the invisible class is exactly the soft-deleted one.

### P0 fix proposal (per the owner's stated shape — awaiting go)

1. The admin products list gains an **Archived** view that reads `deleted_at IS NOT NULL`
   (list route currently hard-filters `p.deleted_at IS NULL` at src/app/api/admin/products/route.ts:172;
   add an explicit `?deleted=1` mode instead of weakening the default).
2. **Restore is reachable from the list**: a row action on archived-deleted rows that clears
   `deleted_at` and returns the row to its prior status, via the admin twin (e.g. dedicated
   POST /api/admin/products/[id]/restore so the main PUT's publish validation never blocks an
   un-delete; blockers belong to publishing, not to restoring). Restore is logged to activity_logs
   like every other state change.
3. **A soft-delete can never be the last thing a user sees about their own row**: after any
   archive succeeds, the success surface names where the row went — "Archived — visible under
   Archived / restorable from there" — and the list's post-archive refresh lands the user on a
   view where the row is still present. Failure keeps the persistent-toast contract.
4. Guard (with the fix, not after): the admin list route must expose a deleted row under the
   deleted-mode filter in the same test that archives it — a test that archives a row and then
   cannot find it anywhere is the pre-fix tree, and it fails by construction.

### P0 fix order (census-dependent, per the owner's conditional)

The conditional was "if 16 of 36 are already gone the fix order changes." They are not gone: prod
holds all 27. Fix order therefore stays as ruled — list filter + restore + never-disappears
contract + guard, as one unit, before any other admin work. The local copy's 7 QA junk rows need
no restoration (garbage by name and timestamp); the local copy itself is stale relative to prod
and should be treated as disposable, not reconciled.

## P1 — hero partial-PUT: contract proposal + the two required tests (no code written)

Contract, per the ruling: a partial update touches only supplied fields; a route that cannot do
that without a full row must require the full row and say so. For /api/hero-slides PUT (and its
admin twin, which re-exports it verbatim) the proposal is merge-over-existing: load the row,
apply only the keys present in the body (distinguish "absent" from "explicit empty string"),
never `||`-default anything from an absent key. Status gets the stricter clause: a write that
omits ANY editable slide field is partial, and **a partial write that supplies status is refused
with 400 "status changes require the full slide payload"** — so no partial write can change
status, exactly as the test demands; full-row writes may change it.

Test 1 (byte-identity): snapshot the full row (all columns), PUT `{id, headline}` with headline
unchanged-except-one-field, assert every other column is byte-identical to the snapshot and the
supplied field is the only diff.
Test 2 (status): PUT `{id, status:'draft'}` (partial) → 400, row unchanged on disk; PUT full row
with status changed → 200 and the status flips. Both tests fail on the current tree (the current
PUT wipes text columns and flips status published→draft — reproduced twice this session).

## P2 — whole-admin audit for "reads the body, never inspects res.ok" (every site, as ruled)

Method: every file under src/app/admin/** and src/components/admin/**; every `fetch(`/`adminFetch(`
call site classified as assigned-then-checked / assigned-never-checked / fire-and-forget; each
candidate then read in context (my first scanner pass produced one FALSE POSITIVE that I retracted
after reading: amazon/page.tsx:232 DOES check res.ok at line 245 — stated here because the owner
asked for sites, and a wrong site in the list is worse than a missing one).

```
FINDING 1 (the known one, confirmed):  src/app/admin/products/page.tsx:64-73  handleBulkDelete
  loops `await adminFetch(.../api/admin/products/${id}, { method:'DELETE' })` per id, never reads
  any result, then shows "${selected.size} products archived" unconditionally. A failed or partial
  bulk archive presents as total success. (Its sibling single-row handler at :51-60 checks res.ok
  and shows a persistent named failure — the contrast is the proof this is a bug, not a style.)
FINDING 2 (boundary case, reported for completeness):  src/components/admin/AdminShell.tsx:76
  logout() fire-and-forgets POST /api/auth/logout with empty catch. Local state is cleared either
  way, so a failed logout is invisible; no success message is shown, so nothing LIES — but a
  failed sign-out would leave the server session alive while the UI believes otherwise. One line
  of handling fixes it; counted as same-class, lower severity.
Everything else clean: 21 further files / 47 call sites checked-res.ok or read-and-dispatched
  correctly (articles, brands, categories, hero, homepage, import, media, newsletter, settings,
  users, ProductEditor, amazon (after retraction), articles/[id], articles/new).
```

### P2 guard proposal (the ruling: make it a guard, not a fix)

Window-scanning source for res.ok is brittle (my own scanner's 13-line window missed amazon's
line 245). The robust shape: introduce ONE write choke point — `writeAdmin(url, init)` in the
admin api helper — which performs the fetch, parses the body, and THROWS a typed {status, error}
unless res.ok; every admin write handler must use it, and the guard test then enforces structure,
not prose: (a) no `adminFetch(`/`fetch(` call with method POST/PUT/DELETE may appear in admin
surface sources (only GETs remain inline), (b) writeAdmin's own unit test asserts it throws on
!ok and returns data on ok, (c) the products-page bulk loop must either use writeAdmin per row
(collecting per-row outcomes — which also fixes FINDING 1's "partial bulk" reporting) or fail the
build. The guard fails on the pre-fix tree by construction: today FINDING 1's call site is a
DELETE via adminFetch in a page source.

## P3 — the 500 class: invariant proposal

Ruling adopted: wrong-shape input is a client error. Proposal: (1) every admin API handler
validates body shape up front and answers 400 with `{error, field_errors?}` JSON (settings flat
body, article partial body, category slug-less rename all become named 400s); (2) the
`/api/admin/hero-slides/<id>` URL-shape (and every other documented-in-URL id route) either gains
the param handler or 404s with JSON — never the framework's plain-text 500; (3) guard invariants
added to the guard suite: **no admin API source may emit a text/plain or text/html response
(forbid `new Response(` string bodies and `NextResponse.text` in admin routes)**, and a runtime
probe list (executed against the scratch boot in the pre-commit checklist, as this session's
sweep already does) asserts for every admin route × 4 malformed-body shapes: content-type
application/json, status 400–422, body has `error`. Static part fails the build; runtime part is
the harness step documented next to the guard.

## P4 — import quartet, decided (implementation plan, no code written)

Per the ruling, in /api/products/import (+ its admin twin): (1) unknown brand → ROW ERROR
`unknown brand "<name>" — create it in Admin → Brands first`; ensureBrand() is removed from the
product path (the importer never invents a brand — thin brand pages are an Amazon-policy and SEO
liability). Category auto-create is NOT covered by the ruling and stays as-is, flagged here for
a separate decision. (2) non-numeric current_price → ROW ERROR (moved from warnings;
`current_price not numeric` currently imports as NULL — re-proven on disk this session:
"Sweep Text Price Row" current_price=NULL). (3) slug collision → the row proceeds but carries a
WARNING naming the mutation: `slug auto-suffixed to "<new>" — "<original>" was already taken`
(re-proven on disk: sweep-valid-control-2 created with warnings:[]). (4) primary_image that is a
local path (/images/…, /uploads/…) and does not exist under public/ → WARNING
`image path does not exist: <path>` on the row (re-proven: stored verbatim). Guard: a fixture CSV
containing all four classes must produce exactly these per-row outcomes, and the ghost-brand
test asserts NO new brands row exists after import (fails on the pre-fix tree).

## P5 — /products server-render: what the page renders and why (evidence attached; no fix)

```
curl -sS -A "$UA" https://alayainsider.com/products -o p5-products.html
  -> http=200 bytes=35852
  <h1 class="text-2xl sm:text-3xl font-semibold text-accent">Products</h1>   (PRESENT)
  server-rendered href="/product/…" links: 0
  (post-hydration DOM, this session's pass A: 20 product links)
```

Why: the entire page is a client component — `src/app/(public)/products/page.tsx` line 1 is
`'use client'`. The server render therefore emits only the static shell: h1, filter chrome, sort
dropdown, and the loading skeleton grid (`loading ? <skeletons>` with products=[] on first
render); the catalogue arrives exclusively via `fetch('/api/products?…')` inside useEffect. The
same file renders the count sentence `{pagination.total} curated products`, which server-HTMLs
as literally "0 curated products". Crawlers that do not execute JS (and first paint on slow
phones) see an empty catalogue page. Home and category pages DO server-render their product
links (pass A: 6 and 9), so the fix is this page's architecture: server-render the first page of
products (the /api/products projection the page already consumes) and hydrate filtering on top.
Per the ruling this is ranked above the cosmetic set and will be fixed in its own commit, with
its own before/after evidence.

## Corrections adopted

- **h1 split (owner correction, measured):** /products HAS an h1 — `<h1 …>Products</h1>`
  (fetched today, output above); HOME has none (this session's pass A: `grep -c '<h1'` on / -> 0).
  Two different findings with two different causes: /products' issue is the client-only catalogue
  (P5), home's is a missing top-level heading on a server-rendered page. Old A4 is rescinded as
  written (it claimed /products had no h1) and replaced by these two.
- **Heap ceiling, re-stated per the ruling.** Observable from the repo: `ecosystem.config.cjs`
  records the launch shape of the pre-hPanel era — `NODE_OPTIONS: '--max-old-space-size=200'`,
  `max_memory_restart: '256M'` — explicitly labelled legacy ("hPanel's runtime makes [it]
  unnecessary"); nothing in the repo sets or documents the CURRENT process's memory flags.
  Externally observable from here: response headers show `platform: hostinger`, `Server: hcdn`,
  `x-hcdn-upstream-rt: 0.022` — no Node version, no process flags. **The live launch command and
  its heap ceiling are NOT VERIFIABLE FROM REPO**; they live in hPanel, which the owner will read.
  The F3 grep-miss framing is withdrawn; the number to look for in hPanel is the Node.js app's
  startup command / memory limit fields.
- **Branches, per the ruling:** the five wip/* branches are deleted this commit (tips recorded
  below before deletion); backup/2026-09-18 (b1f69af) and master (c111015) untouched as
  pre-scrub lineage.

---

## Owner rulings executed — P0…P5 fix units (2026-09-22)

All six shipped as separate commits, each push-proven and canary-proven before the next started.
Every guard was written red-first; the pasted failing runs below are the pre-fix tree.

### Red-first runs (pasted verbatim from the failing jest output)

**P0** — `admin-archive-visibility.guard.test.ts`, pre-fix tree:
```
Cannot find module '@/app/api/admin/products/[id]/restore/route' from 'admin-archive-visibility.guard.test.ts'
Tests: 7 failed, 7 total        (restore endpoint unfindable = the defect class itself)
```

**P1** — `hero-merge.guard.test.ts`, pre-fix tree: 4/6 failed (byte-identity, status-refusal,
explicit-empty, 404-on-unknown-id). Post-fix 6/6. (One intermediate failure was my test's own
diagnostic line throwing; values were equal — fixed in the test, noted for honesty.)

**P2** — `admin-write-chokepoint.guard.test.ts`, pre-fix tree: 5/5 failed (offender list enumerated
35 write sites across 15 files). `logout-kills-session.test.ts`, pre-fix route:
```
● …after logout, the SAME old token is DEAD on the gated route (401/403, not 200)
  expect(status).toBe(401); received 200
● …the watermark mechanism is the killer: users.updated_at moved past token iat
  Expected: <= 1767225600000  Received: 1790069920000      (watermark never moved)
Tests: 2 failed, 2 passed        → post-fix: 4/4
```

**P3** — `admin-api-shape.guard.test.ts`, pre-fix tree: 6 failed / 2 passed (missing
hero-slides/[id] module = the plain-text-500 source; flat settings body, partial article PUT,
slug-less category PUT, missing-email user POST all 500-or-wrong). Post-fix 8/8.

**P4** — `product-import-rulings.test.ts`, pre-fix tree:
```
Tests: 7 failed, 7 total
mixed file: expect(body.imported).toBe(1); received 2   ← ghost-category row imported
```
Post-fix 7/7, including the owner-amended fixture: unknown-category import leaves **zero** new
category rows and **zero** product rows.

**P5** — `products-server-render.guard.test.ts`, pre-fix tree: 4/4 failed (page was client-only,
`pagination.total` placeholder interpolation, no shared module). Post-fix 4/4.

### What shipped, per unit

- **P0 (3f32e22):** admin list gains `?deleted=1` mode (default filter unchanged); dedicated
  restore endpoint `POST /api/admin/products/[id]/restore` (restore is un-deleting, not
  publishing — publish blockers still gate publish); Archived filter + Restore action in the UI;
  post-archive the list lands in the view where the row still exists (never-disappears).
- **P1 (92250f1):** hero PUT is merge-over-existing: absent key ≠ empty; a partial write can NEVER
  change status (400); full-row writes may; unknown id 404. Editor verified full-row by
  construction (sends the SELECT * object).
- **P2 (e72034d):** `writeAdmin()` choke point — 35 sites / 15 files migrated; structural guard
  fails on any raw write fetch in admin surfaces. SECURITY: logout bumps `users.updated_at`
  (kills every token with iat ≤ watermark) and the client VERIFIES session death by re-requesting
  the gated `/api/admin/build` with the old token — 401/403 = verified; any 2xx = told loudly.
  AdminShell shows an explicit "sign-out could not be verified" state when unverified.
- **P3 (50e3b84):** wrong-shape writes are 400s naming the field (settings wrapper, articles
  title/slug, categories name+slug, users email/username); unknown ids 404 before any write
  (also closes the silent-no-op DELETE/PUT class on those routes); `/api/hero-slides/[id]` now
  exists (PUT/GET/DELETE, merge contract, admin twin) so the documented REST shape can never
  answer a framework plain-text 500 again; guard asserts JSON-only bodies via a structural
  no-`new Response(` rule over all API routes + middleware 401 stays JSON.
- **P4 (261e7e9):** importer refuses unknown brands AND unknown categories (same message shape:
  `Unknown X "…" — create it in the admin first (importers never auto-create …)`), refuses
  non-numeric prices (`current_price "free" is not a number — fix it or leave the cell empty`),
  warns with the stored value on slug re-suffixing (`slug already existed — stored as "…-2"`),
  warns on local image paths missing from `public/` and on unverifiable external URLs. Owner
  fixture: ghost-category import → 0 category rows, 0 product rows.
- **P5 (d071c94):** `/products` is a server component over a shared query
  (`src/lib/products-page-data.ts`) also used by `/api/products` GET — no drift possible. Server
  HTML carries the real count and real ProductCard links. Live proof on the local prod-copy
  stack, anonymous crawler UA:
  ```
  products=200 bytes=57663
  5<!-- --> curated products            (was "0 curated products" pre-fix)
  href="/product/…" links in server HTML: 5
  /products?search=Aesop → "1 curated products", 1 link (filtered views server-render too)
  ```
  Owner amendment satisfied: the count is real with JS on, off, or crawler-only.
  Observation (unchanged behavior, now documented): ProductCard's `global_active`/
  `is_trending` flags render falsy under the public allow-list — same on the API path before
  P5; noted as a separate cosmetic candidate, NOT changed here.

### Owner observation still owed (P0 ground truth)

The first production ground truth about deleted rows is the owner reading the count off
`/admin/products` → Archived on the deployed P0. **Until then, every statement about prod's
deleted rows stays UNVERIFIED-FROM-REPO** (last recorded local copy: 16 soft-deleted products).

### Suite state at d071c94 (tip)

```
Test Suites: 48 passed, 48 total
Tests:       1 skipped, 1 todo, 365 passed, 367 total
tsc: clean (exit 0) at every unit; build marker re-stamped per unit
```

## Owner ruling 2026-09-22 (archive generalisation + permanent guard + orphans)

### Reproduction of the owner's five measurements (own fetches; identical at c77a20f and a65b85d)
```
/products                 -> total=20 unique=20   (owner: 20 ✓)
/products?search=Aesop    -> total=4  unique=4    (owner: 4 ✓)
/products?search=zzzznomatch -> 0 + "No products found" empty state ✓
/ (home)                  -> total=8  unique=6    (DIFFERENCE: owner counted 8 hrefs —
                              true — but only 6 DISTINCT products; two are linked twice,
                              trending + editors-pick sections overlap by editorial choice)
/category/fashion         -> 0 ✓  and TRUE: fashion has 0 published products on prod;
                              the page renders the honest "Something good is coming"
                              empty state with a link out to /products
```

### Route-by-route, measured against PRODUCTION (before c77a20f / after a65b85d)
```
route                          before  after   note
/categories                    48 archive links | 48  server component, links all cats+subs
/journal                        3 journal links |  3  server component, links all 3 articles
/collections                    8 archive links |  8  server component
/brands                        10 archive links | 10  server component
/category/home                  9 product links |  9
/category/home/kitchen          5 | 5      /category/home/bedroom 1|1   decor 2|2
/category/home/lighting         1 | 1      /category/beauty       4|4
/category/beauty/skincare       4 | 4      /category/electronics  3|3
/category/electronics/audio     3 | 3      /category/travel       4|4
/category/travel/luggage        1 | 1      /category/travel/travel-accessories 3|3
/category/fashion               0 | 0      genuinely empty (0 published products)
/category/lifestyle             0 | 0      genuinely empty (0 published products)
/collections/{quiet-luxury,small-space-living,weekend-ready}  6|6 product links each
/compare (unsitemapped)         2 comparison links (measured directly)
/brand/aesop (unsitemapped)     4 product links (measured directly)
/journal/{3 articles}           0 internal product links — editorial bodies contain none
```
**before == after because NO page needed the P5 treatment — the honest answer to the
ruling's premise.** All 12 archive-style page sources were read: every one is already a
server component rendering its own rows. /products (fixed in P5) was the outlier, not
the pattern. The only client-only public pages are /contact (form) and /search (query
box) — neither is a sitemap-emitted archive.

### Permanent guard (step 2): src/lib/__tests__/archive-server-render.guard.test.ts — 18/18
- STRUCTURAL: no page.tsx under (public) may be a client component except the named
  allow-list (contact, search).
- BEHAVIOURAL: renders every archive page with react-dom/server against a
  production-copy-shaped scratch DB and fails if any row the page's own query returns
  lacks its detail link in the server HTML. Draft/soft-deleted rows must never appear.
  Empty categories pass vacuously (query returns 0 rows = honest empty state).
- MUTATION PROOFS: the guard is demonstrated failing against the A1 defect pattern
  (client shell → zero links; silent row-drop → zero links).
- SITEMAP test: every catalogue row emitted must exist; dead/draft rows never emitted.
- Infra: jest moduleNameMapper gained a CSS stub (testing/css-stub.js) so page
  components can render under jest. Suite at a65b85d: 49 suites, 383 passed, tsc clean.

### Sitemap gaps found (reported, NOT fixed without a ruling)
1. /compare index and both /compare/[slug] pages are NOT in the sitemap.
2. No /brand/[slug] pages are in the sitemap (only the /brands index).
3. Empty MAIN categories (fashion, lifestyle) ARE in the sitemap with 0 products —
   the thin-page class from the P4 ruling; subcategory emission already filters
   0-product subs, main-category emission does not.
4. All 3 journal articles carry zero internal product links in their bodies
   (editorial content — owner's call whether buying guides should link products).

### Orphan census (step 3) — crawled all 51 sitemap URLs against production
```
union of /product/ hrefs across all 51 indexable URLs = 20/20 published products
ORPHANS: NONE. Every published product has an inbound server-side link.
inbound-page counts per product: min 3 (le-creuset-salt-pepper-mills,
  muji-stainless-steel-tumbler, muji-ultrasonic-humidifier, bang-olufsen-beoplay-ex,
  bang-olufsen-beosound-a1, away-toiletry-bag) … max 13 (muji-aroma-diffuser,
  muji-cotton-bed-sheets, le-creuset-dutch-oven, le-creuset-stoneware-mug)
```
Census harness note: the first orphan diff printed during the session listed all 20 as
orphans — that was a harness bug (slug-vs-path comparison) and was RETRACTED and
corrected in-session before any conclusion was drawn; the corrected union is 20/20.

### Deploy proofs
```
a65b85d  guard commit: pushed; ls-remote origin main = a65b85d = local HEAD
suite:   49/49, 383 passed + tsc clean (staleness guard forced one rebuild — working as designed)
canary:  poll 1 -> a65b85d   <- pushed tip LIVE
after-measure at a65b85d == before-measure at c77a20f (no page code changed)
```

## Owner measurements 2026-09-22 (brand pages) — reproduced + the discovery they forced

### Reproduction (own fetches, at live tip a65b85d)
```
/brand/muji         200   6 product links   (owner: 6 ✓)
/brand/aesop        200   4                 (owner: 4 ✓)
/brand/le-creuset   200   4                 (owner: 4 ✓)
/brand/away         200   3                 (owner: 3 ✓)
/brand/bang-olufsen 200   3                 (owner: 3 ✓)
/brand/nippies      404                     (owner: 404 ✓)
sitemap: 51 entries; /brand/ entries = 0; /compare entries = 0  (owner: "all sitemap:0" ✓)
prod /brands serves exactly 5 brand links: aesop away bang-olufsen le-creuset muji
```

### Completion of the census the owner started
- Brand→product union across the 5 brand pages = **20/20 published products** — no
  published product lacks its brand page (complements the 51-URL crawl: union there
  was also 20/20).
- **nippies**: no `nippies` row exists in ANY readable catalogue (local brands table:
  aesop, away, bang-olufsen, le-creuset, muji, puma). The 404 is the correct response
  to a name that matches nothing — not a hidden row, not a broken route.
- **puma**: a local-only brand row with 0 products; /brand/puma 404s on prod and puma
  is absent from prod's /brands. First direct evidence that the local DB and prod
  DISAGREE about brand rows too.

### FINDING (correction to the P0 record): data/alaya.db is NOT a production copy
```
local file mtime: 2026-09-21 16:01:43  (a Sep-21 working snapshot)
per-slug local-vs-prod diff over the 20 prod-published products:
  5  match (published locally too)
  9  locally soft-deleted at the 2026-08-21 10:43:08 batch
  3  locally status='archived', deleted_at NULL (muji-led-desk-lamp,
     muji-travel-organizer-set, muji-ultrasonic-humidifier)
  3  locally 'draft' (aesop-reverence-hand-balm, away-toiletry-bag,
     muji-stainless-steel-tumbler)
15 of 20 diverge. Plus: puma exists locally, not on prod.
```
Consequences, recorded for the ledger:
1. Every earlier line calling data/alaya.db "the production copy" is corrected: it is
   the last local working snapshot, and it is now KNOWN to differ from prod for 15 of
   20 published rows (plus one brand row).
2. The P0 census numbers (16 soft-deleted / 27) describe the LOCAL snapshot only —
   the UNVERIFIED-FROM-REPO downgrade was right, and is now stronger: divergence is
   proven, not suspected.
3. Public-surface evidence now proves prod keeps all 20 published products alive and
   correctly filtered (200s + sitemap + brand pages), but whether prod holds its own
   soft-deleted graveyard is still readable ONLY by the owner via /admin → Archived —
   that observation remains the outstanding ground truth.
4. What prod changed since 2026-09-21 16:01:43 is unreadable from the repo — the
   backup-db.sh path remains the only bridge, and it has not run since Sep 5.

### Canary status (flagged, not claimed)
```
59836ea (docs-only ledger) pushed and proven; canary still a65b85d after ~45 min
of polling incl. cache-busters on four paths. The last CODE-bearing commit a65b85d
IS live (all measurements above taken at it). Deploy pipeline appears stalled for
docs-only commits; hPanel deploy log check recommended. Nothing in 59836ea touches
runtime behaviour.

## Owner ruling P8 — sitemap coverage = page existence decoupled (executed 2026-09-23)

**Red-first** (guard extended, run against pre-fix sitemap via `git show HEAD:src/app/sitemap.ts`):
```
× P8 both directions: every non-empty brand/compare page is IN the sitemap, no empty page is
Received: "P8 SITEMAP GAP: live, non-empty archive pages missing from the sitemap:
/brand/aesop /brand/muji /compare/guard-versus-one — a page that renders rows must be
emitted (owner ruling P8-1)."
```

**Shipped (`24bc36e`, canary proven poll 2):**
- P8-1 ADDED: brand section (gate = brand page's own query: `brand_id` + `published` + `deleted_at IS NULL`, ≥1) and compare section (gate = ≥2 LIVE members, mirroring the page). Both directions asserted permanently in `archive-server-render.guard.test.ts` — non-empty must appear, empty must not (fixtures: zero-product brand, 1-live+1-dead comparison, empty comparison, empty collection, empty main category).
- P8-2 EXCLUDED: main categories now obey the same rule subcategories already did — the gate `EXISTS(products … published AND deleted_at IS NULL …)` mirrors the category page's query. Prod: `/category/fashion`, `/category/lifestyle` REMOVED from sitemap; pages stay live with the honest empty state.
- Prod verified: 51 → 56 entries (+5 brands, +2 compare, −2 categories). The five brands in the ruling are all emitted.

**Collateral findings the guard forced (fixed same commit, tests red-first):**
1. `compare/[slug]` had NO live filter on its product query — a comparison could render draft/soft-deleted products (P0 class on a public page). Fixed: `AND status='published' AND deleted_at IS NULL`.
2. The archive-render guard then caught a NEW A1-class defect: `/compare/[slug]` rendered member product NAMES but ZERO links to `/product/…` — a crawler on a comparison page had no in-site path to the catalogue. Fixed: names are now server-rendered detail links (mobile cards + desktop table).

## P8-4 — nippies report (report-only per ruling; no rows touched)

- Prod brand table: **5 rows** (`/api/brands` applies no zero-product filter — full inventory: aesop 4, away 3, bang-olufsen 3, le-creuset 4, muji 6). **nippies is not a row on prod. puma is not a row on prod.**
- Local snapshot brands: 6 rows (aesop, away, bang-olufsen, le-creuset, muji, puma) — no nippies there either.
- Repo-wide grep for `nippies` (ts/tsx/js/mjs/json/md/csv/sql across src+scripts+seeds): **zero references**.
- Conclusion: there is no half-finished entity to delete or populate — no row exists anywhere readable and nothing references the slug. The 404 on `/brand/nippies` is the correct treatment of a URL with no entity behind it. If you hold external evidence it once existed (old sitemap capture, printed link), the only remedy worth considering is a 410/redirect for that one slug; nothing in the repo or prod API supports its existence.
- Mirror case, same ruling logic: local-only `puma` brand row (0 products, never reached prod). Under P8 rules it would be sitemap-excluded with the page live. Delete or populate is yours; P8 neither needs nor awaits it.

## P9 PROPOSAL — journal monetisation mechanism (NOT built; awaiting mechanism sign-off)

Measured state of all 3 published articles (local snapshot, prod likely identical — verify before backfill):
```
best-kitchen-essentials-2024 | related_products: [] | tags: [] | /product/ links in content: 0
aesop-skincare-review        | related_products: [] | tags: [] | /product/ links in content: 0
smart-home-products-2024     | related_products: [] | tags: [] | /product/ links in content: 0
```
- `articles.related_products` exists in the schema (`TEXT DEFAULT '[]'`) but is **dead weight**: no admin editor UI writes it, and `journal/[slug]` never reads it.
- **Proposed mechanism: EXPLICIT field + explicit body markers.** Tag-match and body-scanning auto-linkers are rejected for exactly the reason you named: they link by coincidence of words, which produces links to the wrong product — a trust failure. Explicit selection is the only mechanism where the person who wrote the sentence chooses the product it links to.
  1. **Body markers:** the article editor gains a product picker (name search against the catalogue) that inserts `[product:slug]` at the cursor. The journal page transforms markers server-side into inline product links (published, alive rows only).
  2. **related_products** rendered as a server-side "Products in this article" block for picks that aren't tied to one sentence.
  3. **Enforcement (the guard you specified):** renders every published article; FAILS any article whose server HTML contains zero product links **when it holds a product reference** (marker, related_products entry, or existing link) — including FAIL on an unresolvable marker, so a typo'd reference cannot silently vanish. Published articles with zero product references are reported separately as non-monetisable for editorial attention, not failed (nothing references nothing).
  4. **The 3 existing articles are not hand-edited by me.** After sign-off, backfilling them with the correct per-article product picks is an editorial act — yours, or a documented import step you approve.

## Owner ruling P9 — executed (commit 403af03, published articles untouched)

**Mechanism built (owner-approved): explicit selection, never inferred.**
- Editor picker (`ProductPicker.tsx`): catalogue search via the admin products twin; inserts an explicit `[product:slug]` marker at the author's cursor or manages the `related_products` list. Nothing infers links from article text — the approved guard against links to the wrong product.
- Publish-time gate (the PRIMARY control, per owner amendment): articles POST/PUT refuse a publish with **422 naming the unresolvable slug(s)** when any marker/related product/`/product/` link fails to resolve to a live published row, and refuse **any publish with zero product references**. Drafts pass freely. Admin twins re-export the canonical handlers, so one implementation enforces on both entry points. Red proof pasted: `Expected 422, Received 200` on the pre-fix tree (9/9 red → 9/9 green).
- Render transform (the SECOND net): `journal/[slug]` converts markers to inline product links server-side; unresolvable markers render VERBATIM (never silently dropped); `related_products` renders as "Products referenced in this article". Asserted in the archive guard (second net, 32/32).

**GRANDFATHERED EXCEPTION — named, so "no finding" is never mistaken for "already compliant":**
The three articles published before P9 — `best-kitchen-essentials-2024`, `aesop-skincare-review`, `smart-home-products-2024` — carry ZERO product references and are NOT retrofitted (owner: "leave the three live articles untouched"). They were recorded by the publish gate's grandfather clause: the rule applies to new publishes and re-saves; these three keep their status until deliberately edited. The audit script reports `zero markers: 3` for exactly this reason.

## THE GROUND-TRUTH COMMAND (owner-coupled item, delivered)

`scripts/prod-db-audit.js` — read-only audit for a production `alaya.db` **downloaded by the owner** from hPanel File Manager (nothing uploaded, nothing synced, connection opened `readonly` + `fileMustExist`, only SELECT/PRAGMA statements, no network calls). Prints: products total / published / draft / archived / soft-deleted, soft-deleted rows BY NAME with dates, per-brand alive counts, brands with zero published products, articles with zero markers and zero references of any kind, and every product whose brand/category/subcategory no longer resolves. Sidecar-aware: if a `-wal` is present without `-shm` it refuses with download instructions — the local copy taught us a 4.1 MB WAL can hold the most recent transactions, so **download alaya.db, alaya.db-wal, alaya.db-shm together into one folder**.

```
node scripts/prod-db-audit.js <path-to-downloaded-alaya.db>
```
Its output, pasted back, replaces every UNVERIFIED-FROM-REPO prod claim.

## TASK 11 — CLOSED (Unit 3, owner ruling 2026-09-23): anonymous no-store is injected by the host edge, not by our code

**Verdict: "the edge injects it and no code change can remove it."** End of a four-week investigation.

Evidence (headers read this run, raw):
```
PRODUCTION (x-app-rev: 1719ee8), anonymous, no cookies:
  /                cache-control: no-store, no-cache, must-revalidate
  /products        cache-control: no-store, no-cache, must-revalidate
  /product/…       cache-control: no-store, no-cache, must-revalidate
  /journal         cache-control: no-store, no-cache, must-revalidate
  /categories      cache-control: no-store, no-cache, must-revalidate
  /brands          cache-control: no-store, no-cache, must-revalidate

LOCAL prod-copy stack, SAME commit (1026916; middleware unchanged through 1719ee8), anonymous:
  /                cache-control: public, max-age=0, must-revalidate, s-maxage=300, stale-while-revalidate=86400
  /journal         cache-control: public, max-age=0, must-revalidate, s-maxage=300, stale-while-revalidate=86400
  /products        cache-control: public, max-age=0, must-revalidate, s-maxage=300, stale-while-revalidate=86400
```
Our middleware (src/middleware.ts, TASK 11 branch) sets the cacheable header for anonymous public HTML; the identical code produces it locally and does NOT survive to prod. Therefore the override sits in the hPanel/LiteSpeed edge layer. NOT VERIFIABLE FROM REPO: which hPanel control (LiteSpeed cache / CDN toggle) owns the override — owner can flip it in hPanel; the app side is done and correct. The stale-build hypothesis is excluded: the runtime is datable (x-app-rev) and current.

## Unit 4 — Batch 2 angle F, measured (2026-09-23)

**1. Middleware active-user check, per-request cost (measured, not inferred).**
The check runs ONLY on /admin/* + /api/admin/* requests (middleware.ts; public traffic never touches it). It is the PK-indexed lookup `SELECT 1 FROM users WHERE id = ? AND is_active = 1` on a table measured at 1 row (local snapshot; prod count rides the audit). Benchmark of the exact statement, better-sqlite3 prepared, 1e6 ops, warm:
```
rows=5:   692 ns/lookup (0.69 µs)
rows=500: 777 ns/lookup (0.78 µs)  — growth 1.12x for 100x rows (~O(1), PK index)
```
At 100x users the per-request cost remains sub-microsecond — negligible against network/render costs. NOT VERIFIABLE FROM REPO: prod's real users-row count (audit will supply it).

**2. Snapshots: NONE have run.** Last observable backup anywhere: `data/backups/alaya-amazonlinks-admin-20260905072859.db` (Sep 5) — dormant since, matching the owner's statement. The in-app snapshot system (GET/POST /api/admin/snapshots, SNAPSHOT_DIR policy-guarded) exists but has never produced a file (no snapshot-named files exist in the observable tree). pm2/cron do not exist on this host, so nothing schedules backup-db.sh. NOT VERIFIABLE FROM REPO: whether hPanel offers a scheduled job — OWNER ACTION. Fallback that requires no scheduler: POST /api/admin/snapshots (manual, in-app, policy-guarded), observable by re-listing the snapshots endpoint.

**3. RUNBOOK stale pm2/VPS passages rewritten to platform truth (this commit):** GeoLite2 restart step, both login-lockout node commands (marked not-executable on this host; usable against a downloaded copy), DEBUG_IP toggle (hPanel + redeploy instead of pm2), AUTH_SECRET rotation (host env config + redeploy; canary is the proof), external-env symlink block (marked not-executable here). scripts/ untouched — nothing deleted.

## Unit 5 — content decisions (REPORTED, not fixed — owner owns these)

Measured against PRODUCTION 2026-09-23, canary 1c531b2 (categories API + nav/footer source + status probes).
Count arithmetic: top-level product_counts (0+9+4+3+4+0)=20 = published products exactly. (Parents include
children; summing all 48 rows = 40 = double-count. Per-subcategory: kitchen 5, living-room 0, bedroom 1,
decor 2, lighting 1, organization 0, furniture 0; skincare 4, makeup 0, haircare 0, body-care 0, fragrance 0,
beauty-tools 0, beauty-wellness 0; headphones 0, smart-home 0, computers 0, phone-accessories 0, wearables 0,
home-tech 0, audio 3; luggage 1, carry-on 0, travel-bags 0, travel-accessories 3, packing 0, travel-tech 0,
weekend-essentials 0; all 8 fashion children 0; all 8 lifestyle children 0.)

### Top-level categories with zero published products

| slug | published | in header nav | in footer | sitemap | page status | seo copy | featured |
|------|-----------|---------------|-----------|---------|-------------|----------|----------|
| fashion | 0 | YES (navLinks[1]) | YES (Discover) | excluded (P8) | 200, honest empty state | written | 1 |
| lifestyle | 0 | NO | NO | excluded (P8) | 200, honest empty state | written | 0 |

RECOMMENDATIONS (owner decides; nothing edited):
- **fashion — populate, or remove from navigation.** It is the only empty category a visitor can reach in
  one click (header + footer), and the click ends in an empty page — the exact trust defect class this
  project has been eliminating. The written SEO copy + featured=1 say populate was the intent; if fashion
  content is genuinely near-term, populate via the import path (Unit 1 contract). If not near-term, remove
  the two nav links and leave the row + page live.
- **lifestyle — populate or remove the entity.** No nav presence anywhere, featured=0: an invisible
  pillar with 8 designed children. Least-work coherent option is leave-as-is (no nav, no sitemap, 200 by
  URL); but a designed 8-child taxonomy with zero rows is a half-finished entity — same class as the old
  nippies finding. Either import into it or delete the tree.

### Brands with zero published products

NONE on production. All 5 prod brands carry published products (muji 6, aesop 4, le-creuset 4, away 3,
bang-olufsen 3). The zero-product brand case exists only in the local snapshot (puma, local-only, never
reached prod) and in the guard's fixture seeds. Nothing to decide on prod.

### Article backfill path (owner does this; the picker is live at canary 1c531b2)

The three grandfathered articles (FINDINGS-BATCH2.md GRANDFATHERED EXCEPTION):
1. best-kitchen-essentials-2024 → /admin/articles/<id>
2. aesop-skincare-review       → /admin/articles/<id>
3. smart-home-products-2024    → /admin/articles/<id>

Exact in-editor steps, per article:
1. Admin → Articles → open the article.
2. In the body textarea, place the cursor where the link belongs.
3. In the product picker: search by product name (catalogue search, live results) →
   **Insert link** drops `[product:slug]` at the cursor; **Add to related** adds it to
   related_products, which renders the "Products referenced in this article" block.
4. Save. On publish the P9 gate resolves every marker/related entry/existing /product/ link against live
   published rows — a bad or dead reference is refused with 422 naming the slug, at the editor, not days later.
5. The render transform turns markers into inline product links server-side on the public page.

Catalogue fit per article (facts, not prescriptions):
- best-kitchen-essentials-2024 → 5 kitchen products exist. Fits.
- aesop-skincare-review → 4 aesop products exist. Fits.
- smart-home-products-2024 → the catalogue has ZERO smart-home products (smart-home count 0; electronics is
  3 audio items). MISSING: no correct product to link until the catalogue gap is filled. Populating the
  smart-home category (or re-slugging the article) is a prerequisite, not an editor task.

## SCALE RULING — the cache ceiling consequence (owner directive 2026-09-23, commit follows)

Measured at canary 9589dfc (= pushed tip). Evidence-first, numbers not adjectives.

### 1. Live two-header state (production, 5 routes)
/ , /products , /product/muji-aroma-diffuser , /journal , /sitemap.xml — ALL:
  cache-control: no-store, no-cache, must-revalidate
  x-hcdn-cache-status: DYNAMIC          (nothing cached, any route, any age; Age header absent)
  x-app-rev: 9589dfc
Prod TTFB (5 fetches, anonymous /): 133–145 ms — ~120 ms of it network+edge, ~15 ms origin render.

### 2. Origin render isolated (same tree 9589dfc, local prod-copy stack, loopback, anonymous)
home      p50 ~15 ms (15.0, 15.2, 15.3, 14.3, 16.3); first-cold ~18 ms
/products p50 ~7  ms (7.5, 6.9, 7.2, 7.3, 7.6);                first-cold ~23 ms

### 3. Capacity arithmetic (home render = 15 ms => 1 core ~66 req/s; products = 7 ms => ~143 req/s)
 hPanel plan CPU-seconds/s | home rps | products rps | pageviews/day (home-equiv)
 1.0  (entry shared)      |   66     |    143       |   ~5.7M
 2.0  (mid shared)        |  132     |    286       |  ~11.4M
 0.5  (throttled moment)  |   33     |     71       |   ~2.8M
Cross-checks: 20 products x 10k pageviews/mo = 200k/mo ~ 0.08 rps avg, 10-20x peak = 0.8-1.6 rps
= 1-2% of one core. 10x catalogue = 20-30 rps = 30-45% of one core. Both fit WITHOUT any cache.
JSON APIs are lighter (5-15 ms): ~2x these rps. Local numbers carry a faster CPU than the
shared host — treat as upper bounds; even a 3x penalty leaves 20+ rps/core.
    10x current traffic  => comfortable on the current plan (single-digit % of one core)
   100x current traffic  => measurable but fine at current catalogue (20-40% of one core)
100x WITH 10-50x catalogue => first real ceiling; needs the cache ON and, later, heap truth

### 4. The REAL constraint is RAM, and it is cache- indifferent
Per-request render memory ~2-5 MB (Next+React). Page-cache growth, not per-request cost,
sets the wall: 20k products ~ 0.5-2.5 GB, 100k ~ 2.5-12 GB vs RAM UNKNOWN (owner hPanel read).
Chunked import (10k rows/file) keeps memory bounded for population. GC pressure from
~200 MB of live JS heap adds jitter long before the render cost does.
   10x current traffic  => OK (few hundred MB RAM)
  100x current traffic  => OK at current catalogue (still <1 GB)
100x + 100k catalogue   => NO on a small shared plan; needs RAM + possibly the cache ON
Answer to "millions of users": NO under this configuration as a steady state — not because
rendering is slow (15 ms is fine) but because (a) one small shared Node process has finite
RAM, (b) every request is a DYNAMIC origin hit with zero CDN absorption, and (c) the live
launch command is UNVERIFIED — the only heap figure in the repo is ecosystem.config.cjs's
LEGACY 200 MB cap from the dead pm2 path, kept as a dead record; the LIVE value is
NOT VERIFIABLE FROM REPO. With the edge cache ON, anonymous HTML (the overwhelming
share) becomes CDN-served and the origin ceiling stops being the user-facing ceiling.

### 5. The fix is host-side, in this order — each with its observable change
(0) Baseline NOW: two headers as in (1) — no-store + DYNAMIC on every route.
(1) hPanel LiteSpeed/CDN cache for the domain: ENABLE. Observe: x-hcdn-cache-status
    flips DYNAMIC -> HIT (or EXPIRED/MISS-then-HIT) on anonymous HTML; Age: appears and
    climbs on repeat fetches; a second identical fetch drops latency.
(2) hPanel cache TTL / "TTL for HTML" (LiteSpeed Cache for dynamic apps): set a finite
    TTL (e.g. 300 s). Observe: HIT persists for TTL window; after expiry first fetch
    shows EXPIRED/MISS then HIT again.
(3) hcdn/LiteSpeed "honor origin Cache-Control" / cache-friendliness toggle: ENABLE.
    Observe: our origin family (s-maxage=300, stale-while-revalidate=86400 — proven served
    by the same binary locally) starts being honoured; still DYNAMIC until (1) is on.
(4) If toggles are named differently on the plan, the acceptance test is invariant:
    anonymous / twice => second response x-hcdn-cache-status: HIT. If after enabling every
    cache toggle hcdn still stamps DYNAMIC, the plan does not expose it — that is a plan
    limit, not a config gap; options become plan upgrade or a fronting cache tier.
(5) NOT DONE and NOT WANTED: removing the app's no-store from middleware to make the
    edge look better while it refuses to cache — moves a header, changes nothing.
    The app's own policy is correct as shipped (cacheable family on anonymous public HTML,
    no-store where personalization demands it). Sequence proof above is the demonstration:
    same binary, two behaviours, the difference is the edge.
PROOF THE CODE IS ALREADY RIGHT: the 406e116 controlled experiment (same commit, local
origin emits the cacheable family; prod emits no-store) plus today's repeat: local stack at
9589dfc anonymous / serves
  cache-control: public, max-age=0, must-revalidate, s-maxage=300, stale-while-revalidate=86400

## CACHE ACCEPTANCE TEST — owner toggled hPanel (steps 1-3), result measured (2026-09-23)

Owner actions applied: hcdn/LiteSpeed caching ENABLED, HTML TTL 300 s, honor-origin enabled.
Acceptance test as specified: fetch / twice -> second must read x-hcdn-cache-status: HIT + Age.

### RESULT: FAIL — / never caches. The edge now ATTEMPTS caching but still REWRITES Cache-Control.

Transient during toggle application (honest record): first fetches returned 307 redirects and two
504s; resolved within ~1 minute; stability burst 10/10 x HTTP 200 after.

### The decisive table (origin truth from same tree 9589dfc at loopback vs prod after toggles)
| URL                        | ORIGIN emits                                   | PROD serves after toggles                         | prod cache-status |
|----------------------------|------------------------------------------------|---------------------------------------------------|-------------------|
| /                          | public, max-age=0, must-revalidate, s-maxage=300, stale-while-revalidate=86400 | no-store, no-cache, must-revalidate (+surrogate-control: no-store, Pragma, Expires) | DYNAMIC |
| /robots.txt                | same cacheable family                          | no-store, no-cache, must-revalidate               | MISS (every fetch) |
| /_next/static/*.css        | public, max-age=31536000, immutable            | Cache-Control: no-store, no-cache, must-revalidate| MISS (every fetch) |
| /api/products?limit=1      | no-store, no-cache, must-revalidate            | no-store, no-cache, must-revalidate               | DYNAMIC |

### What the toggles DID change
- New edge headers appeared: x-hcdn-request-id, x-hcdn-upstream-rt (origin round-trip 17-30 ms).
- Statics and /robots.txt moved DYNAMIC -> MISS: the edge now consults a cache before origin.
- MISS-every-fetch = it looked, could not STORE, re-fetched. Why it cannot store: the edge
  itself rewrites Cache-Control to no-store (title-case signature, absent from origin), and a
  cache must not store a no-store response. "Honor origin Cache-Control" is demonstrably NOT
  honoured — origin emits the cacheable family (proven same-binary) and prod overrides it.

### Verdict
- The app's code is correct and UNTOUCHED (ruling 3 respected): origin headers are exactly the
  TASK 11 policy. The remaining blocker is one edge behaviour: hcdn's own Cache-Control rewrite.
- The acceptance test's honest outcome: toggles applied != caching achieved. Either an hPanel
  setting exists that stops the rewrite (server-level LiteSpeed cache policy / "honor origin"
  variant the owner can still find) and the acceptance test is re-run, or the plan does not
  expose it — plan limit; options: plan upgrade or a fronting cache tier. No code change can
  move this; nothing in the repo is left to fix.

## PLAN LIMIT — SETTLED (owner ruling 2026-09-23)

The hcdn Cache-Control rewrite is recorded as SETTLED: a plan-level behaviour — not a repo defect,
not a config gap the owner can close from the toggles already exposed. Repo-side state: ZERO
remaining changes; the app's cache policy is correct as shipped (proven same-binary twice:
406e116 and 9589dfc). Sole remaining actor: the host vendor. If the vendor makes static assets
storable, re-run the two-fetch acceptance test (section 0 of OWNER-VERIFY.md); if they cannot,
the plan limit stands and the recorded options are plan upgrade or a fronting cache tier.

### SUPPORT TICKET TEXT — paste verbatim into live chat (owner-ordered content, in order)

Subject: hcdn rewrites Cache-Control to no-store on cacheable static assets — shared plan

Observation: the content-hashed asset
https://alayainsider.com/_next/static/chunks/2iz9-r8nk3ysc.css (under /_next/static/) is served
by hcdn with

    Cache-Control: no-store, no-cache, must-revalidate
    x-hcdn-cache-status: MISS

on every fetch, and no Age header ever appears. The origin behind hcdn emits the opposite for
the same path:

    Cache-Control: public, max-age=31536000, immutable

The origin header above is verifiable on request. This is a report of an edge-side rewrite,
not a missing origin header: the origin emits the cacheable policy, and the response actually
delivered to visitors differs from it. The success test throughout this ticket is a second
fetch of the same URL returning x-hcdn-cache-status: HIT with an Age header.

The same rewrite is visible on /robots.txt and /favicon.ico — both are served the identical
no-store Cache-Control with x-hcdn-cache-status: MISS on every fetch, no Age header — so this
cannot be dismissed as a single-asset oddity.

The origin marks this immutable, content-hashed asset cacheable for one year; hcdn rewrites
that to no-store, and a no-store response cannot be stored — so every request is a MISS back
to origin instead of a HIT.

Confirm: can shared-plan hcdn honour origin Cache-Control at all, or is the rewrite to
no-store unconditional on this plan?

If it can: is an account-level exclusion rule (cache exclusion, optimization rule, or security
rule) forcing this rewrite on our domain?

Ask: apply the smallest change you can that makes static assets storable — success test: a
second fetch of the URL above returns x-hcdn-cache-status: HIT with an Age header.

## TASK 7 — canonical + meta (executed 2026-09-23, commit eb4e07a, canary-proven poll 3)

RED (pre-fix tree): guard 3/5 failed — "Could not locate module @/app/(public)/" for every
metadata-less page (proving nothing exported metadata), "MISSING CARRIER", and the canonical-gap
message naming every static page. Contract: shared src/lib/seo.ts (base URL = sitemap's rule:
NEXT_PUBLIC_SITE_URL || prod domain); every indexable public page emits
alternates.canonical = its own path-only URL; query strings never canonical; client-component
routes (contact, search) take metadata from server layout carriers; root layout gains
metadataBase. Guard: canonical-meta.guard.test.ts 5/5 (incl. variant-collapse unit tests).

PROD PROOF (x-app-rev eb4e07a):
  /                              -> <link rel="canonical" href="https://alayainsider.com"/>
  /products                      -> .../products
  /product/muji-aroma-diffuser   -> .../product/muji-aroma-diffuser
  /brand/muji                    -> .../brand/muji
  /category/beauty/skincare      -> .../category/beauty/skincare
  /journal/aesop-skincare-review -> .../journal/aesop-skincare-review
  /products?search=Aesop&sort=price_asc -> .../products   (variant collapse LIVE)
  /contact, /search              -> self (via layout carriers)
Suite at tip: 53/53 suites, 423 passed; tsc clean.

## TASK 8 — og + og:image per page (executed 2026-09-23, commit c278862, canary-proven poll 2)

OWNER'S MEASUREMENT (reproduced exactly pre-fix): og properties on / and a product page = 3 each
(the ROOT layout's triple stamped verbatim — product og:title was literally "Alaya Insider");
og:image on both = 0. Sharpened finding: og was not missing, it was UNDIFFERENTIATED — every share
card said the site name, no og:url anywhere. Next 16 auto-derives twitter:* from openGraph, so the
fix carries twitter too (prod served twitter:card with zero twitter config in src/ — mystery closed).

CONTRACT (ogMeta in src/lib/seo.ts): og mirrors the PAGE (title/description/url/type);
og.url == the TASK 7 canonical; og:image follows the DATA, never invention —
product -> primary_image, category -> image, brand -> logo, collection -> cover_image,
article -> featured_image, comparison -> first LIVE member's primary_image; rows without images
get NO og:image (prod today: brands' logo, collections' cover_image, articles' featured_image all
EMPTY — MISSING per class, nothing invented); index pages emit the site default image IFF the owner
drops the file at public/images/og-default.jpg (rule gated on the real file — a 404 share image must
never ship). Guard og-meta.guard.test.ts 6/6 red-first (5/6 red on pre-fix tree).

PROD PROOF at c278862 (owner's probe re-run):
  home:    og=4 (was 3) og:image=0 — correct: no default file exists yet
  product: og=5 (was 3) og:image=1
    og:title  = "Muji Aroma Diffuser — Honest Review | Alaya Insider" (the row's seo_title, NOT "Alaya Insider")
    og:url    = https://alayainsider.com/product/muji-aroma-diffuser  (== canonical)
    og:image  = https://alayainsider.com/images/products/muji-aroma-diffuser.jpg  (URL serves 200)
    twitter:title auto-derived = the product title
Two flagged consequences: (1) og:type stays 'website' on products by choice — the 'product' type
wants price data, and TASK 3's fabrication quarantine forbids inventing it; (2) the product's
og:title now surfaces the TASK 15 residue in share cards: the prod row's own seo_title still says
"Honest Review" — one more reason for the owner's TASK 15 article edit.
Suite at tip: 54/54 suites, 429 passed; tsc clean.

## TASK 15 — review-claim strip, executed (owner disposition 2026-09-23, commit bb33b18, canary poll 2)

Policy as ruled: emission-level only — prod rows untouched; the app never emits a claim the row
cannot support; guard asserts it permanently. TWO-TIER (schema-audited):
- EXPERIENTIAL ("Honest Review", "tested", "we recommend", "our verdict", "review"): NEVER
  emittable — products has NO testing/methodology/reviewer fields, so no row can support them.
  Stripped unconditionally, even if opinion fields are full.
- JUDGMENT ("Worth It?", "Best X", "Buy-It-For-Life", "Ultimate", "top pick", "editor's choice"):
  emittable ONLY with opinion basis — hasJudgmentBasis() = why_we_recommend OR buying_advice OR
  best_for non-empty, OR (pros >= 2 AND cons >= 1), JSON-in-TEXT parsed safely.

BEFORE -> AFTER (prod <title>, all 20 pages re-measured at bb33b18):
  muji-aroma-diffuser:      "...— Honest Review | Alaya Insider"  -> "Muji Aroma Diffuser | Alaya Insider"  (STRIPPED, experiential)
  aesop-resurrection-hand-wash: "... — Worth It?"            -> unchanged (JUDGMENT, basis verified on page)
  le-creuset-dutch-oven:        "... — Buy-It-For-Life"      -> unchanged (JUDGMENT, basis verified)
  away-carry-on:                "... — Best Travel Luggage"  -> unchanged (JUDGMENT, basis verified)
  bang-olufsen-beosound-a1:     "... — Best Portable Speaker"-> unchanged (JUDGMENT, basis verified)
  other 15 titles: neutral descriptors, unchanged.
BASIS VERIFICATION (the decisive check): public API strips opinion fields (allow-list) so API
probes read 0; the PAGE BODY is the proof — every probed row renders "Why We Recommend It: A
practical, well-designed carry-on that balances durability with smart features." + "Best For:
Frequent travelers…" + "What We Like: + Excellent build quality + Great interior organization…".
The four surviving judgment titles are therefore BACKED by rendered opinion content — exactly the
ruled semantics. Stripped page's og:title + twitter:title follow the sanitized <title> (proven).

Guard: task15-claims.guard.test.ts 5/5 red-first (5/5 red pre-fix: no sanitizer existed).
Cross-guard: TASK 8's og:title expectation updated to the sanitizer's site-suffix convention.
Suite at tip: 55/55 suites, 434 passed; tsc clean.

### TASK 15 CONTENT PLAN — the checklist that makes "Honest Review" defensible

Schema audit: products has why_we_recommend, best_for, benefits, pros, cons, buying_advice,
specifications — OPINION fields only. NO testing-period, methodology, or reviewer-identity fields
exist. That is the gap; the checklist below fills it FROM THE ADMIN YOU ALREADY HAVE (custom fields
via import or editor) — no new system.

Per product, fill while importing (one pass in the CSV, or the editor after):
[ ] test_period        — e.g. "3 weeks daily use"        (basis for "tested")
[ ] test_method        — e.g. "compared side-by-side with X and Y in the same kitchen" (basis for methodology claims)
[ ] reviewer_name      — who tested it                    (basis for "we recommend")
[ ] reviewer_date      — when                             (freshness signal; prevents stale-test claims)
[ ] verdict            — one sentence the title can quote (basis for "Honest Review: <verdict>" shape)
Rule once populated: "Honest Review" may appear in a title ONLY when all five are non-empty for
that row; the guard's EXPERIENTIAL tier then gates per-row instead of never.
Import contract note: add the five columns to the sample CSV the same day the fields exist so
the importer maps them by header name (Unit 1 contract does the rest).

## INCIDENT 2026-09-24 — cause evidence (code, not hypotheses)
Visibility predicate (ONE shared implementation, src/lib/products-page-data.ts — the /products page and /api/products both call getProductsPageData):
  visible  = status = 'published' AND deleted_at IS NULL
  hidden by status      : draft, in_review, ready, archived, out_of_stock, expired (CHECK constraint set, product-write-validation.ts PRODUCT_STATUSES)
  hidden by soft-delete : ANY status with deleted_at IS NOT NULL
  admin list renders an unrecognised status as the neutral gray chip (ternary chain falls through to bg-gray-100 text-gray-500) and prints the raw string — no crash, no invented label.
deleted_at writers census (grep src/ scripts/): products — ONLY [id]/route.ts DELETE and [id]/restore; articles — articles/[id]/route.ts (articles, not products). Scripts touching status: fix-amazon-links.js (slug-addressed, 4 archive + 4 draft, deleted_at never written) and apply-amazon-fixes route (same shape). None ran via the app in the last 48h; the last-48h commit list (bf2fc2c..77491fc) touches click transport/analytics/loading/privacy-copy only.
Import key answer (owner question 2, exact): the importer does NOT match existing rows at all. src/app/api/products/import/route.ts insertProduct(): slug = slugify(row.name) → uniqueSlug() re-suffixes on collision — it CREATES, never UPDATES. 'Product not found' cannot come from it (its failure strings: row parse errors, 'Unknown category …', 'Unknown brand …', insert errors). Where 'Product not found' lives: admin/products/[id]/route.ts (GET :49, PUT :80, DELETE :225) and [id]/restore :36, plus public api/products/[id] :33 — ALL addressed by id-or-slug UUID paths. A user holding a scraped file of ASINs + titles can, TODAY: create NEW draft/published rows keyed by slugified title (title is the required key; ASIN columns india_asin/us_asin build affiliate links). They CANNOT update, un-archive, or re-price existing rows with that file. Contract defect for the import plan (its own unit, next): accept ASIN as the stable external key, title fallback only with an explicit ambiguity report, never silent.
Bulk-restore run contract (for the operator, NOT run by the agent): POST /api/admin/products/bulk-restore would, on the incident prod state, bring back ALL 20 soft-deleted rows — rows whose stored status is 'published' return PUBLISHED (catalogue restored), rows stored 'archived' return as 'draft'. The response reports restored count, per-row name/slug/status, per-status tally, remaining, before/after. Nothing schedules or calls it.

## INCIDENT UNIT 2 — the import contract after the fix (operator-facing)
A scraped CSV of ASINs + titles can now: UPDATE any existing (alive) product by ASIN — prices, descriptions, links, images land on the SAME row/URL; create genuinely new products (needs category/brand to exist + at least one ASIN); and it REFUSES with named errors: unknown category/brand (P4), archived-ASIN matches (restore first, never auto-resurrect), same-ASIN-twice-in-one-file, title-duplicates (named ambiguity telling the operator to either supply the row's real ASIN or rename), non-numeric prices, mismatched operator slugs. The importer NEVER: silently re-suffixes a slug, silently overwrites, silently resurrects, or changes a product's URL slug. Columns: asin (new, the key) | india_asin/us_asin (legacy aliases) | slug (optional, must equal the name's slug) | all prior columns unchanged.
