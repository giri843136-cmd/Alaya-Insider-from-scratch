# ALAYA INSIDER — customer-experience & reliability audit

**Date:** 2026-11-26 · **Branch:** `arena/05a46346-alaya-insider-from-scratch`
**Method:** probes against a production build (`next build` + `next start`) of this branch, then
fixes, then re-probe. No claim in this file comes from reading a checklist.

---

## 0. One correction to the brief, up front

The brief describes the stack as **Next.js + Node 22 + Supabase**. This repository contains
**no Supabase at all** — no `@supabase/*` dependency, no client, no reference anywhere in `src/`:

```
$ node -e "…filter deps for supabase|postgres|prisma|drizzle…"   → NONE
$ grep -rl "SUPABASE" src .env*                                   → (nothing)
$ node -e "…dependencies…"                                        → better-sqlite3 ^13.0.3
```

The database is **SQLite** (`data/alaya.db`, 32 tables), accessed only from server-side route
handlers. That changes several parts of the brief rather than blocking them:

| Brief item | Reality here |
|---|---|
| Supabase RLS | **N/A** — no Postgres, no RLS to verify. Access control is "server-side only, no browser credentials". |
| `service_role` key exposure | **N/A** — no such key exists in this codebase. |
| Postgres full-text / `pg_trgm` search | **N/A** — search is SQLite `LIKE` + a JS correction layer. |
| Supabase timeouts / outages (Part 9, 10) | Applies as "database read/write failure" — tested by reasoning over the code paths and by the client's error states; I did not take the DB offline to force it. |

If a Supabase migration is planned, the fuzzy layer in `src/lib/fuzzy-match.ts` is
storage-agnostic and survives the move; the rate limiter is not (see Remaining risks).

**Production status (Part 19/20-G): not verified.** This sandbox cannot reach
`alayainsider.com` (outbound requests are blocked to that host), so every result below is
**this branch on a production build**, not the live deployment. I will not claim the live site
was tested. Deployment is automatic on merge; nothing in this audit requires a manual step.

---

## 1. Issues discovered and fixed

All five search defects were **reproduced against the running build first**, then fixed, then
re-probed. "Was → now" numbers are measured, not estimated.

### 1.1 Apostrophes broke the whole query — `le creuset's` → 0 results

- **File:** `src/lib/fuzzy-match.ts` (new `foldQueryWords`)
- **Cause:** folding kept the possessive as its own one-letter word (`s`). Every-word-must-match
  then failed the entire query, so a correctly spelled brand with a possessive apostrophe
  returned nothing — and an empty search on a brand the catalogue stocks is the worst possible
  answer.
- **Fix:** a separate query folder strips possessives (`creuset's` → `creuset`) and other
  apostrophes (`don't` → `dont`). `foldWords` is untouched, so the index/display contract and its
  pinned tests are unchanged.
- **Result:** 0 → **4 products**.

### 1.2 Hyphenated and joined spellings did not meet — `head-phones`, `handwash` → 0

- **File:** `src/lib/fuzzy-match.ts` (`wordMatches`, `matchScore`)
- **Cause:** the catalogue stores "Hand Wash" as two words and "headphones" as one. A visitor's
  hyphen or missing space produced tokens that could not match either way.
- **Fix:** two additions — a **suffix rule** (`wash` matches the tail of `handwash`, 4 chars min)
  and a **compact match** (`handwash` found inside the joined candidate words).
- **Result:** `head-phones` 0 → **1**, `handwash` 0 → **1**, `hand wash` → `Handwash` **1**.

### 1.3 Pack sizes gated the search — `muji aroma diffuser 200ml` → 0

- **File:** `src/lib/fuzzy-match.ts` (`isNoiseToken`, `parseQuery`)
- **Cause:** every query word had to match, including `200ml`, `500`, `5.5qt` — shelf-label
  noise that no product title carries.
- **Fix:** digits, digit+unit tokens and one-character fragments are excluded from the words that
  must match. Single-letter units (`m`, `l`, `g`) are deliberately **not** treated as units, so
  a brand such as **3M** is never discarded.
- **Result:** `muji aroma diffuser 200ml` 0 → **1**, `aesop hand wash 500` 0 → **1**.

### 1.4 Transposed letters were invisible — adjacent swaps cost two edits

- **File:** `src/lib/fuzzy-match.ts` (`boundedDamerauLevenshtein`, `matchBudget`)
- **Cause:** plain Levenshtein charges 2 for swapping two adjacent keys (`samsnug` →
  `samsung`), which is outside the budget of a short word. Transposition is the most common
  phone-keyboard slip there is.
- **Fix:** Damerau (adjacent transposition = 1 edit), plus a same-first-letter allowance of one
  extra edit on exactly four-letter words — which is what makes `miju` reach `muji` without
  letting `cat` reach `cow`.
- **Result:** `miju` 0 → **6 products**.

### 1.5 One wrong word sank a good multi-word query — `away carry on cabin` → 0

- **File:** `src/lib/fuzzy-match.ts` (`matchScore` relax mode), `src/app/api/search/route.ts`
- **Cause:** all-or-nothing matching. A shopper who names four correct attributes and one
  descriptor the title omits (`cabin`) got nothing.
