# TASK — Finish the polish sweep, then prove it

You are working in `giri843136-cmd/Alaya-Insider-from-scratch` (Next 16.3.6, React 18,
better-sqlite3, Tailwind, Jest + ts-jest). Your previous pass produced eight tasks on
`ui/polish-sweep`. This prompt closes the gaps in that pass and nothing else.

Work sequentially. One commit per task. Do not batch the verification steps.

---

## 0. Ground truth — read before you type

**Target base:** `main` @ `efdcd71` (Merge PR #20). Your branch was cut from an older
`main`, which is why you recorded 13 failing suites. On `efdcd71` they are green: that
base contains the green-battery merge (`b7f6a69`, recovered in PR #20).

I ran this against `efdcd71` in a clean checkout:

| gate | result |
| --- | --- |
| `npm install --no-audit --no-fund` | 673 packages |
| `npx tsc --noEmit` | exit 0 |
| `npm run build` | success, marker sha = HEAD |
| `npx jest --silent` | **105/105 suites, 852 passed, 118 skipped, 1 todo, 0 failed** |
| unknown route / unknown product slug | HTTP 404 |

**Your branch is not on the remote.** `git ls-remote --heads origin` has no
`ui/polish-sweep`; none of `7965b1f c8f36db 7d4e955 a8cb5de e8bd3fe 9089ec4 1152e46
f17a23a` exists in this clone, and no open PR carries them. Step 1 is to rebase and
push — until then nothing of that work is reviewable or landable.

**Three things on `main` will collide with your branch. Do not "win" these conflicts
the old way:**

1. `src/components/public/ProductGallery.tsx` **already exists on main** (landed after
   your base). Signature: `{ images: string[]; alt: string; badge?: React.ReactNode }`,
   a client component, square white frame, `object-contain`, thumb rail only when
   `images.length > 1`, and no rail when a product has a single image. **Extend it.**
   Keep the prop signature and keep the single-image degradation.
2. `src/app/(public)/loading.tsx` **must not exist.** Main uses
   `src/components/public/PageSkeleton.tsx` plus per-route `loading.tsx`
   (`brands/`, `categories/`, `category/[...slug]/`, `collections/`, `journal/`,
   `products/`, `saved/`, `search/`). A group-root loading file makes 404s render as
   HTTP 200 in this repo. If your Task 1 reintroduced one, delete it.
3. Also on main and not up for redesign: `src/components/public/EditorialHero.tsx`
   (homepage hero — one static frame, no carousel), the 18/28 radius rule, and test
   re-points in `unit-ad-mains-on-homepage`, `unit-ac-rulings`,
   `homepage-card-plan.guard`, `unit-as1-taxonomy-adoption`. Keep them.

**Rules that do not bend**

- No new dependencies. No `next/image` migration (the repo builds with
  `images.unoptimized: true` and no `sharp`).
- Never overwrite an owner-supplied `image` / `desktop_image` value, and never
  substitute stock art for a missing owner asset.
- The affiliate disclosure string stays verbatim; never invent copy, prices, ratings
  or urgency.
- Do not delete, skip or `describe.skip` a guard test. If a guard encodes an owner
  ruling your change contradicts, stop and report the conflict instead.
- No `// eslint-disable` without a named reason on the same line.

---

## 1. Rebase + baseline (commit only if something must change)

```bash
git fetch origin
git checkout ui/polish-sweep
git rebase origin/main          # resolve using §0.1–§0.3
npm install --no-audit --no-fund
npx tsc --noEmit
npm run lint                    # 0 errors, ≤26 warnings
npm run build
npx jest --silent               # must be 105/105, 852 passed, 0 failed
git push -u origin ui/polish-sweep
```

If any of the 13 suites you previously called "pre-existing" is red after the rebase,
it is **your** regression now — fix the code, not the test. Record the push in the
final report; a reviewable branch is part of the deliverable.

---

## 2. Paginator — make it render, then pin it

**Problem:** you never saw it. `src/app/(public)/products/page.tsx` uses `limit: 20`,
the dev database has exactly 20 published products, so `totalPages === 1` and the new
windowed paginator never rendered. A compile pass is not evidence.

Do all four:

1. **Real render.** Build a throwaway catalogue with more than 20 published rows
   (copy `data/alaya.db` to a temp path, clone ~12 products with new slugs, boot
   `DATABASE_PATH=/tmp/polish25.db npx next start -p 3077`, then curl
   `/products?page=2`, `/products?page=3`, `/products?page=999`,
   `/products?page=2&sort=price`, `/products?page=2&search=bag`). Save the four
   responses under `/tmp` for the report.
2. **Edge behavior, decided and pinned:** `page > totalPages` clamps to the last page
   (HTTP 200) with a canonical pointing at that page; `page=1` canonicalises to
   `/products` (no `?page=1`); `page=0`, `page=-3`, `page=abc` behave like `page=1`;
   `sort` and `search` survive every page link; `rel=prev/next` is not required
   (deprecated) but `aria-current="page"` on the active number is.
3. **Guard test** at `src/lib/__tests__/products-paginator.guard.test.ts` that seeds
   its own temp DB with 45 published rows and server-renders the page (same pattern as
   `archive-server-render.guard.test.ts`). Assert: page 1 shows 20 cards and no
   `aria-current`; page 2 shows 20 and marks "2"; page 3 shows 5 and marks "3";
   windowed numbers never exceed the page count; every page link keeps `sort` and
   `search`; `page=999` renders the last page and its canonical, not an error page.
4. **Keep the URL contract** `/products?page=N&sort=…&search=…` — the API route
   (`src/lib/products-page-data.ts`) and the sitemap assume it.

Commit: `test(products): render and pin the windowed paginator`.

---

## 3. Gallery + lightbox hardening

Current `ProductGallery.tsx` on main has thumbs and a badge slot, no dialog. Your
branch added a focus-trapped lightbox with zoom; rebase it onto main's file and then
close these holes:

- Dialog semantics: `role="dialog"`, `aria-modal="true"`, an accessible name that
  includes the product name, `aria-describedby` optional.
- Close on `Escape` and on backdrop click; the close button is the first focusable
  element; focus is trapped (Tab/Shift+Tab cycle inside); on close, focus returns to
  the thumbnail that opened it.
- Body scroll lock (`document.body.style.overflow = 'hidden'`) restored on close and
  on unmount; no layout shift when the scrollbar disappears (pad by the scrollbar
  width).
- Arrow keys move between images, `Home`/`End` jump to first/last; the counter reads
  `3 / 6`.
- `prefers-reduced-motion`: the zoom transition is disabled, not the dialog.
- **No-JS / server-HTML contract:** the primary `<img>` must remain in the server
  HTML (the PDP's own guards and the affiliate-page byte tests read it). The lightbox
  must not be the only carrier of the first image.
- `aria-current="true"` or `aria-pressed` on the active thumb — pick one and use it in
  the test.

Add `src/lib/__tests__/product-gallery.guard.test.ts`: render the component with 3
images in jsdom, assert the primary `img` is present server-side (`renderToStaticMarkup`
on the parent page, or a static-markup render of the gallery with the default state),
then exercise open → Escape → focus restored, and thumb → arrow-key navigation.

Commit: `feat(pdp): keyboard-complete gallery lightbox`.

---

## 4. Mobile buy bar — close the `#buy` hole

**Finding:** `src/app/(public)/product/[slug]/page.tsx` on main has **no `id="buy"`
anywhere**. A buy bar that links to `#buy` currently jumps nowhere.

1. Add `id="buy"` and `scroll-mt-24` to the PDP's buy panel (the block that renders
   `DestinationSelector` / `PaidLinkTag`, around the affiliate links, ~l.250). The
   anchor must sit on the panel that visibly owns the price/CTA, not on the header.
2. Bar visibility: `IntersectionObserver` on the gallery frame; appears only after the
   gallery leaves the viewport, hides when the lightbox is open or the gallery returns.
   Pass the lightbox state without a dependency: a `CustomEvent('pdp:lightbox')` on
   `window`, or lift it into a small client wrapper around both. Document the choice in
   a comment.
3. Render the bar only when at least one of
   `india_affiliate_url | us_affiliate_url | global_affiliate_url` exists, and make it
   an in-page anchor to `#buy` (never straight to Amazon — that would bypass the
   affiliate routing and the click beacons).
4. `aria-hidden` while not visible; `position: sticky` under the mobile header,
   respecting `env(safe-area-inset-bottom)`; hidden at `lg` and above.
5. Guard: `src/lib/__tests__/mobile-buy-bar.guard.test.ts` — server HTML contains
   `id="buy"`; a product without affiliate URLs renders no bar (source-level check is
   acceptable if jsdom lacks `IntersectionObserver` — stub it).

Commit: `feat(pdp): mobile buy bar anchored to a real #buy`.

---

## 5. Image attributes — make the claim checkable

Your report says width/height + lazy/async on "every public `<img>`". Nothing in the
repo enforces that, and one detail is easy to lose: in HTML the attribute is
**lowercase** `fetchpriority`. React 18 does not always emit `fetchPriority` as
`fetchpriority`. Verify against served bytes, not source.

1. Curl a production build and grep the PDP + homepage HTML for
   `fetchpriority="high"`. If absent, emit the attribute with a spread
   (`{...{ fetchpriority: 'high' }}`) so the browser honours it.
2. Width/height only where the intrinsic aspect is stable and space is reserved;
   never add them to decorative images inside fixed-aspect frames where they would
   fight `object-contain`.
3. Add `src/lib/__tests__/public-image-attrs.guard.test.ts`: walk
   `src/components/public/**` and `src/app/(public)/**`, collect every `<img` JSX tag,
   and fail when one lacks `loading=` or `decoding=`. Allow exactly two named
   exceptions (hero and PDP primary), and assert those two carry
   `fetchPriority`/`fetchpriority` and are not `loading="lazy"`.
4. Replace the hand-written weight table in `docs/IMAGE-OPTIMIZATION.md` with
   `scripts/image-weights.mjs`, which prints path/size/format for `public/images/**`
   sorted descending. The doc quotes the script's output and says so. A table nobody
   regenerates rots in a month.
5. Do **not** add `srcset`/WebP conversion — no `sharp`, no CDN, no dependencies.

Commit: `chore(images): enforce attributes, generate the weight report`.

---

## 6. Self-hosted fonts — prove it, license it

On main, `src/app/layout.tsx` still ships `preconnect` + a `fonts.googleapis.com`
stylesheet (two hits), and there is no `public/fonts` or `src/app/fonts` directory. So
your Task 2 never reached `main`; if it is only on your branch, this is where it lands.

1. Faces: Fraunces (display, 400/500/600, `opsz` axis) and Inter (400/500/600/700),
   `woff2` only, latin (+ latin-ext if the files are cheap).
2. `src/app/fonts/` + `next/font/local` with
   `variable: '--font-fraunces' | '--font-inter'`, `display: 'swap'`, `preload: true`
   only for the faces used above the fold. Map the variables where `tailwind.config`
   currently defines `font-display` / `font-sans`.
3. Ship `OFL.txt` for both families. Both are SIL OFL 1.1; attribution is required in
   the repo, not on the page.
4. Delete the `preconnect` + stylesheet links. Guard: no `fonts.googleapis` or
   `fonts.gstatic` anywhere under `src/`; no `next/font/google` import in the module
   graph (grep the build output or assert by source walk). The build must not need
   network — this repo's CI has none, and `next/font/google` fails offline.
5. Visual regression check by hand: h1 renders in Fraunces (compare `font-family` in
   the computed styles via the served CSS), body in Inter, and the fallback stack in
   `globals.css` does not list the Google families first.

Commit: `feat(type): self-host Fraunces + Inter, drop the Google origin`.

---

## 7. Per-route OG — pin the carriers

You added `/contact` and `/search` triples on your branch; `main` still inherits the
root triple. Port it and pin it:

1. Both pages export their own `metadata` (or `generateMetadata` for `/search`) with a
   self `canonical`, absolute `openGraph.url` (built from `metadataBase`, no query
   params), `openGraph.images` from an existing owner asset, and a mirrored `twitter`
   block. `/search` keeps `noindex` and must not put `?q=` into `og:url` or `canonical`.
2. Extend `src/lib/__tests__/unit-og*.test.ts` (or add
   `per-route-og.guard.test.ts`) so a new page that omits its own triple fails: assert
   the served `<head>` for `/contact` and `/search` contains page-specific
   `og:title` ≠ root title, and that `og:url` has no `?`.
3. Do not touch the canonicalisation already proven for `/products`
   (`sort`/`search` stripped).

Commit: `feat(seo): per-route OG for contact and search, guarded`.

---

## 8. Final gate — the numbers are the deliverable

Run, in order, on the rebased branch, and paste the real output into the report:

```bash
npx tsc --noEmit
npm run lint                      # 0 errors, ≤26 warnings
rm -rf .next && npm run build     # marker sha == HEAD
npx jest --silent                 # expect 105+ suites, 0 failed
git diff origin/main -- package.json package-lock.json   # must be empty
```

Then the live table, on a production build and **two** databases (the dev DB, and the
25-row temp DB from §2):

| URL | expected |
| --- | --- |
| `/` | 200 |
| `/products` | 200 |
| `/products?page=2` (25-row DB) | 200, page 2 marked, 5 cards |
| `/products?page=999` | 200, clamped to last page |
| `/product/<slug>` | 200, primary `<img>` in bytes, `fetchpriority` on it |
| `/categories`, `/category/beauty`, `/journal`, `/collections`, `/saved` | 200 |
| `/contact`, `/search?q=bag` | 200, own OG triple, no query in `og:url` |
| `/nope`, `/product/nope-xyz` | **404** (not 200) |

Then append to `UI-CHANGES.md`, under a new heading `## Polish sweep — tasks 3–8`,
one bullet per task naming the files touched and the guard that now protects it.

**Stop and report instead of guessing if:** a guard test you did not touch goes red;
an owner ruling conflicts with a requested behavior; a font file cannot be fetched;
the paginator's URL contract would have to change.

**Definition of done:** branch pushed; every task above committed separately; the four
gates green with the exact numbers from §0 unchanged or better; the smoke table
attached; no new dependencies; no guard edited to make a failure disappear.
