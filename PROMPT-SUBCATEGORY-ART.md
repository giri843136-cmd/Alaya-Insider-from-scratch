# PROMPT — Stop rendering banner art for every subcategory (Amazon grammar)

Paste this whole document into the agent.

---

## The ask, in the owner's words

> "Don't render banner images for all sub categories. Take an inspiration from amazon.com and proceed accordingly."

Today the storefront does the opposite of Amazon in two places:

1. **Every category page renders a 3:1 banner hero**, at every depth. A subcategory page therefore opens with a big photograph of a *shelf*, which is not how Amazon's sub-department pages look.
2. **Every child category renders as an image tile** (4:3 card, `subcategories.map` in `src/app/(public)/category/[...slug]/page.tsx`), so a page with 8 children is a wall of eight pictures. Amazon renders children as **text links**, and reserves pictures for a small curated set.

The fix is subtraction, not redesign. Nothing else on the page moves.

---

## What Amazon actually does (the reference to copy)

| Surface | Amazon | This site today | Target |
|---|---|---|---|
| Homepage department card | 2×2 **image** thumbnails inside each card | same | **keep** (Amazon parity) |
| Department page header | thin banner / hero | 3:1 banner | **keep** |
| Subcategory page header | **no hero** — a breadcrumb, the title, then a left rail | 3:1 banner | **remove the banner**; text header |
| Child categories | **text links** in a left rail ("Department"), + "See All" | image tile grid | **text rail**; images only for ≤4 promoted nodes |
| Child links that have no products | plain text, sometimes greyed | tile with muted name | keep the muted treatment, as text |

Two Amazon details worth copying exactly:

- **The left rail** is a narrow column of plain links with the current branch expanded; on mobile it collapses into a horizontal, scrollable row of chips.
- **Counts are real, never invented.** Amazon prints "Laptops (2,341)" from its index. Here the number must come from the same predicate the site already uses (`hasLiveProduct` / product count). When the count is 0, print **nothing** — no "(0)".

---

## Decision table (implement exactly this)

| Level | Banner hero | Child links |
|---|---|---|
| Department (level 1) | **Keep** — the existing 3:1 band | Text rail + up to **4** promoted children as image cards, rest as text |
| Category (level 2) | **Remove** | Text rail; promoted children (≤4) as image cards |
| Subcategory (level 3) | **Remove** | Text rail; no image cards — leaves have no children with art |
| Homepage department card | n/a | **Keep** the 2×2 thumbnails (Amazon parity). Leave this alone in this task. |

"Promoted" means the node carries `is_featured = 1` **and** has at least one live product. If a parent has no promoted children, no image cards render at all. Never synthesise promotion to fill the grid.

---

## Task 1 — Banner only at department level

In `src/app/(public)/category/[...slug]/page.tsx`, the header currently branches on `category.image`. Add the depth condition:

```tsx
// The band is a DEPARTMENT surface. A subcategory page opens like a shelf
// header on Amazon: breadcrumb, title, count, rail — no photograph of a shelf.
const showBand = !parentCategory && !!category.image;
```

- `showBand` alone decides whether the `<header>` renders the art branch.
- When it is false, render the existing text-only header shape **exactly** (the one the component already uses when `category.image` is empty): hairline under the title, no placeholder box, no empty `<div>`.
- **Do not delete any image data.** `categories.image` stays populated; it is simply not painted at level 2+.
- The `<meta>`/OG image must still use the node's own image where one exists — social previews are not the page.

## Task 2 — Child categories become a text rail

Replace the current 4:3 tile grid (`subcategories.length > 0 && …`) with:

**Desktop (lg+)** — a left column, 240–260 px wide, sticky under the header:

```
Department
  All <Department name>            ← current scope, aria-current="page"
  ─────────────────────────
  Audio & Listening      (12)
  Headphones & Earbuds    (5)
  Speakers & Soundbars    (3)
  …
```

**Mobile** — the same links as a horizontally scrollable chip row directly under the title (`no-scrollbar`, snap, 44 px tall targets).

Rules:

- Each link is `<Link href>` with the real product count in a muted span, rendered **only when > 0**.
- Empty children stay visible (the site keeps empty nodes navigable) but carry `data-state="empty"` and the muted colour — no count, no image.
- `aria-current="page"` on the entry matching the current URL.
- The rail is a `<nav aria-label="Subcategories">`; the mobile row is the same landmark, visually different only.
- No images in the rail. No icons. No chevrons. Amazon's rail is text.

## Task 3 — Promoted children only

Keep a card grid, but only for children where `is_featured = 1` **and** `hasLiveProduct(slug)`:

- maximum **4** (`slice(0, 4)`), in sort order;
- card shape stays exactly the current 4:3 tile (do not restyle it);
- if the count is 0, **render the section not at all** — not an empty grid, not a heading.

This is the one place images still appear below department level, and it is curated by the owner in the admin, not automatic.

## Task 4 — Counts

Add one query helper, used by both the rail and any "see all" link:

```ts
// src/lib/category-counts.ts
export function liveCountsBySlug(): Map<string, number>
```

It must count **published, non-deleted products in the node's whole subtree** — the same rule the sitemap and the promotion predicate already use, so the number on the rail can never disagree with the number of cards on the page. Memoise per request.

---

## Non-negotiables

1. **No copy changes.** Every existing string survives verbatim. New UI text is limited to what already exists on the site ("All Products", department names, counts).
2. **Honesty:** counts are computed, never invented; nothing prints `(0)`; no "coming soon", no promise of future stock.
3. **The rest of the page is frozen.** Product grid, filters, breadcrumbs, newsletter, footer — untouched. Removing the banner must not shift the product grid's width or the page's vertical rhythm by more than the removed band itself.
4. **No image data deleted.** `categories.image`, `image_source` and the AS-1 provenance passes keep working.
5. **Gates:** `npx tsc --noEmit` clean · `npm run lint` 0 errors · `npm run build` ok · `npx jest --silent` ≥ **109 suites / 880 tests**.
6. Guards are re-pointed by name with a `SUPERSEDED <date>:` comment, never deleted or skipped.

---

## Acceptance criteria

| # | Check |
|---|---|
| 1 | `/category/electronics` (level 1) still renders its 3:1 banner |
| 2 | `/category/electronics/audio-listening` (level 2) renders **no** `<img>` in its `<header>` |
| 3 | Its children render as text links with counts; a child with 0 products shows no count |
| 4 | At most 4 image cards appear under a department, and only for `is_featured` + live children |
| 5 | A parent with no promoted children renders no card section at all |
| 6 | Mobile: the rail is a horizontal chip row, every target ≥ 40 px tall, no horizontal page scroll |
| 7 | `grep -c '<img' ` inside the subcategory region of a level-2 page = **0** when nothing is promoted |
| 8 | Homepage department cards still show their 2×2 thumbnails |
| 9 | All gates green; screenshot diff at 390 / 768 / 1440 shows only the intended removals |

## Tests to add

- **level-band.guard** — render a level-1 and a level-2 fixture category; assert `<img` inside `<header>` is present for the first and absent for the second.
- **rail-counts.guard** — a parent with children of 3 / 0 / 1 products yields `(3)`, `''`, `(1)`; the sum of child counts equals the parent's own count.
- **promoted-only.guard** — 6 promoted children render 4 cards; 0 promoted renders no grid; `is_featured` without a live product renders nothing.
- **no-art-rail.guard** — the rail markup contains no `<img>` and no background-image.

---

## Traps in this repo

- `npm ci` first; `node_modules` and `.next` are not preserved.
- `npx tsc --noEmit` — bare `npx tsc` installs the wrong package.
- **`npm run build` truncates `data/alaya.db`**; the seed runs on boot. Build → `AUTH_SECRET=devsecret npx next start -p 3200 -H 0.0.0.0` → request `/` once → then jest, or DB-backed suites fail with `no such table: products`.
- CRLF files: `DestinationSelector.tsx`, `api/categories/route.ts` — read/write with `newline=''`.
- Never blind string-replace; assert the match count first.
- Tailwind arbitrary values containing spaces are dropped at build time.
- A `loading.tsx` on a detail route turns `notFound()` into a 200 — never add one to `category/[...slug]` or `product/[slug]`.
- `hasLiveProduct(slug)` is the single promotion authority — reuse it, do not write a second count predicate. This codebase has already been bitten twice by two surfaces disagreeing about "live".