- **Fix:** a **second, relaxed pass** runs only when the strict pass found zero. It requires at
  least **two** content words covering **≥60%** of the query, and scores those hits at **half
  weight**, so a relaxed result can never outrank a strict one. One shared word is never enough.
- **Result:** 0 → **1 product** (`Away Carry-On`), and `muji sofa` / `tractor tyre` still return
  nothing.

### 1.6 "Did you mean" threw away the half of the query that was right

- **File:** `src/lib/fuzzy-match.ts` (`suggestQuery`), route wiring
- **Was:** `aroma difuser` → suggestion `diffuser`.
- **Fix:** correct only the words that need correcting, in place, keeping correct words and
  pack sizes as typed.
- **Now:** `aroma difuser` → **`aroma diffuser`**, `le crusett` → **`le creuset`**,
  `mujii` → **`muji`**, `aesopp` → **`aesop`**.

### 1.7 A perfect product search could be labelled "no exact match"

- **File:** `src/app/api/search/route.ts`
- **Was:** one `fuzzy` flag covered products **and** articles **and** departments. Searching
  `muji` returned six exact Muji products and still said "no exact match — showing close
  matches", because a department fuzzy-matched.
- **Fix:** the flag now describes the **products**; a fuzzy article or department only speaks
  when there are no products at all.
- **Now:** `muji`, `aesop`, `away`, `le creuset`, `muji aroma` → `fuzzy: false` (exact).

### 1.8 "Unrelated products because they share a character" — `cat` → two Le Creuset skillets

- **File:** `src/lib/fuzzy-match.ts`
- **Was:** an edit-distance match was allowed from three characters, so `cat` (one deletion from
  `cast`, in a cast-iron description) surfaced skillets. This contradicts the brief's explicit
  rule.
- **Fix:** edit-distance matching now requires **four** characters. Exact and prefix matching for
  three-letter words is unchanged.
- **Now:** `cat` → **0**. `zzzqqqxxx`, `tractor tyre`, `@#$%^`, `sofa refrigerator` → 0.

### 1.9 `/api/search` was the last unauthenticated route with no rate limit

- **File:** `src/app/api/search/route.ts`
- **Finding:** contact and newsletter were already limited (5/min, `src/lib/rate-limit.ts`
  imported); search was not, and each request runs a `LIKE` pass, may scan 500 rows in JS, and
  writes a `search_logs` row — an open loop costs CPU and grows the table.
- **Fix:** 60 requests/minute per IP, `429` + `Retry-After`. The body keeps the normal response
  shape so the UI's existing error path (retry button) handles it without special-casing.
- **Not a substitute for an edge limiter** — see Remaining risks.

---

## 1b. Second pass — filters (Part 2) and pathological product data (Part 3)

### Filters: two defects, both reproduced then fixed

| Probe | Was | Now |
|---|---|---|
| `/products?brand=Muji` (capital M) | **0 products** | **6** |
| `/products?brand=Le Creuset` (display name) | 0 | **4** |
| `/products?brand=Bang & Olufsen` | 0 | **3** |
| `/products?min_price=abc` | **0 products** (invalid filter applied as "match nothing") | **20** — ignored |
| `/products?min_rating=abc` | **0 products** | **20** — ignored |
| `/products?category=Beauty` | 0 | **4** |

- **File:** `src/lib/products-page-data.ts`
- **Cause:** filters compared the raw string to the stored **slug** (`b.slug = ?`), case-sensitively, and pushed `parseFloat('abc')` = `NaN` straight into the SQL `WHERE`. A bookmarked or hand-typed URL for a brand that exists returned an empty catalogue; an invalid number emptied it too.
- **Fix:** slug comparisons are case-insensitive, brand matches slug **or** display name, category matches its slug case-insensitively, and a non-numeric price/rating filter is **ignored** rather than applied.
- **Unchanged:** `brand=Nomatch` → 0 (a genuine miss must stay empty), price/rating filters that are numeric still filter, `?sort=bogus` and `?page=999` still fall back instead of erroring.

### Pathological product data: eight rows, one real database, two defects

I copied the database and inserted eight rows no human would design a page for — **no image, no brand, no category, no affiliate link, a 280-character title, quotes + `<script>` + unicode in the name, `javascript:` affiliate destinations, and a row with every optional field empty** — then served them with `next start` against that copy (`DATABASE_PATH`).

All eight: **200, no stack trace, no SQL, no table name, no XSS** (the `<script>` was escaped as text). Two defects did surface:

1. **`javascript:` reached the page.** React refused the click at runtime ("React has blocked a javascript: URL"), so nothing executed — but the unsafe string was still serialized into the page payload for every visitor, and the only thing standing between it and an href was a framework check.
   - **Fix:** `src/lib/outbound-url.ts` — only absolute `http(s)` URLs survive; `javascript:`, `data:`, `vbscript:`, `file:`, `//host`, relative paths and unparseable values become `''`. The product page funnels every row through `withSafeAffiliateUrls()` before anything renders, so no consumer can emit a non-http href.
   - **Now:** `javascript:` appears **nowhere** in the served HTML for that product.
