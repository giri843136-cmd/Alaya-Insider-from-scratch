# PROMPT — Admin-controlled design system (everything editable)

Paste this whole document into the agent. It is a build brief, not a sketch.

---

## Mission

Make **the storefront's entire visual layer configurable from the admin panel** — colours, type scale, spacing, radii, image ratios, crop behaviour, focal points, and the banner / card / thumbnail art of every department, category and subcategory — **without anyone touching code again to change how the site looks.**

The bar: the owner opens `/admin/design`, changes a colour, a ratio or a department's banner, presses Save, and the public site reflects it on the next request — with a live preview before it goes live, and a one-click revert.

**Hard constraint: on the day this ships, the site must look pixel-identical to today.** Every default lives in code; the database only overrides. An empty settings table renders exactly the current design.

---

## 1. Non-negotiables

1. **No copy changes.** Strings are the owner's. This work adds *controls*, never new words on the storefront.
2. **Honesty contract survives every setting.** No configurable field may introduce a price, discount, star rating, review count, or stock claim. The CTA text stays "See live price on Amazon".
3. **Nothing hardcoded that the brief lists.** If a value appears in §4, it must come from a token.
4. **Guards stay green:** `npx tsc --noEmit`, `npm run lint` (0 errors), `npm run build`, `npx jest --silent` (baseline **109 suites / 880 tests**). Guards are re-pointed by name with a `SUPERSEDED <date>:` comment, never deleted or skipped.
5. **Admin-only writes.** Every mutation route uses the existing session guard; the public reads are cached and revalidated on write.
6. **No visual regression on deploy.** Verified by screenshot diff at 390 / 768 / 1440 before/after on a database with zero overrides.

---

## 2. The five layers (resolve top-down, override bottom-up)

| Layer | What it holds | Example |
|---|---|---|
| **L0 Code defaults** | Every token's fallback, in TypeScript | `accent: '#2d2b3d'` |
| **L1 Global tokens** | Site-wide values from the DB | `accent`, `--radius-lg`, `ratio.band` |
| **L2 Level defaults** | Per taxonomy level | department banner ratio; subcategory thumbnail fit |
| **L3 Node overrides** | One department / category / subcategory | Beauty banner = its own file, 16:9, focal point 50% 35% |
| **L4 Surface overrides** | One named surface | homepage band layout = `mosaic` |

Resolution order for any read: **L3 → L2 → L1 → L0**. First non-`inherit` value wins. The admin UI shows an **"Inherit"** chip on every field that is currently unset, and a **"Reset to inherited"** action on every field that is set.

---

## 3. Data model

Add to `src/lib/schema.ts` (idempotent `CREATE TABLE IF NOT EXISTS`, plus a migration block that never drops data):

