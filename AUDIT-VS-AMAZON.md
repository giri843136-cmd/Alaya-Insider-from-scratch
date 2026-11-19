# Storefront audit — Alaya Insider vs. amazon.com

**Build audited:** `7af7895` (main, 2026-11-19), `npx next start`, 1440-wide HTML inspected page by page.
**Method:** every Alaya number below is *measured* from that build — served HTML, image bytes on disk, the SQLite catalogue, and computed contrast ratios. No number is estimated.

> **Honest caveat.** This sandbox has outbound network access to package registries only — `amazon.com` cannot be fetched. The Amazon side of each comparison is therefore Amazon's *published, long-stable pattern* (its PDP anatomy, its search contract, its asset delivery), not a live capture from today. Where Amazon has changed something recently I may be a version behind. Everything about **your** site is current.

---

## 1. Verdict in one line

The craft is now good — the type, the cards, the ink bands and the chrome all behave — but the storefront is **thin**: 20 products across 370 leaf categories, no ratings, no price signal, no specs, a search that only exists in the browser, and imagery delivered at desktop resolution to every phone. Amazon is not a fair design benchmark for a 20-product curated site; it is a fair benchmark for **catalogue completeness, discovery and trust**. Those three are where you lose.

## 2. Scorecard

| Pillar | Alaya | Amazon's bar | Gap |
|---|---|---|---|
| Visual craft & brand | **8.5** / 10 | 6 (functional, not beautiful) | **You win.** Don't chase Amazon's density here. |
| Catalog depth | **1** / 10 | 10 | 20 products / 370 leaves → 362 empty category pages |
| PDP completeness | **4** / 10 | 10 | no rating, no spec table, no gallery, no "verified on" date |
| Discovery & search | **3** / 10 | 10 | search is client-only; no facets, no result count, no sort |
| Trust signals | **6** / 10 | 9 | disclosure is excellent; provenance/timestamps are missing |
| Performance | **4** / 10 | 8 | no `srcset` anywhere; 157 MB of art; 5-minute image cache |
| Accessibility | **6** / 10 | 8 | several small-text colours under 4.5:1; 28 px tap targets |
| SEO / structured data | **5** / 10 | 9 | soft-404s, duplicate `/products` meta, bare Product schema |
| Mobile | **7** / 10 | 9 | sticky buy bar exists; art is desktop-weight on a phone |

## 3. P0 — fix first (these cost traffic or trust)

### P0-1 · Search results do not exist in the HTML
`/search?q=lamp` → **0 results in the served bytes**. The page is a client component that `fetch`es `/api/search` after a 220 ms debounce (`src/app/(public)/search/page.tsx`).
*Amazon:* the query, the result count, the filters and the products are all in the first HTML response — which is why search pages rank and why a slow connection still sees products.
*Why it costs:* nothing to index or share; blank flash on every search; no-JS = no search at all.
**Fix:** make `/search` a server component that runs the same query the API runs; keep the client component only for the overlay. Add a result count line ("18 results for *lamp*") and `noindex` on zero-result pages.

### P0-2 · `/category/nope` answers **HTTP 200**
It renders "Category Not Found" with a 200 status.
*Amazon:* 404, every time.
*Why it costs:* infinite crawlable soft-404s on a 370-leaf taxonomy; Google spends budget on them and indexes junk.
**Fix:** `notFound()` in `src/app/(public)/category/[...slug]/page.tsx` whenever the slug does not resolve.

### P0-3 · 362 of 370 category pages are empty shells
Measured: 15 departments, **370 leaf categories, 20 published products, 8 leaves that hold any product**.
*Why it costs:* every empty leaf is a thin page with a banner and no products — the exact profile Google calls "doorway" content. It also makes the site feel like a demo to a shopper who clicks a department tile.
**Fix (pick one, deliberately):**
1. **Gate** — do not link, list or sitemap a leaf until it holds ≥ 1 live product (the predicate already exists: `getPromotableCategorySlugs`); return 404 for the rest.
2. **Fill** — this is the real answer: 20 → 200 products.
Ship (1) this week; (2) is the only thing that makes the site a business.

