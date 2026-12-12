# Performance audit and fix — 2026-11-26

Mobile-first performance pass on https://alayainsider.com. No design, copy, colour,
typography, URL, slug, metadata, schema, analytics or dependency change; **no image
file was edited, re-encoded, cropped or resized**. Only the *delivery* of the existing
photographs changed.

---

## A. Original performance

### A.1 The only field number that exists

Supplied by the owner, PageSpeed Insights, mobile, 2026-11-26 17:02:19:

| Metric | Value | Target |
|---|---:|---:|
| Performance score | **74** | — |
| LCP | **5.8 s** | ≤ 2.5 s |
| Speed Index | 5.3 s | — |
| FCP | 1.7 s | ≤ 1.8 s |
| CLS | **0** | ≤ 0.1 |
| TBT | 60 ms | — (INP ≤ 200 ms) |
| TTI diagnostic | 67 / 100 | — |
| Max potential FID diagnostic | 95 / 100 | — |
| Legacy JavaScript | 50 / 100 | — |
| Enormous payloads | 50 / 100 | — |
| TTFB | not reported | ≤ 0.8 s |

FCP already met the target and CLS was already perfect. LCP (5.8 s, 3.3 s over budget)
and the "enormous payloads" diagnostic were the only real failures.

### A.2 What could not be reproduced here — stated plainly

* **The live site cannot be fetched from this sandbox** (`SSL_ERROR_SYSCALL`), so no
  new PageSpeed run and no CrUX field data were possible.
* **No headless browser either**: Playwright's browser download comes from a CDN this
  sandbox cannot reach. There are therefore **no Lighthouse scores and no screenshots
  in this report**. Every "after" number below is measured against a **local production
  build** (`next build` + `next start -p 3116`) of this branch, which is the closest
  thing to production that was reachable.
* Numbers are **medians of 3 runs** on the same machine, and image byte counts are
  measured by actually fetching each optimiser candidate over HTTP and its declared
  `Content-Length`, not estimated.

The owner should re-run PageSpeed on production after merge — that is the only test
that reproduces A.1.

### A.3 What the audit found locally (before)

| Finding | Evidence |
|---|---|
| Every public image shipped the full-size original | homepage: **75 / 75** `<img>` with `src="/images/…"`, zero `srcSet`, zero `sizes` |
| The LCP image alone was 461 KB | `electronics-department-banner.webp` = **472,310 B**, drawn into a **335 px**-wide slot on a 390 px phone |
| Card art was 4–20× oversized | 240 px tile ← 1200×900 file, up to **401,850 B** each |
| Homepage referenced 11.94 MB of images | `du -b public/images` = 72 files / **11.94 MB**, all referenced from `/` |
| PDP hero unoptimised | 32.6–176.1 KB originals drawn into ~360×260 |
| HTML was 33.8 KB gzip | TTFB 54–76 ms locally; that was never the problem |
| Fonts were already optimal | `next/font/local`, 48,256 B + 36,620 B woff2, `display:'swap'`, preload + size-adjusted fallbacks |
| Legacy JS | `polyfills-*.js` (112 KB) is `noModule` — legacy browsers only. Correctly gated; not touched. |

---

## B. Ranked problems

1. **The LCP image was ~28× bigger than its slot** (461 KB → 335 px).
   At 5.8 s LCP on mobile this is the dominant cost: on a ~1.6 Mbps 4G connection
   461 KB is ≈ 2.3 s of pure transfer for one photograph, before decode.
2. **No responsive delivery anywhere.** A phone downloaded desktop-sized masters for
   every card, tile and banner. 11.94 MB of image bytes are referenced by the homepage.
3. **The PDP hero repeated it** at 32–176 KB per product page — the PDP's own LCP element.
4. **"Enormous payloads" was therefore structural**, not a one-off page: it is the same
   cause as 1 and 2.
5. **TTI / max-potential-FID diagnostics** are second-order here (TBT was already 60 ms);
   the JS payload is dominated by framework chunks that were not touched.
6. **`next start` serves no brotli** (245,769 B uncompressed HTML). That is a hosting
   setting, out of scope (see §F).

---

## C. Changes

Every change is delivery-only. Same file on disk, same crop, same `object-fit` /
`object-position`, same classes, same DOM shape.

