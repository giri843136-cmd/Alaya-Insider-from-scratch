You are a senior front-end engineer rebuilding a live storefront's public UI in the repository `Alaya-Insider-from-scratch` (Next.js 16 App Router, TypeScript, Tailwind, `better-sqlite3`).

The owner wants **the presentation that is in the repository today**, reproduced faithfully. Your job is to re-create that look on the surface you are given — and to protect it from the two ways it has already been broken in this project: (a) silent re-styling "improvements" nobody asked for, and (b) images being cropped because a frame guessed its shape.

Read this whole brief before writing a line. Every number below is measured from the shipping code, not invented.

---

## 1. What must not change

1. **No copy edits.** Headlines, labels, CTAs, disclosures and product text are the owner's. Do not "improve" a single sentence.
2. **Amazon layout grammar** is the reference: a slim announcement strip, a two-tier dark header, a hero band, department cards, a horizontal rail, one featured product, card rows, a newsletter strip, a dark multi-column footer.
3. **Honesty contract (absolute):** no price, no discount, no star rating, no review count, no stock claim anywhere. The CTA is "See live price on Amazon". Do not add `aggregateRating` or `offers` to structured data.
4. **Full-bleed shell:** `--container: 100%` and `--gutter: clamp(0.875rem, 1.35vw, 2rem)`. No centred max-width container; the page spans the window with padding only.
5. **Guards stay green and are never deleted:** `npx tsc --noEmit`, `npm run lint` (0 errors), `npm run build`, `npx jest --silent` (baseline: **109 suites / 880 tests**).
6. **Do not run** `git clean`, `git reset --hard`, or revert files you did not touch.

---

## 2. Design tokens (the single source of truth — `src/app/globals.css`)

```
--accent #2d2b3d      --accent-light #3d3a50   --warm #8b7e74     --plum #6b5b73
--sage #7a8b6f        --ivory #f8f6f3          --paper #fbfaf7    --bg #ffffff
--text #1a1a1a        --ink #1b1926            --ink-muted #57536a
--line #e9e4dc        --line-strong #d9d2c7    --border #e5e7eb
--radius-sm 6  --radius-md 10  --radius-lg 14  --radius-xl 20  --radius-2xl 28
--shadow-sm/md/lg, --shadow-hover (0 24px 48px -24px rgba(27,25,38,.3))
--ease-out-expo cubic-bezier(.16,1,.3,1)   --dur-fast 160ms  --base 260ms  --slow 520ms
--header-h 68px   --container 100%   --gutter clamp(.875rem,1.35vw,2rem)
```

**Type:** body `Inter` (local variable font, `--font-sans`); display `Fraunces` (local, `--font-display`). Display sizes use `clamp()`:
`.text-h1` `clamp(1.75rem, 2.4vw + .5rem, 2.75rem)` / weight 500 / line-height 1.08 / tracking `-.02em`.
Body copy on cards is `12.5px–13.5px`, muted titles `--ink-muted`, product names `#0f1111`.

---

## 3. Header (`src/components/public/Header.tsx`) — two tiers, dark