### P0-4 · The product schema is not a product
`/product/muji-aroma-diffuser` emits:
```json
{"@type":"Product","name":"…","description":"…","brand":{"@type":"Brand","name":"Muji"},
 "image":"/images/products/muji-aroma-diffuser.jpg"}
```
No `offers`, no `availability`, no `priceCurrency`, no `aggregateRating`, no `sku`, and `image` is a **relative** URL — schema.org requires absolute, so the rich result is invalid as written.
*Amazon:* full `Product` + `Offer` + `AggregateRating` + `BreadcrumbList`, absolute URLs, plus `Organization` and `WebSite` with `SearchAction` site-wide.
**Fix:** absolute image URL, `offers` with `availability: InStock` and `url` (the affiliate redirect is the offer URL — legitimate), `BreadcrumbList` on every PDP, `WebSite`+`SearchAction` in the root layout.

## 4. P1 — high value, moderate effort

| ID | Finding (measured) | Amazon's version | Fix |
|---|---|---|---|
| P1-1 | `rating`, `review_count` are **NULL for 20/20** products — and `/products` still offers "Highest Rated", "Price: Low to High", "Price: High to Low". All three sorts are no-ops. | Every sort does something, and the control is hidden when the data can't support it. | Hide a sort/facet when < 1 product has the field. Then populate ratings **from your own testing**, never invented. |
| P1-2 | **No first-party verdict anywhere.** The schema carries `test_period`, `test_method`, `reviewer_name`, `reviewer_date`, `verdict` — none of them reach the public PDP. | Amazon shows "reviewed by X, N ratings"; your equivalent is stronger: "tested 3 weeks by Ravi, verdict: …". | Add a **"How we judged this"** block to the PDP: verdict, test period, method, reviewer, date. This is the one place you can beat Amazon. It is also your E-E-A-T. |
| P1-3 | `specifications` is empty for **20/20**; the PDP's "At a glance" is Brand / Category / Collection / Where to buy — that is navigation, not specifications. | Structured spec table, sortable on the category page. | Fill `specifications` for every product (10–15 rows) and render it as a definition list. Never invent a spec. |
| P1-4 | `gallery_images` empty for **20/20** → the PDP has **one** photo. | 5–7 images, thumbnails, zoom on hover. | Add 3–5 images per product; wire the existing `ProductGallery` (it is already built and unused). |
| P1-5 | **No `srcset` / no responsive sizes on any page** (0 of 39 images on the homepage). A 390 px phone downloads 2400 px department banners and 1200 px tiles. | Every image is delivered in 5–8 widths, WebP/AVIF, ~40 KB each. | You have no `next/image` by policy — fine. Pre-generate 480/960/1440 variants at build time with a script and emit `srcset`+`sizes` in `CategoryShowcase`, `ProductCard`, the category band and the hero. **Biggest single perf win available.** |
| P1-6 | `public/images` is **157 MB**; the largest single tile is **778 KB** (`tools-paint-primer-stain.webp`). | Tiles are 30–60 KB. | Re-encode the 8 files over 600 KB at q≈78, max 1200 px wide. Expect −40 MB with no visible loss. |
| P1-7 | Static images served with `cache-control: max-age=300`. | `max-age=31536000, immutable` on hashed assets. | `headers()` in `next.config.mjs`: immutable, 1 year, for `/images/:path*`. |
| P1-8 | `/products` carries the **homepage's** `<title>` and `<meta description>` ("Alaya Insider — Better Products…"), so the catalogue competes with the homepage for the same query. | Unique title/description per listing page (`Products — page 2`). | Give `/products` its own metadata; add `?page=` titles when pagination lands. |
| P1-9 | Search page has **no facets, no count, no sort**; typing does not update the URL until submit. | Brand + department + price + rating facets, count at the top, sort at the top-right. | Add Brand and Department facets (5 brands, 15 departments — cheap), a count line, and `history.replaceState` while typing. |
| P1-10 | Nav shows **3 departments**; the homepage shows **15**. A shopper who lands on the homepage sees 15 tiles and then a 3-item nav. | Nav mirrors the catalogue. | Either promote the remaining departments once they hold products, or label the homepage block honestly ("Departments we're building"). Don't let two surfaces disagree. |

## 5. P2 — polish that users feel