| # | File(s) | What changed | Why | Expected benefit | Verified by |
|---|---|---|---|---|---|
| 1 | `src/app/(public)/page.tsx`, `components/public/{ProductCard,CollectionCard,ProductRail,CategoryShowcase,EditorialHero,HeroCarousel}.tsx`, `app/(public)/{categories,category/[...slug],journal/(index),journal/[slug],search/SearchClient}.tsx` | `<img>` → `next/image` (`fill` where the slot already had a positioned box, `width/height` where it did not) | Next serves a *derivative* at the slot's own width, in AVIF/WebP | LCP image 472,310 B → **16,682 B**; homepage images 12.90 MB → 1.15 MB | §D, §E |
| 2 | homepage department band (panel 0), category banner, journal hero | `priority` on the LCP element only | Start the one critical image immediately, keep React 19's automatic image preload | preload link emitted for exactly that image; LCP discovery no longer waits for CSS | §E.4 |
| 3 | all converted images | explicit `sizes` | Without it the browser assumes `100vw` and downloads a full-width candidate — the very bug being fixed | correct candidate chosen at every breakpoint | `perf-image-delivery.guard.test.ts` (fails if any `fill` image lacks `sizes`) |
| 4 | `CategoryShowcase.tsx`, `journal/[slug]/page.tsx`, `search/SearchClient.tsx` | corrected 3 intrinsic `width`/`height` values to match their slot (240×180, 800×450, 64×64) | the declared ratio feeds the browser's pre-CSS layout box; a wrong ratio is a CLS risk even when CSS later overrides it | declared ratios now match container ratios exactly | `python3` check: declared ratio vs container `aspect-*` |
| 5 | `components/public/ProductGallery.tsx` | PDP hero (and the lightbox copy) point at the optimiser with a 5-step `srcSet`, keeping the element a plain `<img>`; `images` is now `useMemo`'d so the rail/keyboard callbacks keep a stable identity | the frame deliberately hugs the photograph, so it needs the *file's own* ratio — which lives in the database, not the component. Derivatives never crop, so the ratio is preserved exactly. (The `useMemo` is required housekeeping: the React Compiler rejects a `useCallback` whose dependencies it cannot reproduce, and it was that mismatch — not the images — that turned an existing lint warning into an error once this file was re-compiled.) | PDP hero 176.1 KB → **33.7 KB** (AVIF 1080w, same 1.0000 ratio); 64–85 % off four sampled PDPs | §D.1 — ratios compared byte-for-byte from returned AVIF `ispe` boxes |
| 6 | `lib/__tests__/{homepage-card-plan,unit-motion,unit-automotive…,unit-beauty-health…,unit-electronics…,unit-fashion-p1,unit-home-toys-sports…}.guard.test.ts` | assertions that matched `src="/images/…"` now build the expectation the way `next/image` does (`nextImageSrc()`) | **the claim is unchanged** — the right photograph still reaches the right node; only the wrapper changed. No assertion was weakened | same guard coverage, 0 assertions removed | full suite green (§E.2) |
| 7 | `lib/__tests__/perf-image-delivery.guard.test.ts` *(new)* | 6 guards: no raw `<img>` on a public surface beyond the one documented exception, LCP image prioritised, below-the-fold stays lazy, optimiser configured, every `fill` image declares `sizes` | so this work cannot silently regress | — | runs in the standard suite |

`next.config.mjs` already had `formats: ['image/webp','image/avif']` and the size
ladders — no config change was needed or made.

---

## D. Before / after

All "after" figures: local production build, 3-run medians, AVIF negotiated
(`Accept: image/avif`), modelled for a **390 px viewport at DPR 3** (a current iPhone),
candidate selected from the emitted `srcSet`/`sizes` exactly as a browser would.

### D.1 The LCP element

| | Before | After | |
|---|---:|---:|---|
| Homepage department banner | 472,310 B | **16,682 B** | −96.5 % (28.3×) |
| Category-page banner | 320,724 B | **15,151 B** | −95.3 % (21.2×) |
| PDP hero | 32,602–180,287 B | **11,685–33,694 B** | −64 % to −85 % |

### D.2 Whole-page image payload

| Route | Before | After | Reduction |
|---|---:|---:|---:|
| `/` (75 images) | 12,896,929 B | **1,145,278 B** | **−91.1 %** |
| `/products` (20) | 1,823,305 B | **148,316 B** | −91.9 % |
| `/category/home-kitchen` (18) | 2,193,914 B | **184,069 B** | −91.6 % |
| `/product/muji-ultrasonic-humidifier` (5) | 464,431 B | **71,306 B** | −84.6 % |
| `/product/aesop-resurrection-hand-wash` (4) | 318,740 B | **39,988 B** | −87.5 % |

