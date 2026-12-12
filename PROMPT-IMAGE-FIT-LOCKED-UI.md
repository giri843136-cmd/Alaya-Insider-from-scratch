# PROMPT — Make every image fit the locked UI (without changing the UI)

Paste this whole document into the agent.

---

## The situation, measured

The owner has **locked the storefront's look**. Nothing about the layout, the frame shapes or the ratio behaviour may change. But some images don't fit their frames, and he wants that solved — by preparing the *assets* and the *plumbing*, never by re-styling the page.

These numbers were measured on the shipping build (`c812efc`), not estimated:

**The homepage band's frame ratio is not a constant.** It is fixed-height (340 / 390 / 430 px) with fluid width, so the ratio moves with the window:

| viewport | lead panel | right tiles |
|---|---|---|
| 640 px | 1.07 | 1.43 |
| 768 | 1.30 | 1.74 |
| 1024 | 1.53 | 2.04 |
| 1280 | 1.74 | 2.31 |
| 1440 | 1.96 | 2.61 |
| 1920 | 2.62 | 3.48 |

**Department banners:** 14 of 15 are `2400×800` (3:1). The fifteenth — **beauty** — is `1920×1080` (16:9).

**Product images against the square card frame:**

| ratio | count | result |
|---|---|---|
| 1:1 | **6** | fits exactly |
| 3:2 / 16:9 | **9** | loses ~33% of one dimension |
| portrait | 3 | loses sides |
| 4:3 | 2 | loses a slice |

So **14 of 20 product images are the wrong shape**, and one banner is the wrong shape. That is the entire defect list.

---

## The two rules this task exists to respect

1. **The UI is frozen.** Do not change a frame's `aspect-ratio`, do not switch `object-cover` to `object-contain`, do not add letterboxing, do not resize the band, do not touch typography, spacing or colours. If a change would make the page *look* different at any width, it is out of scope.
2. **`cover` stays.** The photograph fills its frame. The fix is to give each frame art that was made for it, and to let the browser pick the right file — not to stop filling.

---

## Task 1 — Per-breakpoint banner art (fixes narrow-desktop cropping)

The band's lead panel is 1.07 at 640 px and 2.62 at 1920 px. One file cannot serve both. Give each node **up to three banner files** and let the browser choose.

**Schema** (add idempotently to `src/lib/schema.ts`, never drop data):

```sql
ALTER TABLE categories ADD COLUMN image_mobile  TEXT DEFAULT '';
ALTER TABLE categories ADD COLUMN image_tablet  TEXT DEFAULT '';
ALTER TABLE categories ADD COLUMN image_focus   TEXT DEFAULT '';   -- 'object-position', e.g. '50% 35%'
```

Or, if `category_art` from the admin-design work exists, use its `slot` values `banner`, `banner_tablet`, `banner_mobile` plus a `position` column. Either shape is acceptable; pick the one that already exists and migrate the single `image` into `banner`.

**Render** — one `<picture>`, no layout change:

```tsx
<picture>
  <source media="(min-width: 1024px)" srcSet={art.desktop} />
  <source media="(min-width: 640px)"  srcSet={art.tablet} />
  <img
    src={art.mobile || art.desktop}
    alt={name}
    className="absolute inset-0 h-full w-full object-cover transition-transform duration-[900ms] ease-out-expo group-hover:scale-[1.04]"
    style={{ objectPosition: art.focus || '50% 50%' }}
    fetchPriority={i === 0 ? 'high' : 'auto'}
    decoding="async"
  />
</picture>
```

Rules:
- Fallback chain everywhere: `banner_mobile ?? banner_tablet ?? banner` — a node with one file must keep rendering exactly as today.
- The same treatment applies to: homepage band, `/categories` cards, the `/category/[...slug]` header band, and the product card (product art has only one slot; skip it).
- Do **not** change any class on the wrapper. Only the `<img>` gains `<picture>` around it, and the element keeps `h-full w-full object-cover`.

## Task 2 — Focal point (makes the remaining crop land on nothing)

Add `image_focus` (a CSS `object-position` string) per node, default `''` → `50% 50%`.

- Wire it through `style={{ objectPosition: art.focus || '50% 50%' }}` on every cropped image: band panels, department cards, category header, product card, rail tile, featured panel.
- Validate on write: must match `/^\d{1,3}% \d{1,3}%$/` or a keyword set (`center`, `top`, `bottom`, `left`, `right`).

## Task 3 — Admin: upload and aim, with a safe-area guide

In `/admin/categories` (the tree already exists), each row gets an **Art** panel:

- three upload/pick slots — **Desktop (≥1024)**, **Tablet (640–1023)**, **Mobile (<640)** — each with its own preview;
- a **focal point picker**: click anywhere on the preview, the `object-position` updates, and the preview re-renders at the three widths so the owner sees what survives;
- a toggleable **safe-area overlay**: dim everything outside the **central 55% horizontally and 60% vertically** and label it *"Edge areas may be cropped on some screens"*;
- **Inherit / Reset** per field, matching the pattern used elsewhere in the panel;
- saving calls the existing `revalidatePath`/`revalidateTag` helper so the public page updates on the next request.

## Task 4 — A fit report, so this never drifts again

