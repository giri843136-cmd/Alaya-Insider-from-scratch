# UI changes

Working notes for the storefront UI pass. One entry per task.

## 1. Branded 404 and error pages
Rewrote `not-found.tsx`, `error.tsx` and `global-error.tsx` on the paper/ink/line system with a serif h1, primary + outline actions and quiet secondary links. The global boundary is inline-styled so it survives a missing stylesheet. Also removed `src/app/(public)/loading.tsx`, the root loading boundary that streamed before `notFound()` and turned product 404s into 200s. Verified: `/nope` and `/product/nope-xyz` both return 404, `/` 200; tsc and ESLint clean.

## 2. Self-hosted fonts
Moved Inter and Fraunces from the Google Fonts stylesheet to `next/font/google` with `display: swap`, `adjustFontFallback`, and `--font-sans` / `--font-display` variables on `<html>`. Tailwind and the CSS type primitives now read those variables. Removed both preconnect tags and the external stylesheet. Verified the built CSS declares both faces with `/_next/static/media/*.woff2` sources, the HTML has no external font refs, and the homepage renders `font-display`.

## 3. Product gallery
New `ProductGallery.tsx` wraps the PDP media. One image keeps the previous single-image markup; two or more add a thumbnail rail, arrow-key switching, a focus-trapped lightbox and a visible zoom button. The first image stays in the server-rendered HTML, and the lightbox pauses the mobile buy bar through an `alaya:lightbox` event. Verified: `/product/le-creuset-dutch-oven` 200, `data-gallery` in the server HTML, tsc/ESLint clean.

## 4. Sticky mobile buy bar
New `MobileBuyBar.tsx` appears once the gallery scrolls out of view on small screens: product name, local save control and a jump to the buying panel (`#buy`, now `scroll-mt-24`). It hides while the lightbox is open and pads for `env(safe-area-inset-bottom)`. It never links to Amazon directly — the existing destination selector keeps owning affiliate routing and its click beacon.

## 5. Catalogue controls
`/products` now renders a windowed paginator (first, last, current ±1, ellipses, `aria-current="page"`), keeps the result count in the server HTML, and pins the mobile filter row under the header with the active filter count in the trigger label. URLs stay the single source of filter state. Verified in server HTML against a 65-product scratch DB (real data has 20, i.e. one page): page 1 renders `1 2 … 4`, page 2 `1 2 3 4`, page 4 `1 … 3 4` with `aria-current="page"` on the current number; the count copy stays server-rendered.

## 6. Image delivery
Every public `<img>` now carries intrinsic `width`/`height`, `decoding="async"`, and `loading="lazy"` below the fold. The hero slide and PDP primary image use `fetchPriority="high"`; the homepage emits `<link rel="preload" as="image">` when a hero image is configured. `docs/IMAGE-OPTIMIZATION.md` records the `du -b` source weights and the remaining responsive/format work. Verified: a scan of all 28 `<img>` tags under `src/app/(public)` and `src/components/public` finds none missing `width`, `height` or `decoding` (admin preview thumbs are out of scope); the homepage hero preload was confirmed against a scratch DB with a hero image set, alongside `loading="eager"` and `fetchPriority="high"` on that slide.

## 7–8. Canonical and social metadata
Canonicals and per-page `og:` tags were already in place from the earlier SEO units. This pass closed the last gap: `/contact` and `/search` carried a canonical through their server layouts but still inherited the root `og:` triple, so both now mirror their own title, description, URL and the site share image. `og-meta.guard.test.ts` covers both carriers. Verified live: `/products?sort=price&search=aesop` canonicalizes to `/products`, `/product/…` carries its own og title/image, and `/contact` + `/search` no longer preview as the bare site name.