| ID | Finding | Fix |
|---|---|---|
| P2-1 | Small-text contrast fails AA: `text-ink-muted/60` = **2.83:1**, `/75` = **3.95:1**, `warm` #8b7e74 = **3.94:1** (all used at 10–11 px). | Floor at `ink-muted` full (7.37:1) or `warm` darkened to #6f645c (≈5.2:1) for anything under 14 px. |
| P2-2 | Tap targets: card arrow 28 px, wishlist 36 px. | 44 px minimum hit area (padding, not icon size). |
| P2-3 | "We don't publish prices here…" appears **3×** on one PDP. | Once, in the buy box. Region rows should say "India · Amazon.in" and nothing else. |
| P2-4 | PDP breadcrumb: `Home / Products / Home / Muji Aroma Diffuser` — the category is the legacy "Home", so it duplicates the first crumb. | Map the department through the taxonomy, skip a crumb equal to its parent. |
| P2-5 | `Loading page…` is visible text in the served HTML of `/products` and every category page (route-level `loading.tsx`). | Keep the skeleton but mark the label `aria-hidden`/`sr-only`, or drop the string. |
| P2-6 | `og:type` is `website` on product pages. | `og:type=product` + `product:price:amount` for the stores that have it. |
| P2-7 | No `Organization` / `WebSite`+`SearchAction` schema, no `BreadcrumbList` outside Beauty. | One block in the root layout, one per PDP. |
| P2-8 | Sort dropdown lists "Highest Rated" even though ratings do not exist (same root cause as P1-1). | Data-driven controls. |
| P2-9 | There is no "recently viewed" and no persistence of the last department. | `localStorage` rail on the homepage; Amazon's cheapest retention trick. |
| P2-10 | The announcement bar still reads "New: Summer essentials now curated" in November. | Owner's call (UNIT N ruling says don't auto-hide it) — but the admin age indicator should be shouting at you by now. |

## 6. What is *not* a flaw (don't copy Amazon here)

Amazon is a marketplace with a checkout. You are a curated affiliate publisher. These gaps are **by design** and copying them would be a mistake:

- **No cart, no checkout, no account, no orders, no returns flow** — the transaction happens on Amazon. Your job ends at a confident click.
- **No buyer reviews or star ratings invented from nothing** — a rating you cannot source is a lie, and one fabricated star is a legal and reputational problem. Your substitute is the first-party verdict (P1-2).
- **No price** — deliberate and correct, given Amazon's volatility. But *do* show **"price checked 14 Nov"** from `price_updated_at`; a timestamp is honest and it is the difference between "they hide the price" and "they tell me when they looked".
- **No ads, no sponsored placements, no infinite density** — the whitespace and the calm are the brand. Do not import Amazon's 14 px grid.

## 7. The next three passes

**Pass A — credibility (1 day).** P0-2 (404s), P0-4 (schema), P1-8 (`/products` meta), P2-6/7. Cheap, invisible, compounding.
**Pass B — depth (the real work).** P1-2 verdict block, P1-3 specs, P1-4 gallery, P1-1 data-driven sorts, and gate the empty leaves (P0-3 option 1). This is what turns the demo into a store.
**Pass C — speed (half a day, measurable).** P1-5 responsive `srcset`, P1-6 re-encode, P1-7 cache headers, then re-measure the homepage's image bytes — the target is 4.64 MB → under 900 KB on a 390 px screen.

---

### Appendix — raw measurements (build `7af7895`)

| Page | HTML | gzip | images | local image bytes | `srcset` | lazy |
|---|---|---|---|---|---|---|
| `/` | 174 KB | 23 KB | 39 | **4.64 MB** | 0 | 39/39 |
| `/products` | 261 KB | — | 20 | 1.74 MB | 0 | 20/20 |
| `/category/beauty` | 84 KB | — | 12 | 1.28 MB | 0 | 11/12 |
| `/product/muji-aroma-diffuser` | 92 KB | — | 5 | 0.36 MB | 0 | 4/5 |
| `/search?q=lamp` | 42 KB | — | 0 | 0 | — | — |

| Catalogue | Count |
|---|---|
| Departments (level 1) | 15 |
| Leaf categories | 370 |
| Leaves holding ≥ 1 published product | **8** |
| Published products | **20** |
| Products with `rating` | **0** |
| Products with `current_price` | **0** |
| Products with `specifications` | **0** |
| Products with `gallery_images` | **0** |
| Published articles | 3 |
| Active collections | 3 |
| Brands | 5 |
| `public/images` on disk | **157.2 MB** |

| Contrast (computed, WCAG AA needs 4.5:1 for small text) | Ratio |
|---|---|
| `ink-muted` #57536a on white | 7.37 ✅ |
| `ink-muted` @ 75 % | 3.95 ❌ |
| `ink-muted` @ 60 % | 2.83 ❌ |
| `warm` #8b7e74 on white | 3.94 ❌ |
| white @ 55 % on ink | 6.03 ✅ |
| white @ 60 % on ink | 6.91 ✅ |
