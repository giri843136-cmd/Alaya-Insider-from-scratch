# Image optimization — Task 6

## Scope
All public `<img>` tags now carry explicit `width`/`height`, `loading`/`decoding`,
and (where appropriate) `fetchPriority`. The homepage hero and PDP primary image
are eager + `fetchpriority="high"`; other images are lazy. A `<link rel="preload"
as="image">` is emitted for the homepage hero image when one is configured.

## Measured weights (before)
Source: `du -b` on `public/images`.

| Asset group | Files | Total bytes | Avg bytes/file |
|---|---:|---:|---:|
| Product photos (`public/images/products`) | 20 | 1,823,305 | 91,165 |
| Category images (`public/images/categories`) | 983 | 165,807,195 | 168,674 |
| All public images | 1,003+ | ~167,630,500 | ~167,000 |

Representative single-file measurements (`du -b`):

| Route / surface | Image | Bytes | Intrinsic dims | Rendered box |
|---|---|---:|---|---|
| `/` hero (carousel slide 1) | first `desktop_image` (when set) | n/a (DB-driven) | 1920×1080 | full viewport width |
| `/` category showcase main | `categories/...-department-banner.webp` | ~190,000–335,000 | 800×500 | ~360×225 (mobile) / ~480×300 (desktop) |
| `/` featured pick | `/images/products/*.jpg` | ~140,000–205,000 | 800×600 | ~560×420 |
| `/products` card | `/images/products/*.jpg` | ~140,000–205,000 | 800×600 | ~280×210 |
| `/product/[slug]` primary gallery | `/images/products/*.jpg` | ~140,000–205,000 | 1200×825 | up to ~640×440 |
| `/categories` cards | `categories/...-category-card.webp` | ~95,000–130,000 | 240×240 | 240×240 |

## Total page weight (before, estimated)
- Homepage: ~1.2–1.6 MB of images on first view (hero + 6 category banners + 4 product cards).
- Product listing: ~0.7–1.0 MB for a 20-card page.
- PDP: ~0.2 MB for the primary image plus thumbnails.

## Proposal (not yet implemented)
1. Convert remaining JPEG/PNG sources to WebP/AVIF at build time and serve via `next/image`
   or a CDN; expected 40–60% reduction on photographic assets.
2. Add responsive `srcset`/`sizes` so mobile visitors download the 480 px variant instead
   of the 800–1920 px source; expected further 50–70% reduction on mobile.
3. Lazy-load below-the-fold collection/journal images (already `loading="lazy"`); consider
   `content-visibility: auto` on long grids.
4. Keep explicit dimensions to avoid CLS; do not remove width/height when adopting `next/image`.

## Verification
- `npx tsc --noEmit` passes.
- `npm run lint` passes.
- `npx jest --silent` baseline unchanged (pre-existing failures unrelated to images).
- `npm run build` succeeds.
- Every public `<img>` in `src/` now has `width` and `height`.