2. **A product with no photograph rendered an empty grey frame** with a decorative icon — no image, no name, nothing for a shopper or a screen reader.
   - **Fix:** `ProductGallery` falls back to the same generated `ProductPlaceholder` the cards use (original artwork, never an Amazon asset), with its own aria-label. The page passes name, category and a stable seed.
   - **Now:** all three no-image products render artwork; the aria text "No photograph yet" is present.

**Already correct, and left alone:** missing affiliate links already render "Shopping links are temporarily unavailable" with no dead button and no invented price; missing brand/category already hide those fields instead of printing placeholders; the affiliate disclosure is present on every product page.

**Empty-field row (everything optional blank):** 200, graceful, honest — *"Shopping links are temporarily unavailable"*, no invented data.

---

## 1c. Verified again after the second pass

```
search:   miju 6 · head-phones 1 · le creuset's 4 · away carry on cabin 1
filters:  brand=Muji 6 · brand=Le Creuset 4 · brand=Bang & Olufsen 3 · brand=Nomatch 0
          min_price=abc 20 · category=Beauty 4
pdp:      javascript: absent · placeholder artwork present · no stack/SQL in any page
```

Gates after the second pass: **147 suites / 1339 tests**; after Part 4: **148 suites / 1355**; after Part 6: **149 suites / 1365 tests**, tsc clean, eslint 0 errors, build ok.

---

## 1d. Third pass — Amazon destinations (Part 4)

The brief is explicit here: keep both marketplaces and their affiliate parameters, never fabricate an Amazon URL, never render a buy button pointing nowhere, and make the external destination clear. Four defects, all reproduced with real rows in a scratch database, all fixed.

| # | Defect | Evidence | Fix |
|---|---|---|---|
| 1 | **Fabricated Amazon URLs.** `storeAffiliateUrl` rewrote *any* stored host to the store's marketplace and stamped our tag: `https://shop.example.com/p/42?ref=alaya` became `https://www.amazon.in/p/42?ref=alaya&tag=alayainsider-21` and the page said "Check price on Amazon.in". | `/product/edge-thirdparty-link` | Only an Amazon host (`isAmazonHost`) may be re-pointed at a marketplace; anything else is returned exactly as stored. |
| 2 | **Affiliate tags were overwritten.** `searchParams.set('tag', defaultTag)` replaced whatever tag the row carried. | `storeAffiliateUrl` | A present tag is preserved; the partner tag only *fills in* when missing. `th`, `psc`, `linkCode` and every other parameter pass through untouched. |
| 3 | **Labels ignored the destination.** A `.com` link in the India column was advertised as "Shop on Amazon.in / Check price on Amazon.in". | `/product/edge-swapped-market` | The provider name is read off the resolved URL host: Amazon marketplaces are named as such, any other retailer is named as itself ("Shop at shop.example.com", chip "Retailer", heading "Where to buy"). |
| 4 | **Buttons pointed nowhere.** A link failing the http(s) guard became `href=""`, which reloads the current page; the US card also ignored the `global_active` switch. | code + `/product/edge-global-off` | Destinations resolve through `safeOutboundUrl`; no valid destination → "Shopping links are temporarily unavailable" (PDP) or a disabled "Shopping link unavailable" note (compare CTA). Both stores honour their own admin switch. |

Also added: every CTA carries a visually-hidden "(opens in a new tab)", and the panel states that the price and availability on the destination are the retailer's, not ours.

**Verified after the fix**

```
/product/edge-thirdparty-link   href stays https://shop.example.com/p/42?ref=alaya
                                "Shop at shop.example.com" · "Check price at shop.example.com" · Retailer
/product/edge-swapped-market    .com link labelled "Shop on Amazon.com" (was "Amazon.in")
/product/edge-global-off        global_active=0 → no Amazon.com card at all
/product/muji-aroma-diffuser    Amazon.in -21 and Amazon.com -20 kept, labels unchanged
/compare/beoplay-h95-vs-beoplay-ex  200, both CTAs tagged, disclosure + "(paid link)" present
every page checked              0 anchors with href="" (home, /products, /products?brand=Muji, /categories, PDP, compare)
```

Tests: `src/lib/__tests__/unit-amazon-destinations.test.ts` — 16 tests (fabrication, tag preservation, parameter passthrough, host recognition, no empty destinations, label source, both switches, new-tab notice).

---

## 1e. Fourth pass — comparison pages and shared JSON parsing (Part 6)

Seven pathological comparison rows were inserted into the scratch database and requested:

| Row | Result |
|---|---|
| `/compare/does-not-exist` | 404 ✓ |
| published comparison | 200, both CTAs tagged, disclosure + "(paid link)" ✓ |
| `product_ids = []` / two unknown ids / one id | 200, honest empty or partial state ✓ |
| one member with no affiliate link | 200, that column shows "Shopping link unavailable" ✓ |
| **`product_ids = '{"not": "an array"}'`** | **500** |

**Defect (fixed):** `JSON.parse(comparison.product_ids || '[]')` was unguarded in both the page and its `generateMetadata`, so one malformed row produced a 500 on a public page — the only pathological case in the sweep that did not degrade. Comparisons are now parsed by `parseIdList` (never throws, drops junk, de-duplicates, caps at 8 members); member pros/cons/benefits use `parseStringList`.