```sql
-- One row per configurable token. `scope` + `scope_id` give the L1–L3 layers.
CREATE TABLE IF NOT EXISTS design_tokens (
  key        TEXT NOT NULL,              -- e.g. 'color.accent', 'ratio.band'
  scope      TEXT NOT NULL DEFAULT 'global',  -- global | level | node | surface
  scope_id   TEXT NOT NULL DEFAULT '',   -- '' | 'department'|'category'|'subcategory' | node id | surface name
  value      TEXT NOT NULL,              -- raw string: '#2d2b3d', '3/1', 'cover', '1.0'
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (key, scope, scope_id)
);

-- Per-slot art per node. A category can carry several named slots.
CREATE TABLE IF NOT EXISTS category_art (
  category_id TEXT NOT NULL,
  slot        TEXT NOT NULL,             -- 'banner' | 'card' | 'thumb' | 'hero'
  url         TEXT NOT NULL DEFAULT '',
  media_id    TEXT DEFAULT '',           -- optional link into `media`
  ratio       TEXT DEFAULT '',           -- '' = inherit; else '2400/800' or '3/1'
  fit         TEXT DEFAULT '',           -- '' = inherit; 'cover' | 'contain'
  position    TEXT DEFAULT '',           -- '' = inherit; '50% 30%'
  bg          TEXT DEFAULT '',           -- '' = inherit; plate colour behind contain
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (category_id, slot)
);

-- Publishable drafts: the admin edits here, "Publish" promotes to design_tokens.
CREATE TABLE IF NOT EXISTS design_drafts (
  payload    TEXT NOT NULL,              -- JSON of the whole pending change set
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS design_audit (
  id TEXT PRIMARY KEY, key TEXT, scope TEXT, scope_id TEXT,
  old_value TEXT, new_value TEXT, actor TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

`categories` already carries `image`, `image_source`; keep them (the AS-1 provenance passes own them) and treat `image` as **the `banner` slot's legacy source**. `category_art` is additive and wins when present.

---

## 4. The token registry — the single source of truth

Create `src/lib/design/registry.ts`. Every token is declared once, with type, default, label, group and validation. **The admin UI is generated from this file; no control is hand-written.** A token that is not in the registry cannot be set.

```ts
export interface TokenDef {
  key: string;
  group: 'colour' | 'type' | 'shape' | 'image' | 'layout' | 'chrome';
  label: string;
  kind: 'color' | 'length' | 'number' | 'ratio' | 'enum' | 'image' | 'boolean' | 'json';
  default: string;
  scopes: Array<'global' | 'level' | 'node' | 'surface'>;
  enum?: string[];
  min?: number; max?: number;
  /** CSS custom property this token drives, if any */
  cssVar?: string;
  help?: string;
}
```

### 4.1 Colour tokens (each drives a CSS variable, injected at the root)

```
color.accent            #2d2b3d   → --accent
color.accentLight       #3d3a50   → --accent-light
color.warm              #8b7e74   → --warm
color.plum              #6b5b73   → --plum
color.sage              #7a8b6f   → --sage
color.ivory             #f8f6f3   → --ivory
color.paper             #fbfaf7   → --paper
color.page              #ffffff   → --bg
color.text              #1a1a1a   → --text
color.ink               #1b1926   → --ink
color.inkMuted          #57536a   → --ink-muted
color.line              #e9e4dc   → --line
color.lineStrong        #d9d2c7   → --line-strong
color.cardBg            #ffffff   → --card
color.mediaPlate        #f6f1e9   → --media-plate (behind images)
color.headerBg          #1a1206   → --header-bg
color.headerText        #ffffff   → --header-text
color.railBg            <today's> → --rail-bg
color.footerBg          #<forest> → --footer-bg
color.footerText        #ffffff   → --footer-text
color.bandScrim         rgba(...) → --band-scrim   (accepts any CSS colour)
color.priceCta          <today's> → --cta-bg
```

### 4.2 Type tokens

```
type.family.sans        Inter    → --font-sans
type.family.display     Fraunces → --font-display
type.scale             1.0      (multiplier applied to every clamp())
type.h1.min / .vw / .max         e.g. 1.75rem / 2.4vw / 2.75rem
type.h2.min / .vw / .max
type.cardName.size      12.5px
type.cardName.weight    400
type.tracking.display   -0.02em
type.lineHeight.body    1.6
```

### 4.3 Shape & rhythm tokens

```
radius.sm/md/lg/xl/2xl   6/10/14/20/28 px
space.gutter             clamp(.875rem,1.35vw,2rem)  → --gutter
space.section            (vertical rhythm between home sections)
shadow.card / shadow.hover
motion.duration.fast/base/slow       160/260/520ms
motion.ease              cubic-bezier(.16,1,.3,1)
```

### 4.4 Image tokens — **the ones the owner asked about**

Every frame on the site becomes `aspect-ratio: var(--ratio-<slot>)` + `object-fit: var(--fit-<slot>)` + `object-position: var(--pos-<slot>)`.

| key | default | controls |
|---|---|---|
| `image.band.ratio` | `2400/800` | homepage band panels (all three) |
| `image.band.ratio.mobile` | `16/9` | the same panels under 640px |
| `image.band.fit` | `cover` | `cover` (fills, may crop) or `contain` (whole image, plate behind) |
| `image.band.position` | `50% 30%` | focal point |
| `image.band.plate` | `#f6f1e9` | colour behind `contain` |
| `image.deptCard.ratio` | `3/1` | `/categories` department card banner |
| `image.miniTile.ratio` | `4/3` | the 2×2 mini tiles inside a department card |
| `image.miniTile.fit` | `cover` | |
| `image.subTile.ratio` | `4/3` | subcategory tiles on a category page |
| `image.productCard.ratio` | `1/1` | catalogue + homepage cards |
| `image.productCard.fit` | `cover` | |
| `image.rail.ratio` | `1/1` | dark rail tiles |
| `image.rail.width` | `228px` | rail card width at `lg` |
| `image.featured.ratio` | `4/3` | the handpicked feature panel |
| `image.collection.ratio` | `4/3` | collection cards |
| `image.article.ratio` | `4/3` | guide cards |
| `image.categoryHero.ratio` | `3/1` | the band on `/category/…` |
| `image.categoryHero.fit` | `cover` | |
| `image.pdp.gallery.fit` | `contain` | **must stay `contain`** — product art is cut out on transparency (guard this) |