At DPR 2 the homepage total is **555,722 B** (−95.7 %).

### D.3 What did *not* change

| | Before | After |
|---|---:|---:|
| `<img>` count on `/` | 75 | **75** |
| Raw `<img>` on `/` / `/products` / `/category/*` / `/product/*` | 75 / 20 / 18 / 5 | **0 / 0 / 0 / 0** |
| `object-fit` / `object-position` mismatches | — | **0 of 75** |
| Classes lost by any image | — | **0 of 75** |
| `aspect-*` containers on `/` | 15 | **15 (identical)** |
| Visible text on `/` | 6,219 chars | **6,219 chars (identical)** |
| Attributes added | — | `srcSet`, `sizes`, `data-nimg`, `style="color:transparent"` (fill: the absolute box + object-position already implied by its class) |
| Intrinsic dims vs the real file | declared nowhere | declared correctly, checked against file headers for **60/60** |
| JS chunks | 1,501,076 B | 1,501,477 B (+401 B) |
| CSS | 80,466 B | 80,338 B |
| Fonts | 48,256 + 36,620 B | unchanged |

### D.4 HTML cost of `srcset` (the one regression, and it is small)

| Route | Before | After |
|---|---:|---:|
| `/` gzip HTML | 33,784 B | **36,028 B** (+2,244 B, +6.6 %) |
| `/products` gzip HTML | — | 19,703 B |
| `/category/home-kitchen` gzip HTML | — | 18,392 B |
| `/product/*` gzip HTML | — | 17,287–17,433 B |

The `sizes`/`srcSet` markup costs ~2 KB of gzip per page and removes ~10 MB of image
bytes. That trade is the whole point.

### D.5 Local TTFB (server-side, 3-run medians)

| Route | TTFB |
|---|---:|
| `/` | 62 ms |
| `/products` | 20 ms |
| `/category/home-kitchen` | 23 ms |
| `/product/*` | 14–17 ms |

Server rendering is already far inside the 0.8 s budget; the 5.8 s LCP was transfer,
not latency.

---

## E. Verification

### E.1 Routes and endpoints (all 200, local production build)

`/`, `/categories`, `/category/beauty`, `/category/beauty/skincare`,
`/category/home-kitchen`, `/products`, `/collections`, `/journal`,
`/search?q=muji`, `/search?q=Samung` (still a bare query, no invented product),
`/about`, `/contact`, `/privacy-policy`, `/terms`, `/affiliate-disclosure`,
`/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest`,
`/api/search/suggest?q=muji` (JSON, ranked brand → products),
`/api/mcp` (JSON), `/.well-known/mcp/server-card.json` (JSON, 2,882 B),
four `/product/*` pages.

### E.2 Automated tests

| Check | Result |
|---|---|
| `npx jest` | **168 suites passed, 8 skipped; 1,595 tests passed, 118 skipped, 1 todo — 0 failures** |
| `npx tsc --noEmit` | clean |
| `npx eslint .` | **0 errors**, 24 warnings — the same 24 that exist on `main`; the only one in a touched file is a pre-existing `react-hooks/exhaustive-deps` in `SearchClient.tsx` whose lines this branch did not change |
| `npm run build` | ✓ Compiled successfully |
| New guard: `perf-image-delivery.guard.test.ts` | 6/6 |

### E.3 Visual equivalence (no browser, so structural proof instead)

Comparing the pre-change and post-change HTML of `/` element by element:

* 75 images before, 75 after, **in the same order, with the same `alt` and
  `aria-hidden`** (0 differences);
* **0** images lost a CSS class — so every hover zoom, radius, shadow, `object-cover`
  and `object-[x_y]` focus is byte-identical in markup;
* all 15 fixed-aspect containers are present and identical;
* visible text identical character for character;
* the only attribute differences are the four the optimiser adds.

Combined with the ratio check in §C.4 and the fact that the optimiser never crops
(verified against the returned AVIF `ispe` dimensions in §D.1), the rendering is
unchanged. Screenshots at mobile/tablet/desktop widths could not be taken in this
sandbox (no browser available) — **the owner should eyeball the preview** before merge
and re-run PageSpeed after deploy.

### E.4 LCP discovery

A `<link rel="preload" as="image">` with `imageSrcSet` is emitted for exactly one image
per page: the homepage's first department banner, the category banner, the PDP hero.
Below-the-fold images keep `loading="lazy"`.

---

## F. Remaining issues (not fixed here, on purpose)