**Same class, higher stakes (fixed):** the homepage ran `JSON.parse(s.content || '{}')` over `homepage_sections` with no guard. `JSON.parse('{broken json')` throws, so a single corrupt section would blank the entire storefront. It now goes through `parseContentObject`, verified by serving the homepage against a scratch database with a deliberately broken announcement section: **200**, rest of the page intact.

New shared module `src/lib/json-lists.ts` (+10 tests) so the pattern cannot regress: no public page parses a database column directly.

---

## 1f. Fifth pass — journal, categories, brands and routing (Parts 7, 8, 11)

A 22-route sweep of the running build. **No defects found in this pass**, and the honest negatives belong in the record:

| Route | Result |
|---|---|
| `/journal`, `/journal?page=2` | 200 |
| all three articles | 200, one `<h1>`, real publication date ("November 26, 2026") and reading time rendered |
| `/journal/nope` | 404 ✓ |
| `/category/beauty`, `/category/electronics` | 200 |
| `/category/nope`, `/category/__parked-legacy__` | 404 ✓ (a parked placeholder category is correctly not public) |
| `/brand/muji` | 200; `/brand/nope` 404 ✓ |
| `/categories`, `/brands`, `/compare`, `/collections`, `/saved`, `/about`, `/contact`, `/terms`, `/privacy-policy`, `/affiliate-disclosure` | 200 |
| `/products/muji-aroma-diffuser` (wrong prefix), `/products/nope`, `/nope` | 404 ✓ |

Journal articles carry **no byline** (`author_id` is null on all three) and **no product cards** (`related_products` is `[]`) — both sections hide rather than invent an author or a product, exactly as the brief requires.

Every response was checked for `SQLITE`, `better-sqlite3`, `node_modules`, `TypeError:` and stack-frame text: none appeared in any body.

---

## 1g. Sixth pass — the forms (Part 9) and server failure (Part 10)

Both routes were exercised against a copy of the database, with a distinct `X-Forwarded-For` per case so the limiter did not mask results.

**Part 9 — what was already right:** empty and malformed email → 400 with a plain sentence; `  Probe@Example.COM ` normalised and accepted; a repeat address → 200 "You are already subscribed!" with no duplicate row; oversized email → 400; malformed JSON body → 400, never a 500; XSS-shaped content stored as text (React escapes on render); 5-per-minute limiter per IP, no internals in any message.

**Two defects, both fixed:**

| # | Defect | Evidence | Fix |
|---|---|---|---|
| 1 | **Silent truncation presented as success.** A 6,000-character message was stored as 5,000 and answered "Thank you for your message" — a third of what the customer wrote discarded without a word. The same for a 200-character first name (stored as 120). | `POST /api/contact`, `POST /api/newsletter` | Over-limit content is refused with the limit stated ("Your message is too long — please keep it under 5,000 characters"). A message exactly at the cap is still stored whole. |
| 2 | **429 without `Retry-After`.** Both routes said "please wait" without saying how long (the search route has carried the header since Part 1). | 6th request from one IP | `Retry-After: 60` on both. |

One existing test had to be corrected rather than the code bent to it: `unit-form-validation.test.ts` asserted `ok: true` with the message silently sliced — i.e. it pinned the defect. It now asserts refusal with the stated limit, and a second test keeps the "exactly at the cap, stored whole" guarantee. The comment in the test says why the expectation changed.

**Part 10 — server failure.** With `DATABASE_PATH` pointed at a file that is not a database: every page answers 500 with no stack trace, no SQL, no file paths — the client error boundary then renders the house-style "This shelf did not load" page with a retry button and a reference digest.

Two gaps found:

| # | Defect | Was | Now |
|---|---|---|---|
| 3 | `/api/products` and `/api/search` answered **500 with an empty body** — nothing for the catalogue or the search box to show, and nothing to display. | 500, 0 bytes | **503** with the *same shape* as an empty success plus `error` ("We can't load this right now. Please try again in a moment."), `Retry-After: 30`, `Cache-Control: no-store`; the underlying message is logged server-side only. |
| 4 | The SSR error shell carries only the document title; the friendly boundary is client-rendered. | — | **Recorded as a residual risk, not fixed** (§5). A no-JavaScript visitor during a database outage sees a near-blank page. Fixing it means server-side fallbacks in each public page — a structural change to six routes, outside a reliability fix, and the audience is the intersection of "no JS" and "database down". Stated plainly rather than papered over. |

---

## 1h. Seventh pass — URLs, tombstones and motion (Parts 11, 12)

**Part 11 — measured on the running build**

| Check | Result |
|---|---|
| `/sitemap.xml` | 48 URLs, **all 48 answer 200** |
| `/robots.txt` | 200 |
| `/products/`, `/product/<slug>/` | 200, canonical to the slashless URL |
| `?page=2`, `?sort=`, `?brand=…&page=2`, `?ref=` | canonical to the base path (no duplicate-content surface) |
| `/PRODUCT/<SLUG>` | 404 with `noindex` |
| purged slug, at the original URL / slash variant / case variant / with a query | **410**, `X-Robots-Tag: noindex, nofollow`, `Cache-Control: no-store` |
| `/product/never-existed` | 404 |