Every one of these is settable at **global** scope, at **level** scope (all departments vs all subcategories), and at **node** scope (Beauty only).

### 4.5 Layout tokens

```
layout.band.variant        mosaic | row | stack   (mosaic = today: 1.55fr/1fr, lead row-span-2)
layout.band.height.sm      340px
layout.band.height.md      390px
layout.band.height.lg      430px
layout.deptGrid.columns    3
layout.home.sections       JSON: ordered list of {id, visible}
layout.rail.arrows         boolean
layout.header.sticky       boolean
layout.header.searchWidth  …
```

### 4.6 Chrome tokens

`chrome.announcement.text`, `.href`, `.visible` already exist in `site_settings` — move them into the same registry so the admin has **one** design screen, not three.

---

## 5. How the public site consumes it

**Never** read tokens inside components. Resolve once, per request, in a server helper:

```ts
// src/lib/design/resolve.ts
export function resolveDesign(node?: { id: string; level: 'department'|'category'|'subcategory' }): {
  css: Record<string, string>;   // → :root custom properties
  frames: Record<Slot, { ratio: string; fit: string; position: string; plate: string }>;
  art: (categoryId: string, slot: Slot) => string;
};
```

- Cache the L1/L2 result per process, keyed and invalidated by `revalidateTag('design')` on every admin write (the repo already has a `revalidate` helper pattern from PR #35 — reuse it).
- The root layout injects one `<style id="design-tokens">:root{ --accent:#…; --ratio-band:2400/800; … }</style>` **before** the existing stylesheets.
- Components consume variables, never literals: `style={{ aspectRatio: 'var(--ratio-band)' }}`, `className="object-[image-position]"` via `style={{ objectPosition: 'var(--pos-band)' }}`.
- Per-node art resolves through one function that checks `category_art` → `categories.image` → the level default → a documented fallback. The header, footer, showcase, category page and admin must all call the **same** resolver (this codebase has already been bitten by four surfaces disagreeing — the sitemap/chrome incidents).

---

## 6. Admin UI — `/admin/design`

One screen, five tabs, a sticky **Preview / Publish / Revert** bar. Nothing saves to the live site until **Publish**; the preview renders the draft.

1. **Colour** — a swatch grid of the colour tokens, a picker with hex input and a contrast readout (WCAG AA/AAA against the surface it sits on, warning when a pair drops below 4.5:1).
2. **Type** — family selects, a scale multiplier slider (0.85–1.2), the three `clamp()` triples per heading level, live specimen rendered with real storefront copy.
3. **Shape & rhythm** — radii, gutters, section spacing, shadows, motion durations.
4. **Images** — the frame table from §4.4. Each row: slot preview, ratio control (free-text `2400/800` **or** a picker: 1:1, 4:3, 3:2, 16:9, 3:1, 2.4:1, custom), fit toggle (`Fill` / `Fit`), focal-point picker (click on the preview thumbnail), plate colour when `Fit` is chosen.
5. **Layout** — band variant radio group with three miniature wireframes, breakpoint heights, department grid columns, home section order (drag to reorder, toggle visibility).

### 6.1 Per-node art (the department/category/subcategory requirement)

`/admin/categories` already lists the tree. Add to every row an **Art** action opening a slot editor for that node:

- tabs for `banner` / `card` / `thumb` (only the slots its level uses),
- **upload** (writes to `media` + `category_art`), **pick from library**, or **URL**,
- the effective ratio — showing *"Inherited 3/1 from Department"* with an **Override** button,
- fit + focal point + plate, with the same inheritance chips,
- a **live preview at three widths** (390 / 768 / 1440) rendered with the node's real neighbours so the owner sees it in context, not floating,
- **Reset this node** and **Reset every descendant**.

Bulk tools: *Apply this ratio to all departments*, *Apply focal point to all*, *Reset all overrides in this department*.

### 6.2 Safety rails inside the admin

- **Validate before save:** colour must parse; ratio must be `W/H` with both > 0 and W/H between 0.4 and 6; unknown enum rejected; `image.pdp.gallery.fit` may not be set to `cover` (hard error, not a warning).
- **Warn, don't block:** changing `image.band.fit` to `contain` letterboxes every banner — show a one-line explanation of the trade-off ("the whole image is shown; a plate appears behind it").
- **Audit:** every publish writes rows to `design_audit` (who, what, old → new), visible at `/admin/design/history`.
- **Revert:** "Revert to code defaults" wipes all L1–L3 rows and returns the site to today's design.

---

## 7. API + revalidation

```ts
// src/app/api/admin/design/route.ts        GET all tokens (draft + live), POST validate
// src/app/api/admin/design/publish/route.ts POST promote draft → design_tokens, audit, revalidateTag('design')
// src/app/api/admin/design/reset/route.ts   POST scope-limited wipe
// src/app/api/admin/design/art/route.ts     POST/DELETE a node slot row
```

Every write: session guard → validate against the registry → write → `revalidateTag('design')` + `revalidatePath('/', 'layout')`. Reject unknown keys with 400 (no silent no-ops — this repo has been burned by parameters that were quietly dropped).

---

## 8. Tests that must exist before merge

1. **Registry completeness** — every token has a default, a label, a group and at least one scope; keys are unique; every `cssVar` is referenced somewhere in `src/`.
2. **Empty = today** — with all design tables empty, the resolved CSS equals a snapshot of the code defaults, and the rendered homepage contains the same frame ratios as the current build (this is the "no regression on deploy" proof).
3. **Inheritance** — node override beats level, level beats global, global beats code; `''`/`inherit` never wins over a set value.
4. **Validation** — bad hex, `ratio=0/1`, unknown enum, `pdp fit=cover` all return 400 and write nothing.
5. **Admin-only** — the four routes answer 401 unauthenticated.
6. **No literals** — a source-level guard that fails if a public component contains a raw hex colour or a raw `aspect-ratio` number instead of the variable (allow-list the PDP gallery and the skeleton).
7. **Revalidation** — publishing a token changes the served HTML on the next request.

---

## 9. Rollout order (each step shippable)

1. Registry + resolver + root CSS injection, no UI. Prove empty-DB parity with a screenshot diff.
2. Colour + type + shape tabs, publish/revert, audit.
3. Image frame table (global scope only).
4. `category_art` slots + the per-node editor with inheritance and preview.
5. Layout tab (band variant, breakpoint heights, section order).
6. Bulk tools, reset-everything, history.

---

## 10. Acceptance criteria

| # | Criterion |
|---|---|
| 1 | Owner changes `color.accent`, saves, sees it on the storefront without a developer |
| 2 | Owner sets the Beauty banner to its own file + 16:9 + focal point, and it renders that way while the other fourteen keep 3:1 |
| 3 | Owner changes `image.band.ratio` to `3/1` and the homepage band panels reshape together |
| 4 | Owner switches `image.productCard.fit` to `contain` and product tiles letterbox on the media plate — reversible in one click |
| 5 | Every frame in §4.4 is reachable from the admin, at global and node scope |
| 6 | Empty database renders today's design byte-for-byte (proved by diff) |
| 7 | Publish takes effect on the next request; Revert restores defaults |
| 8 | All gates green; the seven tests above exist and pass |

---

## 11. What must NOT become configurable (and why)

- **The honesty strings** — "See live price on Amazon", the affiliate disclosure, the unindexed-empty-category rule. These are legal/ethical fixtures, not styling.
- **SEO canonical + robots logic** — a token that changes `canonical` is an SEO foot-gun.
- **The 404/410 status contract** — never exposed to the admin.
- **The taxonomy tree shape** — categories are already editable as content; changing *which* nodes exist through a style screen would let a visual edit delete a catalogue branch.

Design coherence has a cost too: the more freedom, the easier it is to make the storefront look accidental. Keep **Fit / ratio / focal point** freely editable (they cannot break layout), and treat **type scale, radii and shadows** as "Advanced" — collapsed by default, with a warning that they apply site-wide.

---

## 12. Traps in this repo

- `npm ci` first; `node_modules` and `.next` are not preserved.
- `npx tsc --noEmit` — bare `npx tsc` installs the wrong package.
- **`npm run build` truncates `data/alaya.db`**; the seed runs on boot. Build → boot the server once → then jest, or suites that copy the DB fail with `no such table: products`.
- `next start` needs `AUTH_SECRET`.
- CRLF files: `DestinationSelector.tsx`, `api/categories/route.ts` — read/write with `newline=''`.
- Never blind string-replace; assert the match count first.
- Tailwind arbitrary values with spaces are dropped at build time — inject dynamic values through `style`, not class names.
- A `loading.tsx` on a detail route turns `notFound()` into a 200; never add one to `product/[slug]` or `category/[...slug]`.
- The root layout is a server component; filesystem reads (image probes) belong server-side only.
