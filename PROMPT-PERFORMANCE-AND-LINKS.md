You are a senior performance engineer working in the repository `Alaya-Insider-from-scratch` — a Next.js 16.4.6 App Router storefront (TypeScript, Tailwind, `better-sqlite3` at `data/alaya.db`) with a public shop at `src/app/(public)` and an admin panel at `src/app/admin`.

The owner's complaint, verbatim:

> "why its taking very long time to render images, and some links are not working. and its taking very long to respond. … if its happend it wont build the trust with the customer."

Three symptoms: **slow images**, **dead links**, **slow responses**. Fix all three, and prove it with numbers. Trust is the acceptance criterion: a customer on a mid-range Android phone over 4G must see content in roughly two seconds.

---

## 0. What has already been measured (2026-11-20, current `main`)

Do not re-derive these; verify them, then fix.

| measurement | value | how |
|---|---|---|
| homepage HTML | 233 KB raw / **31 KB gzip** | `curl -s -H 'Accept-Encoding: gzip, br' -o /dev/null -w '%{size_download}'` |
| homepage TTFB | **95 ms** locally (`next start`) | `curl -w '%{time_starttransfer}'` |
| **homepage image payload** | **11.0 MB across 72 unique files** | sum of `public/<src>` for every `<img src>` |
| largest single image | 392 KB (`aly00355-lawn-care-outdoor-power-category-card.webp`) | `stat` |
| image dimensions | **every card image is 1200 × 900**, rendered at 150–400 px wide | webp header parse |
| `<img>` on homepage | 75 total, 72 `loading="lazy"`, 3 `fetchPriority="high"`, **0 `srcset`**, 0 `<picture>` | markup grep |
| `public/images` on disk | **160 MB** | `du -sh` |
| JS for the homepage | ~590 KB raw (~180 KB gzip) | chunk sizes |
| static asset cache | `public, max-age=300, s-maxage=86400` | middleware |
| HTML cache | `public, max-age=0, must-revalidate, s-maxage=300` + `export const dynamic = 'force-dynamic'` on every public page | `src/middleware.ts`, layouts |
| next/image usage | **0 files**; `next.config.mjs` sets `images: { unoptimized: true }` | grep |

Link audit (all from the rendered homepage and the listing pages):

- 109 internal links on `/`, 15 category links on `/categories`, 20 product links on `/products`, 3 article links on `/journal` → **all 200**. Nothing is broken at the HTTP level.
- **`/products?editors_pick=true` returns all 20 products** — the filter is ignored. The header's "Editor's picks" link therefore goes somewhere that does not match its label. A customer reads that as a dead link.
- **`/products?sort=popular|newest|price_asc` return the same order** — sort is ignored. Same failure mode.
- `/site.webmanifest` and `/manifest.webmanifest` are 404 (not linked from any page — either provide one or stop implying it exists).

Conclusion: the links that "don't work" are **links whose destination ignores its own query**, not 404s. Fix the destinations.

---

## 1. Ground rules

1. **Copy is frozen.** No headline, label, CTA or disclosure sentence may be reworded. Performance work is plumbing and markup.
2. **Product and category seed data is frozen.** Do not edit `src/lib/seed-demo.ts`, do not change product slugs, do not invent inventory. Image files may be re-encoded and re-sized; the artwork itself must stay the same picture.
3. **Honesty contract**: no price, rating, review count or stock claim may be introduced. Only "See live price on Amazon" exists.
4. **Guards are never deleted or skipped.** If a guard encodes a rule this work supersedes, re-point it by name with a `SUPERSEDED 2026-11-21:` comment.
5. Every change must keep these gates green: `npx tsc --noEmit`, `npm run lint` (0 errors), `npm run build`, `npx jest --silent`. Baseline today: **109 suites / 880 tests**.
6. The shell is deliberately full-bleed (`--gutter` in `globals.css`). Do not reintroduce a fixed container width.

---

## 2. Job 1 — cut the image payload by ~90 %

**Target: homepage images ≤ 1.5 MB total (from 11.0 MB), LCP ≤ 2.5 s on a simulated 4G phone.**

### 2.1 Why it is slow

Every card ships the same 1200 × 900 artwork into a 150–400 px slot. There is no `srcset`, no resize, no `next/image`, and `images.unoptimized: true` in `next.config.mjs`. The browser downloads ~11 MB of pixels it throws away, for 72 images, on every visit — the browser cache only holds them for 300 s.

### 2.2 Do this

**a. Turn on the optimizer.** In `next.config.mjs`:

```js
images: {
  // keep a remote allow-list empty: all art is local under /public
  formats: ['image/avif', 'image/webp'],
  deviceSizes: [360, 480, 640, 828, 1080, 1200, 1600],
  imageSizes: [96, 128, 160, 200, 256, 320, 384],
  minimumCacheTTL: 2678400, // 31 days — the art is immutable
}
```

Remove `unoptimized: true`. Note `src/middleware.ts` currently sets `max-age=300` for `IMAGE_RE`; `/ _next/image` responses must get `public, max-age=31536000, immutable` instead, because the URL carries the width and the source hash.