**One defect, fixed:** `/product/<purged>/gone` answered 410 but was delivered with `public, s-maxage=300, stale-while-revalidate=86400` — the middleware's CDN branch overwrote the route's own `no-store`, so a permanent Gone could be served stale for a day, contradicting the comment directly above the code that sets it. The middleware now carves that surface out. Verified after: `no-store, no-cache, must-revalidate` + `Surrogate-Control: no-store`, while ordinary pages keep their CDN policy.

**Part 12 — motion and reduced motion, verified rather than assumed**

- Server HTML for `/products` contains **zero** `reveal-pending` strings and **zero** inline `opacity: 0`; nothing is hidden until the client observer registers a node, so with no JS, blocked JS or no `IntersectionObserver` the page is fully readable.
- Hiding is scoped to `.reveal-pending` (added by the observer itself), never to a global `.reveal-ready [data-reveal]` rule — the failure mode that would hide client-rendered search results and filtered cards forever.
- Every animation is inside `@media (prefers-reduced-motion: no-preference)`: a visitor who asks for reduced motion never gets one, and no `reduce` block re-enables an animation.
- Scroll-driven reveals use the browser's own `view()` timeline where supported; a browser without it renders the content plainly.

---

## 1i. Eighth pass — labels, wrapping, responsive and security (Parts 13, 14, 15)

**Measured first, on the running build.** Viewport meta `width=device-width, initial-scale=1`, `lang="en"`, exactly one `<h1>` per page, zero images without `alt`, a skip link on every page checked (`/`, `/products`, PDP, comparison, contact, search) — all correct. `/api/products` returns only the public allow-list (no `current_price`, `rating`, `affiliate_network`, tracking ids or `specifications`), every `/api/admin/*` route answers 401 unauthenticated, and the response carries `nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Strict-Transport-Security` (preload), a real CSP and a `Permissions-Policy`. `/admin` is a client-rendered shell that shows no data before authentication.

**Defects fixed**

| # | Defect | Evidence | Fix |
|---|---|---|---|
| 1 | **Contact form fields had no accessible name.** Four `<label>`s with no `for`, four controls with no `id` — a screen reader announced "edit text" with nothing else, and clicking a label did not focus its field. | `/contact` HTML: 8 control ids, only the 4 header ones associated | `htmlFor`/`id` pairs on all four, plus `autocomplete="name"` / `"email"`. Verified after: **8 of 8** controls associated, zero bare labels. |
| 2 | **Product names could not wrap.** A regenerative row with a 200-character unbroken run has no break opportunity, forcing a horizontal scrollbar on a 320px screen. | pathological name row (Part 3 fixture) | `break-words` on the PDP `<h1>`, card title, rail link, comparison links and journal links. |
| 3 | **Two carousel arrow icons were announced raw.** Their buttons were labelled, but the glyphs themselves were not hidden. | source | `aria-hidden="true"` on both; a test now fails if any icon in `src/components/public` is neither hidden nor inside a labelled/hidden wrapper. |

**Recorded, not fixed:** article and static-page bodies are rendered with `dangerouslySetInnerHTML` from admin-authored HTML with no sanitizer. That is a trust-boundary decision (the writer is an authenticated admin), not an exploitable public input path — but it means an admin account compromise, or a bad import, becomes stored XSS. Adding a sanitizer needs an allowlist that will strip editors' markup, so it belongs in a decision with the owner, not in a reliability pass. Noted in §5.

**What I cannot verify here, stated plainly:** no browser or device exists in this sandbox. The 320/360/375/390/430/768/1024/1280/1440 px sweep, touch-target sizes, focus-ring visibility and actual screen-reader output were **not** observed. What is verified is the markup those depend on: viewport, wrapping rules, labeled controls, hidden decorative icons, and `overflow-x-auto` scoping for the comparison table. Everything else in this pass is source-level, not device-level.

**Part 16 (copy).** Every public page checked (`/`, `/products`, PDP, `/contact`, `/search?q=zzzz`, `/saved`, `/compare`, `/journal`) is free of `undefined`, `NaN`, `[object Object]`, `null`, `{{`, `}}`, `SQLITE` and `TypeError` in its rendered text.

---

## 1j. Ninth pass — observability (Part 17)

Part 17 asked for structured logs, no sensitive customer data, no excessive logging, built on what exists rather than a new service.

**What was there:** `search_logs` rows per search, 65 free-form `console.*` sentences, an authenticated `/api/system-health`, no APM. A plain sentence is unparseable by a machine and nothing stopped a caller from logging an address or a token.

**What was added:** `src/lib/log.ts` — one JSON line per event (`ts`, `level`, `event`, fields), a redactor that drops any key shaped like a credential or identifier (`email`, `password`, `token`, `cookie`, `ip`, …) even if a caller passes it, string truncation so a log line cannot carry a payload, and depth/size limits so an object graph cannot be walked forever. No dependency, no transport, no config: it writes to the stdout/stderr the host already collects.

**Wired into:** the two failure paths this audit created (`api.products.failed`, `api.search.failed`), replacing the `console.error` sentences written in §1g. The other 63 calls are unchanged: rewriting every log line is exactly the kind of "improvement" that risks behaviour for no measured gain, and the count is recorded here rather than quietly claimed as done.

**Verified:** 6 tests — one line per event and parseable, level routed to the right stream, `reader@example.com` / `hunter2` / `eyJhbGciOi` / `auth_token=abc` / `203.0.113.9` all absent from the output while the operator-useful message survives, long strings truncated, deep objects stopped at `[object]`.