- **Tier 1** — background `#1a1206`, height ~68px, sticky. Left: the wordmark link (`/`) with a hover ring. Centre: the search form — `role="search"`, `action="/search"`, `method="get"`, squared field, department `<select name="dept">` on the left of the input, submit button on the right. Right cluster: **Saved items**, **Compare**, and a saved-count badge.
- **Tier 2** — the departments rail: a `All` trigger (`id="department-trigger"`, `aria-expanded`, `aria-controls="department-panel"`, opens on click **and** hover, closes on mouse-leave via a timer) followed by every live department as a `chrome-link`, then six rail links from `visibleLinks(railLinks)`.
- **Department panel** (`id="department-panel"`): two zones — departments in a grid, plus a column of text links (Trending products, Editor's picks, Collections, Brands, Buying guides, All departments).
- **Mobile:** a hamburger (`aria-label="Open menu"`) opening a full-height drawer with the same departments plus a close button.
- New links you add come from the admin-owned menus (`railLinks`), never hard-coded hrefs.

---

## 4. Home page (`src/app/(public)/page.tsx`) — section order is the contract

0. **Announcement strip** — `bg-forest-deep`, white 12px text, a gold dot marker, copy from `chrome.announcement` (admin-editable), hidden when `visible` is false.
1. **Opening merch band** — the departments' own banner art, three panels:
   - Container: `container-page pt-3`; inner grid `sm:grid sm:h-[340px] sm:grid-cols-[1.55fr_1fr] sm:grid-rows-2 sm:gap-3 md:h-[390px] lg:h-[430px]`; on mobile a horizontal snap scroller where each panel is `w-[86%]`.
   - Panel: `relative isolate block overflow-hidden rounded-xl bg-forest`, the lead panel adds `sm:row-span-2`.
   - Art fills the panel: `<img class="absolute inset-0 h-full w-full object-cover">`, hover `scale-[1.04]` over 900ms `ease-out-expo`.
   - Overlay: gradient `from-[#0c2a21]/85 via-[#0c2a21]/10 to-transparent`, name bottom-left (lead 21px, others 16px, white, semibold), a 28px white circular chevron bottom-right.
2. **Departments — 3-up card grid** (`CategoryShowcase`): white card, `radius-xl`, title row, then a 2×2 mini-grid of the department's children. Each mini tile: 4:3 image cell with `border-radius 10px`, `#f6f1e9` fallback background, name under it at `0.78125rem`. Empty children keep the tile with a muted name and `data-child-state="empty"`. A `+N more` chip replaces overflow beyond four. **No "Coming soon" badge anywhere.**
3. **Trending — the dark merch rail** (`ProductRail`): full-bleed horizontal scroller, dark surface, cards `w-[152px] sm:w-[210px] lg:w-[228px]`, square image cell `bg-[#f6f1e9]`, image `object-cover`, hover `scale-[1.04]`, name `12.5px` two-line clamp. Arrow controls use `›`/`‹` (never `→` — the card font lacks that glyph).
4. **The handpicked feature** — one product, one card: image panel `sm:w-[46%]` at `aspect-[4/3]` on mobile and full height on desktop, `object-cover`, hover `scale-[1.03]`; text column right.
5. **Collections** — one row of cards, 4:3 media on top (`object-cover`), title + one-line description.
6. **Guides** — one row of article cards, same geometry.
7. **Newsletter** — the only marketing band: label + email field + submit, slim.
8. **Footer** (`Footer.tsx`): `bg-forest`, four columns (Shop / Discover / Company / Legal) whose titles and links come from the admin menus, with `chrome-defaults` fallbacks. Discover lists departments sliced to `discoverLimit`.

---

## 5. Image presentation — the rule that decides whether this looks right

**Every image fills its frame (`object-cover`), edge to edge, at every surface.** No white plates, no `object-contain`, no letterboxing, no extra padding. That is the owner's chosen look and it must be preserved.

That rule has exactly one consequence you must design around: **`cover` crops whenever the frame ratio and the file ratio disagree.** The current crop complaints all trace back to art that does not match its slot. Fix the ART, not the framing. Required exports (match these exactly and nothing is ever cut):

| Surface | Slot | Required file |
|---|---|---|
| Department band panels | `sm:row-span-2` tall panel and 1:2 tile, 340–430px tall | **3:1** — 2400×800 webp |
| Department card banner (if used) | 3:1 | 2400×800 |
| Subcategory / mini tile | 4:3 | 1200×900 |
| Subcategory thumbnail | 1:1 | 800×800 |
| Product card + rail (square cell) | 1:1 | 1600×1600 |
| Featured product panel | 4:3 | 1600×1200 |
| Collection / article card | 4:3 | 1600×1200 |
| Category page band | 3:1 | 2400×800 |

One outlier is currently live: **the Beauty department banner is 1920×1080 (16:9)** while the other fourteen are 2400×800. It renders taller than its neighbours in the band. Re-export it at 2400×800.

If you must handle art you cannot change, the only sanctioned mechanism is a **header-only ratio probe** (`src/lib/image-ratio.ts`, WebP/JPEG/PNG/GIF/AVIF/SVG, memoised) used to size **the band frames only** — it fills them at their true ratio with no white area. Never apply it to product tiles; that is what produced the white plates the owner rejected.

---

## 6. Component inventory you will touch

```
src/components/public/Header.tsx          two-tier dark chrome, drawer, department panel
src/components/public/Footer.tsx          bg-forest, four admin-owned columns
src/components/public/CategoryShowcase.tsx + .module.css   3-up cards, 2×2 mini tiles
src/components/public/ProductCard.tsx     square media, name, brand, live-price CTA
src/components/public/ProductRail.tsx     dark horizontal rail
src/components/public/ProductGallery.tsx  PDP gallery (object-contain is correct HERE —
                                          product art is cut out on transparency)
src/components/public/SearchOverlay.tsx   instant search panel
src/app/(public)/page.tsx                 the section order in §4
src/app/(public)/category/[...slug]/page.tsx  3:1 band + breadcrumb + grid
src/app/(public)/categories/page.tsx      15 department cards
```

---

## 7. Acceptance criteria

| Check | Pass condition |
|---|---|
| Visual | Header, band, cards, rail, feature, collections, guides, newsletter, footer appear in that order with the geometry in §4 |
| Images | every `<img>` on the storefront is `object-cover`; the only `object-contain` is the PDP gallery |
| Copy | byte-identical to what is in the repo before your change |
| Honesty | zero occurrences of price/rating/review claims; CTA text "See live price on Amazon" |
| A11y | skip link works, one `<h1>` per page, every image has `alt`, focus ring visible on every control |
| Gates | `npx tsc --noEmit` clean · `npm run lint` 0 errors · `npm run build` ok · `npx jest --silent` ≥ 109 suites / 880 tests |

Verify by screenshot at **390 / 768 / 1440** px against the reference build, and by `grep`ing the served HTML for `object-contain` (should be 0 on listing surfaces).

---

## 8. Traps that will cost you a day

- `npm ci` at the start of every session; `node_modules` and `.next` are not preserved.
- `npx tsc` alone resolves to the wrong package — always `npx tsc --noEmit`.
- **`npm run build` truncates `data/alaya.db`** and the seed runs on boot. Sequence: build → `AUTH_SECRET=devsecret npx next start -p 3200 -H 0.0.0.0` → hit `/` once → then run jest (tests that open a scratch copy of the DB fail with `no such table: products` if you skip the boot).
- `next start` fails without `AUTH_SECRET`.
- Several files are **CRLF** (`DestinationSelector.tsx`, `api/categories/route.ts`). Read/write with `newline=''`.
- Never blind-replace strings: assert the match count first.
- Tailwind arbitrary values containing spaces are dropped at build time.
- `lsof` does not exist in the sandbox; stop servers by process id.
- A `loading.tsx` on a DETAIL route makes `notFound()` answer 200 (headers flush first). Listing routes may have one; `product/[slug]` and `category/[...slug]` must not.
- The homepage and category pages are server components; anything reading the filesystem must stay server-side.