**b. Convert the hot surfaces to `next/image`.** 32 raw `<img>` tags exist; convert in this order of impact:

1. `src/components/public/CategoryShowcase.tsx` — the 2×2 department tiles (60 of the homepage's 72 images).
2. `src/app/(public)/page.tsx` — the department banner mosaic and the collection cards.
3. `src/components/public/ProductCard.tsx` — every catalogue grid.
4. `src/components/public/ProductRail.tsx` — the dark rail.
5. `src/components/public/ProductGallery.tsx` — the PDP frame (this one must keep `object-contain` and must not crop).
6. `src/components/public/Footer.tsx`, `Header.tsx` logos if any are raster.

Every converted image needs an explicit `sizes` that matches its CSS slot, for example:

```tsx
<Image src={c.image} alt={c.name} fill sizes="(max-width: 640px) 45vw, (max-width: 1200px) 22vw, 300px" className="object-cover" />
```

For fixed-ratio tiles prefer `width`/`height` + `sizes`, not `fill`, so CLS stays 0.

**c. Gate the first viewport only.** `priority` (or `fetchPriority="high"`) belongs on the hero banner image and nothing else — today three images are marked high priority. Everything below the fold keeps `loading="lazy"` and `decoding="async"`, which the components already do.

**d. Re-encode the source art once, at build time, not per request.** A 160 MB `public/images` tree is fine on disk but the master files are oversized. Add a script (`scripts/optimize-images.mjs`, run manually and committed) that:

- caps every `public/images/**` file at 1600 px on the long edge (cards need 600 px, banners 1200 px),
- re-encodes to WebP quality 72 / AVIF quality 55 where it lowers bytes,
- writes a report of before/after bytes to `docs/IMAGE-REPORT.md`,
- is idempotent (skips files already under the cap).

Expected outcome: 160 MB → ~25 MB on disk, homepage payload ~1.2 MB.

**e. Keep the visual result identical.** Diff screenshots before/after at 390 / 768 / 1440. Any visible crop change is a regression, not a win.

---

## 3. Job 2 — make responses fast, and make navigation feel instant

### 3.1 Why it is slow

`export const dynamic = 'force-dynamic'` is set on the public layout and on most pages, and middleware sets `max-age=0` on HTML. So:

- every click re-renders the whole page on the server (navbar + footer + data),
- the browser cannot reuse anything between visits,
- Next cannot prefetch the RSC payload for `force-dynamic` routes, so a click shows **nothing** until the server answers — which reads as "the link is not working".

Server work is already cheap (95 ms locally), so the win is caching and feedback, not query tuning.

### 3.2 Do this

**a. Make the catalogue cacheable.** Move the read-only public surfaces from `force-dynamic` to **ISR**:

```ts
export const revalidate = 60; // per page, not on the layout
```

Apply to `/`, `/products`, `/categories`, `/category/[...slug]`, `/collections`, `/collections/[slug]`, `/journal`, `/journal/[slug]`, `/brands`, `/brand/[slug]`, `/compare`, `/compare/[slug]`.

Keep `force-dynamic` only where the response genuinely depends on the visitor: `/product/[slug]` (geo store), `/saved` (client-only anyway), `/search`, and every `/admin` and `/api/admin` route.

**b. Invalidate on write.** In the admin write routes (`/api/categories`, `/api/products`, `/api/menus`, `/api/settings`, homepage, hero, collections, articles), call the matching `revalidatePath` / `revalidateTag` after a successful write so the owner never sees a stale page after editing. Add a helper in `src/lib/revalidate.ts` and use it from every write route — a guard should assert that each `/api/admin/**` write handler imports it.

**c. Split the chrome out of the per-page cost.** `src/app/(public)/layout.tsx` calls `getNavDepartments()` and `getChrome()` on every request. Wrap both in `unstable_cache` (or React `cache`) keyed by a `chrome` tag, invalidated by the admin write path. The chrome changes when the owner edits it, not per visitor.

**d. Give every navigation a loading state.** Add `loading.tsx` to each dynamic segment that renders a skeleton matching that page's layout: `src/app/(public)/product/[slug]/loading.tsx`, `search/loading.tsx`, `category/[...slug]/loading.tsx`, `products/loading.tsx` (the products page has its own client controls; the skeleton must mirror the sidebar + grid). The repo already has a `.skeleton` utility.

**e. Show click feedback on link components.** For the few places that cannot await a server round-trip instantly (the products grid filters, the search scope `<select>`), use `useLinkStatus()` (Next 16) or `useTransition` so the control changes appearance the moment it is touched. A control that looks inert for 400 ms is the single most common "broken link" report.

**f. Middleware cost.** `src/middleware.ts` runs on **every** request including images and static chunks. Skip it for `_next/static`, `_next/image` and file-extension paths before any logic runs (a single early `if` returning `NextResponse.next()`), and keep the SQLite tombstone lookup only on `/product/*`.

**g. Verify with numbers, not vibes.** Add `docs/PERFORMANCE.md` with, for `/`, `/products`, `/category/<slug>` and `/product/<slug>`:

- TTFB, total HTML bytes, compressed bytes, image bytes, requests, and LCP measured with Lighthouse mobile (4× CPU throttle, Slow 4G) — before and after.

---

## 4. Job 3 — fix the links that lie

### 4.1 The real defects

1. `/products?editors_pick=true` returns all 20 products; `?sort=popular|newest|price_asc` do not reorder. The header's "Editor's picks" and "Trending products" links, and the sort `<select>`, therefore promise something the destination does not do.
2. `/site.webmanifest` / `/manifest.webmanifest` 404.
3. Nothing crawls the site for link integrity, so the next dead link ships silently.

### 4.2 Do this

**a. Make the catalogue parameters real.** In `src/lib/products-page-data.ts` / `src/app/(public)/products/page.tsx`:

- `sort`: `newest` (default), `popular` (by clicks/featured score), `name`, `editors_pick` first — map every value the UI can emit to an explicit `ORDER BY`; unknown values fall back to default rather than silently passing through.
- `editors_pick=true`: `WHERE p.is_editors_pick = 1` (there are 5 such rows in the seed).
- `trending`/`popular`: define it once, in SQL, and reuse it for `/products?sort=popular` and the homepage rail.
- The page must show the count of the **filtered** result, not of the whole catalogue ("N curated products" must be N).

**b. Assert the filter actually filters.** New suite `src/lib/__tests__/catalogue-filters.guard.test.ts`: seed a fixture in memory, call the query builders, and assert `sort=name` orders alphabetically, `editors_pick=true` returns only flagged rows, and every sort value used by `ProductsControls.tsx` is handled by the builder. Also assert every `<option>` value emitted by the UI exists in the builder's accepted set — a UI/builder mismatch is exactly this bug class.

**c. Crawl the site in CI.** New suite `src/lib/__tests__/link-integrity.guard.test.ts` (source-level, in the style of `chrome-links.guard.test.ts`):

- every static `href` in `src/components/public/**` and `src/app/(public)/**` resolves to a route file or a `public/` asset,
- every `href` stored in the chrome seed arrays (`src/lib/chrome-defaults.ts`) resolves,
- every query parameter a chrome link can emit (`?sort=`, `?editors_pick=`, `?dept=`) is in the accepted set of the page that receives it.

**d. Manifest.** Either add `src/app/manifest.ts` returning a real manifest (name, icons that exist in `public/`) or remove any reference. Do not leave a 404 advertised.

**e. External links.** Every Amazon CTA must carry `rel="nofollow sponsored noopener"` and `target="_blank"`. If `us_affiliate_url` or the India URL is empty for a product, the CTA must not render at all — an anchor with `href="#"` is a dead link that costs trust. Assert this in a test.

---

## 5. Acceptance criteria (all measurable)

| criterion | before | required after |
|---|---|---|
| homepage image bytes | 11.0 MB | **≤ 1.5 MB** |
| LCP, mobile Lighthouse (Slow 4G, 4× CPU) | measure | **≤ 2.5 s** |
| CLS | measure | **≤ 0.1** |
| homepage TTFB on a cold cache | 95 ms local | ≤ 200 ms on the host |
| `?editors_pick=true` | 20 rows | only flagged rows, count shown correctly |
| `?sort=` | ignored | every option reorders; unknown values fall back |
| link crawl | none exists | suite covers chrome + pages + query params, green |
| `/site.webmanifest` | 404 | 200, or not advertised |
| images with `srcset` | 0 | every card image |
| navigation feedback | nothing until server answers | skeleton or pending state within 100 ms of the click |

Gate for the whole change: `tsc` clean · `lint` 0 errors · `build` ok · `jest` green (with the two new suites) · before/after screenshots at 390 / 768 / 1440 that show no visual regression.

---

## 6. Do not do this

- Do not "fix" slowness by removing content, shrinking type, or hiding sections below the fold.
- Do not set `revalidate` on `/admin`, `/api/admin`, `/product/[slug]`, `/search` or `/saved`.
- Do not rewrite copy, reformat product data, or change slugs.
- Do not solve images by deleting art or swapping in placeholders.
- Do not silence a guard to make the build pass.
- Do not ship a cache that can serve one visitor's geo-store page to another: `/product/[slug]` stays per-request.

## 7. Repo traps that will cost you a day

- `npm ci` is required at the start of every session; `node_modules` and `.next` are not preserved.
- `npx tsc` alone resolves to `tsc@2.0.4`; always `npx tsc --noEmit`.
- `npm run build` **truncates `data/alaya.db`**; the seed runs on boot. Build → `AUTH_SECRET=devsecret npx next start -p 3200 -H 0.0.0.0` → hit `/` once → then test.
- `next start` fails without `AUTH_SECRET`.
- Several files are **CRLF** (`DestinationSelector.tsx`, `api/categories/route.ts`). Read/write with `newline=''`.
- Never do blind string replacement: assert the match count first.
- Tailwind arbitrary values containing spaces are dropped at build time.
- `lsof` does not exist in the sandbox; stop servers by process id.
- Never run `git clean`, `git reset --hard`, or revert the owner's files to "clean up".