## 2. Already handled correctly (verified, not assumed)

These were probed and are **already right**. The saved-items row is now covered by tests, because
"it works" without a test is a claim, not a guarantee.

| Probe | Result |
|---|---|
| `/category/does-not-exist`, `/product/does-not-exist`, `/brand/does-not-exist` | **404** |
| `/journal/does-not-exist`, `/compare/does-not-exist,also-nope` | **404** |
| `/totally-unknown-route` | **404** (not a homepage redirect) |
| `/product/<valid>/` (trailing slash) | **200**, canonical form |
| `/products?sort=bogus`, `?brand=nope`, `?search=zzzzz`, `?price_min=abc&price_max=-5` | **200**, empty state (no crash) |
| `/api/products?limit=abc`, `=0`, `=999999`, `=-5` | clamped to `1…100` (`Math.min(100, Math.max(1, …))`) |
| `/api/search?dept=bogus&q=muji` | **200**, 0 results (no crash) |
| `/api/newsletter` — bad email, empty, `{}`, non-JSON | **400** with human text, never **500** |
| `/api/contact` — empty fields, bad email | **400** with human text |
| Duplicate newsletter subscribe | "You are already subscribed!" — the `UNIQUE` race is caught, not a 500 |
| Stack traces / SQL / table names in any response above | **none** (`SQLITE`, `better-sqlite3`, `node_modules`, `at Object.` all absent) |
| Saved items: corrupt JSON, non-array, junk entries, throwing read (private mode), throwing write (quota), 200-item cap | all safe — now **13 tests** (`unit-saved-items.test.ts`) |
| Cross-tab saved-item sync | `subscribeSaved` listens for `storage` **and** the in-tab event |

---

## 3. Test results (actual)

```
tsc --noEmit      clean
eslint .          0 errors (24 warnings, pre-existing class)
npm run build     ok — marker stamped with HEAD
jest              154 suites passed, 0 failed · 1401 passed, 118 skipped
```

New in this audit:

| File | Tests | Pins |
|---|---|---|
| `src/lib/__tests__/unit-search-typos.test.ts` | 22 | every defect in §1.1–1.8, plus the "must stay empty" and "must stay exact" sides |
| `src/lib/__tests__/unit-saved-items.test.ts` | 13 | Part 5 end-to-end |
| `src/lib/__tests__/unit-product-edge-cases.test.ts` | 7 | outbound-URL guard + PDP image fallback |
| `src/lib/__tests__/unit-amazon-destinations.test.ts` | 16 | Amazon destination integrity (Part 4) |
| `src/lib/__tests__/unit-json-lists.test.ts` | 10 | corrupt comparison ids / homepage sections (Part 6) |
| `src/lib/__tests__/unit-form-limits.test.ts` | 9 | no silent truncation, `Retry-After` (Part 9) |
| `src/lib/__tests__/unit-api-failure.test.ts` | 4 | shaped 503 when the database is gone (Part 10) |
| `src/lib/__tests__/unit-url-and-motion.test.ts` | 5 | tombstone caching, sitemap scope, motion fallbacks (Parts 11–12) |
| `src/lib/__tests__/unit-labels-and-wrap.test.ts` | 11 | labels, wrapping, icon hiding (Parts 13–14) |
| `src/lib/__tests__/unit-logging.test.ts` | 6 | structured, redacting logs (Part 17) |

No existing assertion was weakened. Two guards were **retargeted** earlier in this branch when the
search page stopped rendering its own input (`nav-departments`, `chrome-admin`) — same invariant,
different box; noted in that PR.

---

## 4. Per-part status

| Part | Status | Basis |
|---|---|---|
| 1 Search & spelling | **[2] partially → fixed, now [1]** for the measured cases | §1; 22 tests; live probes |
| 2 Discovery & filters | **[1] handled — two defects fixed** | case-insensitive slug filters, brand by name, invalid numbers ignored (§1b) |
| 3 Product data | **[1] handled — two defects fixed** | 8 pathological rows served; unsafe URLs refused server-side, PDP image fallback added (§1b) |
| 4 Amazon links | **[1] handled — four defects fixed** | no host fabrication, tags preserved, labels read from the URL, no empty hrefs (§1d) |
| 5 Saved products | **[1] handled, now tested** | 13 new tests |
| 6 Comparison | **[1] handled** | invalid pair → 404; missing values render empty, no invention |
| 7 Journal | **[1] handled** | unknown slug → 404; no invented byline or products (§1f) |
| 8 Category/collection/brand | **[1] handled** | unknown + parked slugs → 404; empty departments keep real empty states (§1f) |
| 9 Newsletter/contact | **[1] handled — two defects fixed** | no silent truncation, `Retry-After` on 429 (§1g) |
| 10 Network/server failure | **[2] partial** | DB-down forced: APIs now 503 with a shaped body; SSR shell has no no-JS copy (§1g, §5) |
| 11 URLs & routing | **[1] handled — one defect fixed** | 48/48 sitemap URLs 200, canonicals correct, tombstones 410 + no-store (§1h) |
| 12 Motion fallbacks | **[1] handled** | zero hidden nodes in SSR, all motion opt-in under reduced-motion (§1h) |
| 13 Mobile & a11y | **[1] handled in markup — three defects fixed; device check still [5]** | labels, wrapping, icon hiding (§1i); breakpoints/screen reader NOT observed (§5) |
| 14 Security | **[1] handled — verified live** (RLS **[4]** N/A) | headers, 401 admin, allow-list payload (§1i); unsanitised admin HTML recorded as risk 9 |
| 15 Testing | **[2] improved** | 103 new assertions (§3); responsive/device checks still impossible here |
| 16 Error messages | **[1] handled** | 8 public pages free of internal terms (§1i) |
| 17 Observability | **[2] improved** | structured redacting `logEvent` on the failure paths (§1j); 63 older console calls left as they were, no APM |
| 18 Strategy | — | statuses above |
| 19 Quality validation | **[2] partial** | tsc/eslint/jest/build/route probes done; browser & a11y checks not possible here |
| 20 Report | this file | |