1. **HTML/RSC payload on `/`.** ~36 KB gzip of HTML plus ~141 KB of inline RSC flight
   data for 131 category links. Fixing it means changing what the homepage renders
   (fewer rails, pagination, streaming) — that is a product decision, not a
   performance tweak, and it is against "no redesign".
2. **No brotli from `next start`.** Production should sit behind a CDN/proxy that
   serves brotli (`content-encoding: br`); the same HTML drops ~20 % further. Hosting
   setting — explicitly out of scope.
3. **Legacy JS (112 KB `polyfills-*.js`).** `noModule`, so modern mobile browsers never
   execute it. PageSpeed still counts it; removing it would break old browsers. Leave.
4. **Optimiser cache TTL.** Derivatives are served `Cache-Control: public, max-age=86400,
   must-revalidate` from `minimumCacheTTL: 60`. Raising it to a year is tempting but the
   derivative URL does not change when a source file is replaced, so a long TTL risks
   showing a stale photograph after an upload. Deliberately left conservative.
5. **Homepage image *count*** (75 `<img>`) is unchanged: all are lazy except the LCP one,
   so they no longer compete, but a lighter homepage would still be faster.
6. **The gallery lightbox** now requests an optimised candidate too, but its open/close
   behaviour could not be exercised without a browser — logic unchanged, verified by
   `tsc` and code symmetry with the main frame only.
7. **Image quality**: derivatives are encoded at the optimiser default `q=75`. No
   `quality` prop was passed anywhere, and no source file was touched.

---

## G. Rollback

Everything on this branch is one commit and is additive; nothing outside these files
changed.

```bash
# see exactly what this pass touched
git diff --stat 490be32..HEAD

# 1. revert only the image-delivery changes, keep the branch
git checkout 490be32 -- \
  "src/app/(public)/page.tsx" \
  "src/app/(public)/categories/page.tsx" \
  "src/app/(public)/category/[...slug]/page.tsx" \
  "src/app/(public)/journal/(index)/page.tsx" \
  "src/app/(public)/journal/[slug]/page.tsx" \
  "src/app/(public)/search/SearchClient.tsx" \
  src/components/public/ProductCard.tsx \
  src/components/public/CollectionCard.tsx \
  src/components/public/ProductRail.tsx \
  src/components/public/CategoryShowcase.tsx \
  src/components/public/EditorialHero.tsx \
  src/components/public/HeroCarousel.tsx \
  src/components/public/ProductGallery.tsx

# 2. drop the guard tests that pin the new behaviour
git rm -f src/lib/__tests__/perf-image-delivery.guard.test.ts
git checkout 490be32 -- \
  src/lib/__tests__/homepage-card-plan.guard.test.ts \
  src/lib/__tests__/unit-motion.guard.test.ts \
  src/lib/__tests__/unit-automotive-collectibles-party-review-art.guard.test.ts \
  src/lib/__tests__/unit-beauty-health-review-art.guard.test.ts \
  src/lib/__tests__/unit-electronics-appliances-review-art.guard.test.ts \
  src/lib/__tests__/unit-fashion-p1-review-art.guard.test.ts \
  src/lib/__tests__/unit-home-toys-sports-review-art.guard.test.ts

git commit -m "rollback: restore raw <img> delivery" && git push

# 3. nuclear option — this branch only, never main
git revert --no-edit <this-commit-sha> && git push
```

Rollback restores the original bytes exactly: no migration, no schema, no data change,
no cache to purge (derivative URLs simply stop being requested).

---

## Appendix — how the numbers were produced

```bash
npm run build
DATABASE_PATH=/tmp/prod-sim.db \
AUTH_SECRET=dev-local-0123456789abcdef0123456789abcdef \
NEXT_PUBLIC_SITE_URL=https://alayainsider.com npx next start -p 3116
```

* Page weight: each `<img>` parsed out of the served HTML, its `srcSet`/`sizes` used to
  pick the candidate a 390 px @3× browser would request, each candidate fetched with
  `Accept: image/avif` and its `Content-Length` summed.
* "Before" is the same page's original files (`os.path.getsize` on `public/…`).
* Pixel dimensions of derivatives were read from the returned bytes (AVIF `ispe`,
  WebP `VP8X`/`VP8 `/`VP8L`, JPEG `SOF`) and compared with the source file's.
* Structure: the pre-change and post-change HTML of `/` compared tag by tag (count,
  class sets, `object-fit`/`object-position`, `alt`, aspect containers, visible text).