`scripts/image-fit-report.mjs` (plain Node, no dependency — read image headers directly):

1. Walk every `categories` row and every `products` row with imagery.
2. Read the intrinsic size (WebP `VP8/VP8L/VP8X`, JPEG `SOF`, PNG `IHDR`, GIF, AVIF `ispe`).
3. Compare against the slot the image lands in:

| slot | frame ratio | tolerance |
|---|---|---|
| band lead panel | 2.0 (:1) target, valid 1.7–2.7 | ±15 % |
| band side tiles | 2.4 target, valid 2.0–3.0 | ±15 % |
| department card (`/categories`) | 3.0 | ±10 % |
| category header | 3.0 | ±10 % |
| subcategory / mini tile | 1.33 (4:3) | ±8 % |
| product card / rail | 1.0 | ±5 % |
| collection / article card | 1.33 | ±8 % |
| PDP gallery | any (contained) | exempt |

4. Print a table: `node · slot · file · actual · target · verdict · suggested export`.
5. Exit code 1 when any **product card** or **department banner** is out of tolerance, so CI fails on the next bad upload. Print-only for the rest.

Expected first run on today's data: 14 product images failing, 1 banner failing (beauty).

---

## Asset spec to hand the designer (this is the other half of the fix)

Tell them exactly this:

| Asset | Export | Notes |
|---|---|---|
| Department banner — desktop | **2880×1200** (2.4:1) | subject inside the central 55 % × 60 % |
| Department banner — mobile | **1600×900** (16:9) | may be a tighter crop of the same photo |
| Product photo | **1600×1600** (1:1) | white background, product filling ~80 % of the frame |
| Subcategory card | 1200×900 (4:3) | |
| Subcategory thumbnail | 800×800 (1:1) | |
| Collection / article cover | 1600×1200 (4:3) | |
| Format | WebP, quality 80–85, sRGB | no PNG unless it must be transparent |

Copy: all department banners must be the same shape as each other — today 14 are 3:1 and beauty is 16:9, which is why the band looks uneven.

---

## Acceptance criteria

| # | Criterion |
|---|---|
| 1 | With no new columns set, every page renders **byte-identically** to `c812efc` (screenshot diff at 390 / 768 / 1440) |
| 2 | A node with only `image` set still renders on all three breakpoints (fallback chain proven by test) |
| 3 | Setting `image_mobile` changes only which file is fetched below 640 px — no layout delta at any width |
| 4 | Setting `image_focus` moves the crop window and nothing else |
| 5 | `object-contain` count on listing surfaces is **0**; the PDP gallery remains `contain` |
| 6 | The admin can upload three files and set a focal point without touching code, and the public page updates on the next request |
| 7 | `scripts/image-fit-report.mjs` runs in CI, prints the table, exits 1 on the 14 products / 1 banner until the assets are re-exported |
| 8 | Gates: `npx tsc --noEmit` clean · `npm run lint` 0 errors · `npm run build` ok · `npx jest --silent` ≥ 109 suites / 880 tests |

## Tests to add

- **fallback.guard** — desktop-only node resolves to its desktop file on all three breakpoints; mobile-only resolves to the mobile file; nothing renders an empty `src`.
- **focus.guard** — an invalid `image_focus` is rejected by the API (400) and never reaches the DOM.
- **no-contain.guard** — source-level: no public listing component may contain `object-contain` (allow-list `ProductGallery.tsx`).
- **fit-report.test** — feed the script three fixture paths (1:1, 16:9, 3:1) and assert the verdicts.

---

## Do not

- Do not change `aspect-ratio`, heights, grid columns, gaps or paddings of any frame.
- Do not introduce `object-contain`, `filter: blur()`, background-fill tricks, or CSS `image-set()` cropping.
- Do not "fix" the 640 px case by changing the band to two panels or by hiding a panel.
- Do not re-encode or overwrite the owner's files in place; every new variant is a new file with a new name.
- Do not delete `image` / `image_source` — the AS-1 provenance passes read them.
- Do not run `git clean`, `git reset --hard`, or revert files you did not touch.

## Traps in this repo

- `npm ci` first; `node_modules` and `.next` are not preserved between sessions.
- `npx tsc --noEmit` — bare `npx tsc` installs the wrong package.
- **`npm run build` truncates `data/alaya.db`**; the seed runs on boot. Sequence: build → `AUTH_SECRET=devsecret npx next start -p 3200 -H 0.0.0.0` → request `/` once → then run jest, or DB-dependent suites fail with `no such table: products`.
- CRLF files: `DestinationSelector.tsx`, `api/categories/route.ts` — read/write with `newline=''`.
- Tailwind arbitrary values containing spaces are dropped at build time; dynamic values go through `style`.
- A `loading.tsx` on a detail route turns `notFound()` into a 200 — never add one to `product/[slug]` or `category/[...slug]`.
- Never blind string-replace; assert the match count first.

## Rollout order

1. Schema + fallback read path + `<picture>` in the band. Prove byte-identical rendering with no columns set.
2. Focal point field + `objectPosition`, plus validation.
3. Admin art panel with the safe-area overlay.
4. `scripts/image-fit-report.mjs` + the four tests + CI wiring.
5. Hand the asset spec to the designer; re-import the 14 product photos and the beauty banner; the report goes green.