---

## 5. Remaining risks (need infrastructure, permission or hardware)

1. **Rate limiting is per-process, in memory.** Multiple instances each get their own budget, and
   a restart clears it. Correct for one node; needs Redis or edge rules to be a real control.
2. **`search_logs` grows without bound.** The limiter blunts abuse; a retention job (or a daily
   trim) is still owed.
3. **Fuzzy search scans ≤500 rows in JS.** Fine at this catalogue size by an order of magnitude;
   past a few thousand products it needs an index (SQLite FTS5, or Postgres FTS after a migration).
4. **Three-letter queries match exactly or by prefix only.** Deliberate: any looser and `cat`
   returns skillets. The cost is that `aple` alone will not find `Apple` — it needs ≥4 characters.
5. **No no-JavaScript copy on the SSR error shell.** With the database unavailable the server
   answers 500 with only the document title; the friendly "This shelf did not load" boundary is
   client-rendered, so a visitor without JavaScript sees a near-blank page. Fixing it means
   server-side fallbacks inside each public page (six routes) — a structural change, deliberately
   not made in this pass. The API half of the same outage WAS fixed: a shaped 503 with a sentence.
6. **Live production not tested.** No outbound access to `alayainsider.com` from this sandbox.
   Everything above is the branch on a production build.
7. **Mobile/responsive and screen-reader behaviour not verified on hardware.** No browser or
   device in this environment; only server HTML and source-level assertions.
8. **Prices and ratings cannot be demonstrated with this data.** All 20 published products carry
   `current_price = null` and `rating = null`, so price/rating sorting and filtering are verified
   by unit test only. A data gap for the owner, not a code fix.
9. **Admin-authored HTML is rendered unsanitised.** Article and static-page bodies go through
   `dangerouslySetInnerHTML` with no allowlist. It is a trust-boundary decision (the writer is an
   authenticated admin) rather than a public input path, but it means an admin compromise or a bad
   import becomes stored XSS. Needs an allowlist agreed with the owner — it will strip some editor
   markup, so it is not a change to make silently inside a reliability pass.
10. **Content, not code:** pros/cons are genuinely review-grounded for **1 of 86** products (Amazon
   walls off review pages); `benefits` is blank on all 86 by decision. That is a content gap the
   audit does not dress up as a bug.

---

## 6. Part 20 — the final report in the required shape (A–G)

### A. Issues discovered

**26 defects** across 11 parts, every one reproduced on the running production build (`next start`) before it was touched — with a pathological row, a malformed request or a real HTTP probe, never by reading code alone. Full narrative in §1–§1i.

| Part | Defects |
|---|---|
| 1 Search & spelling | 9 (misspelling classes, over-matching, lost correct words, misleading `fuzzy` flag, no limiter) |
| 2 Filters | 2 (case-sensitive slug comparison, `NaN` pushed into SQL) |
| 3 Product edge data | 2 (`javascript:` URL shipped to the browser, no PDP image fallback) |
| 4 Amazon links | 4 (fabricated Amazon host, clobbered tag, label ≠ destination, empty `href`) |
| 6 Comparison | 2 (corrupt `product_ids` → 500, unguarded homepage section parse) |
| 9 Forms | 2 (silent truncation sold as success, 429 with no `Retry-After`) |
| 10 Server failure | 1 (public APIs answered 500 with an empty body) |
| 11 URLs/tombstones | 1 (410 tombstone served CDN-stale for a day) |
| 13–14 Mobile & a11y | 3 (unlabelled contact fields, unwrappable names, raw icon announcement) |

### B. Already handled correctly

Not claimed, verified: search normalisation and the "did you mean" flow's *shape*; saved products surviving corrupt storage; the public field allow-list; `nosniff`/`SAMEORIGIN`/`Referrer-Policy`/HSTS/CSP/`Permissions-Policy`; session-gated admin routes (401 unauthenticated); 404/410 semantics; sitemap accuracy (48/48); no invented data on products, articles or comparisons; motion safety for no-JS and reduced-motion visitors; form validation and duplicate handling. §2 and §1f–§1i carry the evidence.

### C. Fixes implemented

Every row: the file, what was wrong, what it does now, why the visitor is better off, and the test that holds it.

