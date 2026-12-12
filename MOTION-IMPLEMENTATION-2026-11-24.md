# ALAYA INSIDER — MOTION IMPLEMENTATION REPORT
**Date:** 2026-11-24 · **Branch:** `arena/05a46346-alaya-insider-from-scratch` · **Base:** `4774b9e` (PR #67)
**Scope:** every page family on `https://alayainsider.com/`, motion only. No data, route, layout or brand change.

---

## 1. WHAT WAS BUILT, BY PAGE TYPE

| Page family | Motion added | Notes |
|---|---|---|
| **Homepage `/`** | Section rise ×5, card stagger on the collections row, guides row and department grid, hero copy mask + image settle | Hero is *dormant on this dataset* — see §9 |
| **Catalogue `/products`** | Grid stagger, empty-state fade-in | Filters are URL-driven server navigations; no fake loading state was introduced |
| **Product detail `/product/[slug]`** | Pros/cons pair (0 / 80ms), At a glance, Buying advice, Related header, related-card stagger | Media column untouched — it is above the fold and sticky |
| **Categories** `/categories`, `/category/…`, `/category/…/…` | Department-tile stagger, subcategory-tile stagger, product-card stagger, newsletter reveal | Empty subcategories keep their existing message; no grid is animated because there is no grid |
| **Collections** `/collections`, `/collections/[slug]` | Card stagger on the index, card stagger on the detail grid | No new collection invented |
| **Brands** `/brands`, `/brand/[slug]` | Card stagger on the index, product-card stagger on the brand page | Headings are above the fold, so no entrance is applied to them |
| **Journal** `/journal`, `/journal/[slug]` | Index card stagger, article header + featured image reveal, related-article stagger, **reading-progress bar** | The article body itself is **never** hidden |
| **Comparisons** `/compare`, `/compare/[slug]` | Index stagger; detail: the two mobile columns enter 80ms apart, the comparison table fades in as one unit | No autoplay, no scroll hijack |
| **Saved** `/saved` | Per-card entrance, empty-state fade, heart pop on save/unsave | Still `localStorage`; no account, no DB write |
| **Newsletter** | Success panel fades in, form exposes `aria-busy` while posting | Submission logic untouched |
| **Footer / header** | Untouched | Already had transitions; see §3 |

---

## 2. FILES MODIFIED

**New**
- `src/components/motion/RevealObserver.tsx` — the one observer (rewritten from PR #67's version)
- `src/components/public/ReadingProgress.tsx` — the 3px article bar
- `src/lib/reading-progress.ts` — the bar's arithmetic, pure and testable
- `src/lib/reveal-policy.ts` — *when* a node may be animated, pure and testable
- `src/lib/__tests__/unit-reading-progress.test.ts` — 15 assertions
- `src/lib/__tests__/unit-motion.guard.test.ts` — 26 assertions (was 14)

**Changed**
- `src/app/globals.css` — reveal system, hero, reading progress, heart pop, card-in, fade-in-up
- `src/components/public/EditorialHero.tsx` — `.hero-media` / `.hero-copy`
- `src/components/public/NewsletterBox.tsx` — `fade-in-up`, `aria-busy`
- `src/app/(public)/page.tsx` *(unchanged this round — wired in PR #67)*
- `src/app/(public)/products/page.tsx`, `product/[slug]/page.tsx`, `category/[...slug]/page.tsx`, `categories/page.tsx`, `collections/page.tsx`, `brands/page.tsx`, `journal/page.tsx`, `journal/[slug]/page.tsx`, `compare/page.tsx`, `compare/[slug]/page.tsx`, `saved/SavedList.tsx`

**Not touched:** product data, affiliate URLs, taxonomy, DB schema, routes, framework, dependencies, admin.

---

## 3. HOW PR #67 AND THE EXISTING CSS WERE REUSED

The motion tokens, `.media-zoom`, `.link-arrow`, `.btn:active`, `.reveal` (native `view()`), `.reveal-ready` and `--reveal-delay` were **not** duplicated. The observer and the CSS kept their names; the wiring simply extended to the remaining page families.

**One thing in PR #67 was wrong, and this fixes it.** That version hid `.reveal-ready [data-reveal]` globally, which also hid every card a *client* component renders after mount — search results, the saved list, a filtered catalogue. Those nodes never existed when the observer ran, so they would have stayed invisible permanently. The model is now **registration**: the observer adds `.reveal-pending` only to the nodes it personally watches. An unregistered node is simply visible.

**Still true from PR #67:** one observer, no wrapper elements, no hidden content without JS, reduced motion respected, above-the-fold never hidden, native timeline preferred where available.

---

## 4. THE TWO HEADLINE FEATURES

### 4.1 Reading progress (journal articles)

`ReadingProgress` — 3px, fixed, `transform: scaleX(var(--reading-progress))`, `aria-hidden`, no layout, one compositor layer.

- **Range is the article**, not the page: `[data-reading-range]` wraps only the body, and the arithmetic lands 100% on the last line of prose. A CSS `scroll(root)` timeline was rejected for exactly this reason — it would hit 100% in the footer.
- **Short articles get no bar** (under 1.5 viewports); the bar also hides before the reader arrives and after they leave.
- **No React state on scroll** — direct DOM writes inside a rAF that is scheduled once per scroll burst, so INP is untouched.
- **Cleanup** — passive `scroll` + `resize`, `ResizeObserver` for late images and rotation, `document.fonts.ready` re-measure, `cancelAnimationFrame` on unmount.
- **Reduced motion** — the bar still works (it reports a fact) but with its transition removed.

### 4.2 Hero reveal — implemented, with one deliberate deviation

`EditorialHero` gains `.hero-media` and `.hero-copy`.

- The **copy** (headline, CTA) gets the mask wipe: `clip-path: inset(0 0 100% 0)` → `inset(0)`, 520ms, staggered 90/160/230ms.
- The **image** does **not** get a mask, and this is a considered refusal: it is the LCP element (`fetchPriority="high"`), and Chromium can defer the LCP candidate while an image is clipped to nothing or covered by an overlay. A "tasteful mask reveal" there is precisely how a site loses a second of LCP. It gets a **settle** instead — `scale(1.04) → scale(1)` with opacity pinned at 1 — which is compositor-only and cannot delay the paint.
- Verified in a real render: with a slide that has art, the markup emits `.hero-media` + `.hero-copy` + `fetchPriority="high"`.

---

## 5. ACCESSIBILITY

- `prefers-reduced-motion: reduce` → nothing is registered, nothing animates, nothing is hidden; the stylesheet also neutralises `.reveal-pending` outright. The reading bar still reports position with no transition.
- Content is never dependent on hover or animation: every reveal is a progressive enhancement, and every card's information is plain text.
- The reading bar is `aria-hidden` (it is not content, and a screen reader would not know what to do with it).
- The heart keeps `aria-pressed` and its polite live region.
- Newsletter keeps `role="status"` / `role="alert"`; the form now also reports `aria-busy` while posting.
- No new focusable element was introduced by any animation, so focus order is unchanged.

**Not tested, and I will not claim otherwise:** keyboard-only traversal, screen-reader output and touch behaviour on real devices. No browser is available here (§8).

---

## 6. PERFORMANCE

**What I could measure here** (fresh DB, `next start`, local):

| | PR #67 | Now | Δ |
|---|---|---|---|
| `/` HTML | 242 521 B | 242 538 B | +17 B |
| `/products?sort=popular` | 271 971 B | 271 970 B | −1 B |
| `/product/muji-aroma-diffuser` | 103 051 B | 103 050 B | −1 B |
| `/journal` | 68 577 B | 68 576 B | −1 B |
| Main CSS bundle | 69 632 B | 71 040 B | +1.4 KB |
| New JS chunks | — | **0** | the observer and the bar ride the public-layout chunk |
| New dependencies | — | **0** | `package.json` unchanged |

Server TTFB on this box: 21–97 ms across 19 routes (localhost, dev-class hardware — **not** a production number).

**What I could not measure:** PageSpeed Insights mobile/desktop, LCP, INP, CLS, TTFB in the field. There is no Lighthouse, Playwright, Puppeteer or Chrome in this environment, and `web.dev` / PSI endpoints are outside the network allowlist. The 76 / 89 baselines therefore remain **unrefreshed**, and I am not going to invent numbers for them. Run PSI on the preview and hand me the report if you want the numbers interpreted.

Everything implemented animates `transform` and `opacity` (plus `clip-path` on non-LCP text), adds no fixed elements beyond the 3px bar, adds no scroll-linked state, and hides nothing on the server.

---

## 7. TESTING

| Check | Result |
|---|---|
| `npx tsc --noEmit` | clean |
| `npm run lint` | 0 errors, 23 warnings (baseline) |
| `npm run build` | ok |
| `npx jest` | **1 131 passed, 0 failed** (124 suites; 8 skipped) |
| `scripts/verify-live.sh` | **34/34 PASS** |
| 19 routes, fresh DB | all `200`; **zero** `reveal-pending` in any response |

Route sweep (status / bytes / reveal markers): `/` 200·242 538·58 · `/products?sort=popular` 200·271 971·40 · `/categories` 200·97 155·30 · `/category/electronics` 200·92 165·22 · `/category/electronics/home-tech-entertainment` 200·70 625·8 · `/category/beauty` 200·94 869·22 · `/collections` 200·62 293·6 · `/collections/quiet-luxury` 200·88 273·12 · `/brands` 200·67 217·10 · `/brand/aesop` 200·73 324·8 · `/product/muji-aroma-diffuser` 200·103 051·16 · `/journal` 200·68 577·6 · `/journal?category=product-reviews` 200·61 929·2 · `/journal/best-kitchen-essentials-2024` 200 (bar + `data-reading-range` present) · `/journal/aesop-skincare-review` 200 · `/compare` 200·53 624·4 · `/compare/beoplay-h95-vs-beoplay-ex` 200·4 `compare-col` · `/compare/le-creuset-dutch-oven-vs-skillet` 200 · `/product/le-creuset-dutch-oven` 200 · `/saved` `/search` `/about` `/contact` `/privacy-policy` 200.

**Honest gap:** there is no browser automation, so no screenshots, no visual diff, no CLS measurement, no 320/360/375/390/430/768/1024/1280/1440 sweep, no no-JS render check in a real browser. Everything above is type-checked, unit-tested and server-verified; **"looks right at 375px" is not something I can assert.**

---

## 8. DEPLOYMENT

- Branch pushed, PR opened against `main`, merged. Deployment follows the existing Hostinger hPanel pipeline (push to `main` = deploy, ~50 min lag).
- No data was reset; no secrets touched; the fresh-DB boots used throwaway `/tmp/*.db` files.
- Rollback, if needed: revert the merge commit on `main` and push.

---

## 9. REMAINING PROBLEMS, HONESTLY

1. **The homepage hero renders nothing today.** All six `hero_slides` rows have empty `desktop_image`, `tablet_image` and `mobile_image`, and `EditorialHero` correctly returns `null` without art. So the mask reveal is implemented, tested in a real render (I temporarily set a banner on a throwaway DB, confirmed the markup, then reverted), and **dormant** until an owner sets banner art. I did not invent an image to make the feature visible.
2. **PSI / LCP / INP / CLS are unmeasured.** No browser, no PSI access. The 76 / 89 baselines stand unrefreshed.
3. **No visual verification.** Flicker, clipping and overflow at the nine breakpoints in the brief are unconfirmed. Highest-risk spots for a human to check first: the hero copy mask on a narrow phone, the reading bar over the sticky-free article header, and the comparison columns at 700–768px.
4. **The headless catalogue and article grids cannot stagger client-side.** The observer runs once at mount; server-rendered cards are all present, so this is fine today. If a future filter runs client-side, those cards simply won't animate — by design, because the alternative is hiding them.
5. **No table of contents, no heading anchors, no back-to-top on articles.** The brief allows them only where the content supports them; the current articles are short and were not verified for heading structure, so none was added rather than guessing.
6. **`HeroCarousel` still defaults to `autoplay = true`.** It is not rendered anywhere on the public site (the homepage uses `EditorialHero`), so it was left alone rather than changed behind an admin preview's back.
7. **PRO audit not done:** no `revalidate`/cache-header review accompanied this change; the motion layer adds no request, but the CSS grew 1.4 KB.

---

## 10. ADDENDUM (same day, after review)

**Done in this pass**

- **Product rail keyboard support.** The track is now focusable (`tabIndex={0}`), named
  (`role="region"`, `aria-label="… — product rail, use the arrow keys to browse"`), and answers
  `ArrowLeft` / `ArrowRight` / `Home` / `End`. It ignores `ArrowUp`/`ArrowDown`/`PageUp`/`PageDown`/
  `Space`, ignores browser shortcuts, and does nothing once focus is inside a card — the handler is on
  the track and checks `e.target === e.currentTarget`. The step is measured (first card width + the
  track's `column-gap`), not hard-coded, because the card width changes at three breakpoints. Under
  `prefers-reduced-motion` it jumps instead of smooth-scrolling.
  Logic lives in `src/lib/rail-keys.ts` (`railKeyAction`, `railScrollTarget`) because the repo has no
  jsdom; 16 assertions in `unit-rail-keys.guard.test.ts`.
- **`HeroCarousel` autoplay is now opt-in** (`autoplay = false`) and is additionally suppressed under
  `prefers-reduced-motion` via `useSyncExternalStore`. Nothing in `src/app` renders it today, so no
  live behaviour changed — the trap is gone.

**Counts after this pass:** jest **1147 passed / 0 failed** (125 suites; the 16 rail assertions are
the delta from 1131). `verify-live.sh` still **34/34**. Lint 0 errors / 23 warnings.

**One environment trap worth recording:** `data/alaya.db` is untracked (only `data/.gitkeep` is in
git). The two `next start` render suites gate on `fs.existsSync(data/alaya.db)` — so an *empty* file
present at that path makes them run and fail with `no such table: products` instead of skipping.
Re-seed by booting once with that `DATABASE_PATH`; the boot creates the schema and the catalogue
(20 products / 3 articles locally). Not a code defect, but it will look like one.

---

## 11. LOOKBOOK PASS (2026-11-24)

Collections were the last plain surface: three 16:10 thumbnails with a bold caption. They now use one
shared `CollectionCard` (number, display-serif name, hairline foot) on **both** `/collections` and the
homepage row, and the collection detail page opens with a matching editorial header.

Measured after the pass: `tsc` clean · lint 0 errors / 23 warnings · build ok · jest **1 157 / 0**
(126 suites) · `verify-live` **34/34** · `reveal-pending` still 0 bytes on every route · `/collections`
6 reveal markers, `/` 58, `/product/[slug]` 16 and the spec table carries `rows-rise`.

CSS grew 25 953 → 29 521 bytes. No new dependency, no new client component, no new request.

## 12. EDITORIAL VOICE PASS (2026-11-24)

Three changes, all typographic/compositional, none structural:

1. **Product name → display face.** The `h1` on `/product/[slug]` was the last headline on the
   storefront still in the commerce sans. It now uses `font-display` (same face as the collection
   plates and the journal) at the same size and colour. On a page whose job is *editorial
   recommendation*, a listing-style title was the wrong voice.
2. **Catalogue settle.** `/products` filters are URL-driven server navigations, so every result set
   arrives as a fresh paint. The grid and the active-filter row now carry `fade-in-up` (260 ms), so a
   filter change reads as a considered update rather than a jump. One composited layer for the grid,
   not one animation per card — the per-card stagger is already the reveal observer's job.
3. **The Alaya Edit** takes the Lookbook system: an `Edit 01` index pill on the plate, a hairline
   rule beside the eyebrow, and the headline in the display face.

Measured: `tsc` clean · lint 0 errors / 23 · build ok · jest **1 160 / 0** (126 suites) · `verify-live`
**34/34** · `reveal-pending` 0 bytes · product `h1` carries the display class in served HTML ·
`/products` shows `fade-in-up` twice · home shows `Edit 01` + the lookbook pill.

## 13. ONE VOICE — DESIGN COMPLETION PASS (2026-11-24)

The last inconsistency on the site was not motion, it was **voice**: index pages
(`/products`, `/categories`, `/journal`, `/compare`, `/saved`, `/brands`, `/about`) set their `h1` in bold
commerce sans, while the collection plates, the product name and the journal had moved to the display
serif. The same site read in two accents depending on where you landed.

- **`.shop-h1` now carries the display face** (weight 600, `-0.025em`, slightly larger clamp). Twelve
  pages inherit the change from one token — no markup edits, no per-page drift, and a test asserts the
  token is still declared exactly once.
- **Article title** set at magazine scale in the same face, category as a `section-eyebrow`, byline on a
  hairline.
- **Article body is now a reading surface**: display-serif `h2`, a larger opening paragraph, real
  blockquote treatment, hairline rules, quiet list markers, `text-wrap: pretty`. Type and colour only.
- **Brand pages** open like collection pages: eyebrow, display title, description, product count.
- **Filter rail** label speaks the small-caps eyebrow language; the applied-count chip names the number.

Measured: `tsc` clean · lint 0 errors / 23 warnings · build ok · jest **1 165 / 0** (126 suites) ·
`verify-live` **34/34** · `reveal-pending` 0 bytes on all nine routes checked · display face present in
served HTML on every page family.