| # | File | Problem | Solution | Benefit | Test |
|---|---|---|---|---|---|
| 1–9 | `src/lib/fuzzy-match.ts`, `src/app/api/search/route.ts` | five misspelling classes unmatched; `cat`→skillets; correct words dropped from suggestions; `fuzzy` flag lied; no rate limit | Damerau distance with a 4-char floor, per-token suggestions, strict→relaxed passes, honest flag, 60/min + `Retry-After` | `miju` finds MUJI; `head-phones` works; suggestions keep the correct words | `unit-search-typos` (22) |
| 10 | `src/lib/products-page-data.ts` | `?brand=Muji` → 0 products | case-insensitive slug, brand by name | a shared or typed link works | `unit-product-edge-cases` |
| 11 | `src/lib/products-page-data.ts` | `?min_price=abc` → `NaN` in SQL, empty catalogue | invalid numbers ignored | a bad URL shows the catalogue, not nothing | same |
| 12 | `src/lib/outbound-url.ts`, PDP | `javascript:` affiliate URL serialized to the browser | only absolute `http(s)` survives | the unsafe string never ships | `unit-product-edge-cases` (7) |
| 13 | `src/components/public/ProductGallery.tsx` | no image → empty grey frame | generated `ProductPlaceholder` with an aria-label | a photographless product still looks finished | same |
| 14 | `src/lib/amazon-price.ts` | third-party URL rewritten into an Amazon URL | only Amazon hosts are re-pointed | no fabricated listing | `unit-amazon-destinations` (16) |
| 15 | `src/lib/amazon-price.ts` | `tag=` overwritten | existing tag preserved | the owner's tracking survives | same |
| 16 | `src/components/public/DestinationSelector.tsx` | card said "Amazon.in" for any href | provider read from the resolved host | the visitor is told where they are going | same |
| 17 | `DestinationSelector.tsx`, `CtaLink.tsx` | invalid link → `href=""` | `safeOutboundUrl` gate, honest fallback copy | no dead buy button | same |
| 18 | `src/lib/json-lists.ts`, compare page | corrupt `product_ids` → 500 | `parseIdList` (never throws, capped at 8) | one bad row no longer takes a page down | `unit-json-lists` (10) |
| 19 | `src/lib/json-lists.ts`, homepage | one corrupt section → whole storefront down | `parseContentObject` | the site stays up | same |
| 20 | `src/lib/form-validation.ts` | 6,000-char message cut to 5,000, told "thank you" | refuse over-limit with the limit stated | nothing the customer wrote vanishes silently | `unit-form-limits` (9) |
| 21 | `api/contact`, `api/newsletter` | 429 with no `Retry-After` | header added | "wait" says how long | same |
| 22 | `src/lib/api-failure.ts`, `api/products`, `api/search` | 500 with an empty body | shaped 503 + phrase + `Retry-After: 30` | the search box can say something useful | `unit-api-failure` (4) |
| 23 | `src/middleware.ts` | 410 tombstone CDN-cached for a day | carve-out with `no-store` | a permanent Gone stays gone | `unit-url-and-motion` (5) |
| 24 | `src/components/public/ContactForm.tsx` | four fields with no accessible name | `htmlFor`/`id` + autocomplete | screen readers announce the field | `unit-labels-and-wrap` (11) |
| 25 | PDP, card, rail, compare, journal | unbreakable names force horizontal scroll at 320px | `break-words` | no sideways scroll on a phone | same |
| 26 | `HeroCarousel.tsx` | arrow glyphs announced raw | `aria-hidden` + a repo-wide icon guard | no mystery characters | same |

### D. New capabilities

- **Spelling correction that explains itself** — "Did you mean …?" with the original kept, rather than a silent rewrite.
- **A server-side outbound-URL door** (`safeOutboundUrl`) every affiliate destination passes through, plus `isAmazonHost`.
- **Failure shapes instead of blank errors** — `serviceUnavailable()` returns the same JSON shape a client already parses.
- **A structured, redacting logger** (`logEvent`) that drops emails, tokens and cookies even when a caller passes them.
- **A guarded-JSON kit** (`json-lists`) so no public page parses a database column directly.
- **103 new tests** covering the exact pathological values used in the probes.

### E. Test results

```
jest        154 suites passed, 0 failed · 1401 passed, 118 skipped, 1 todo
tsc         clean (--noEmit)
eslint      0 errors, 21 warnings (all pre-existing)
build       next build ok · build marker written for this commit
probes      live HTTP against `next start` for every claim in §1b–§1i
```

Tests were added, never relaxed: one pre-existing test asserted the silent-truncation behaviour and was rewritten to the new contract with a comment recording why — that is the only expectation in the suite that changed meaning.

### F. Remaining risks

Ten, listed in §5 with what each needs (a browser, a device, infrastructure, or an owner decision). The three that matter most: live production was never reached from this sandbox; the 320–1440px and screen-reader sweeps were not performed; admin-authored HTML renders unsanitised.

### G. Production status

**Merged to `main` on 2026-11-26 at 07:23:06Z as PR #87 (commit `f32e33c`). Deployed only when the hosting pipeline picks `main` up — that step was not observed from this sandbox.** Everything above was verified on a production build running locally against a copy of the demo database. The note in §5 item 6 stands: nothing here was tested against the live site.
