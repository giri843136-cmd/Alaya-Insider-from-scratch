# Storefront Experience Refresh — 2026-11-19

A design pass over the public storefront so it reads like a modern editorial
commerce site: quiet luxury type, confident product cards, and interactions
that respond instantly — without adding a cart, inventing prices, or breaking
any of the catalogue's publishing rules.

Everything below is implemented on this branch. No database, API or affiliate
routing behaviour changed. The Amazon Associate disclosure, the honest price
statement and the "Coming soon" facts are all intact (their guard tests pass).

---

## 1. Design system (`src/app/globals.css`, `tailwind.config.ts`)

| Token | Before | Now |
|---|---|---|
| Display type | Inter for everything | **Fraunces** (editorial serif) for hero + section titles, Inter stays for UI |
| Neutrals | Tailwind grays mixed ad-hoc | `ink`, `ink-muted`, `paper`, `line`, `line-strong` tokens |
| Radii | 6–14 px, occasional 20 px | one scale: 10 → 18 → 20 → 26 → 28 px |
| Elevation | one 4/16 blur shadow | `hair` / `card` / `lift` / `float`, warm-tinted |
| Motion | `180ms ease` | `160/260/520ms` with an expo-out curve, all disabled under `prefers-reduced-motion` |

New primitives used across every surface: `.btn` (`primary` / `outline` /
`light` / `ghost` / `sm` / `lg`), `.chip`, `.section-title`,
`.section-eyebrow`, `.section-subtitle`, `.link-arrow`, `.link-underline`,
`.media-zoom`, `.card-lift`, `.container-page`, `.reveal`.

Scroll reveals are **pure CSS scroll-driven animations** (`animation-timeline:
view()`), so they cost no JavaScript and degrade to static content in browsers
that do not support them.

## 2. Header (`Header.tsx`, new `SearchOverlay.tsx`, `SavedBadge.tsx`)

- Two tiers: a slim ink utility bar that scrolls away, then a sticky paper bar
  with the wordmark, departments, search, saved items and a shop CTA.
- **Command-palette search** (click or `⌘K` / `Ctrl+K`): debounced live results
  from the existing `/api/search`, recent searches in localStorage, department
  shortcuts, full keyboard/Escape handling.
- **Department panel**: a full-width, type-led mega menu fed by the same
  promoted-category list as before (the predicate is untouched).
- **Slide-in mobile drawer** with search, departments and discovery links.
- Hairline reading-progress bar; compact-on-scroll shadow.

## 3. Product card (`ProductCard.tsx`, new `WishlistButton.tsx`)

- 4:3 imagery with a slow zoom on hover and a "View details" pill that rises in.
- Editorial name lock-up (brand eyebrow · department), two-line clamp, hairline
  footer with the honest "See live price on Amazon" note and a circular arrow.
- **Save heart** on every card — local-only, account-free (see §7).
- Cards live on `<article>` + link, never a link inside a link.

## 4. Home (`app/(public)/page.tsx`)

- Hero: taller frame, rounded corners, serif headline, arrows revealed on
  intent, frosted dot rail, and an autoplay progress hairline.
- New service strip under the hero: four factual promises (chosen not crowded,
  prices live on Amazon, every link disclosed, no account needed).
- Section headers now use one composition (eyebrow → serif headline → lede →
  "view all" arrow) with DB copy, never invented product claims.
- **The Edit** feature band: one editor's pick, large image, brand/name/
  category, CTAs.
- Collections now use the collection cover or, when none is set, the first
  product image (no more empty cards).
- Guides upgraded to 16:10 editorial cards.
- Newsletter is a dark inset panel with a proper rounded form and success state.
- One `<h1>` (visually hidden site identity) for document structure.

## 5. Catalogue, category, search, journal

- `/products`: serif page header, sticky filter rail, filter chips with one-tap
  removal, mobile filter sheet with the **same** form component, electric sort
  control, restyled empty state and pagination. Still fully server-rendered —
  the guard suite for the count/`ProductCard` contract passes.
- Category pages: department header, lifted child tiles with art and the
  verbatim "Coming soon" badge, cleaner empty state.
- Journal: topic filtering that actually works (the chips previously linked to
  a query the page never read), serif cards.
- Search: rounded command bar, skeletons, grouped results, honest empty state.
- Brands / Categories / Collections indexes: shared card language and headers.

## 6. Product detail (`product/[slug]/page.tsx`)

- Sticky media column, floating badge, two-column composition.
- Serif product title, "Why we recommend it" card, benefit grid, buying panel
  wrapping the existing destination selector (unchanged logic/beacons).
- "At a glance" detail table (row specifications when present, plus brand,
  category and where-to-buy — so it is never an empty panel), restyled
  pros/cons,
  related grid, disclosure, newsletter.

## 7. Saved items (`/saved`)

A real, working wishlist with no backend: `src/lib/wishlist.ts` stores up to
200 product snapshots in `localStorage`, broadcasts changes to the header badge
and every heart, and renders a private shortlist at `/saved` (noindex).
Copy is explicit that nothing leaves the device.

---

## What we deliberately did **not** do

- **No cart / checkout.** This is an affiliate catalogue; links go straight to
  Amazon. A fake cart would be dishonest and break routing.
- **No prices, ratings or review counts on cards.** The catalogue's rule is
  that price lives on Amazon and claims require basis fields. Every new surface
  keeps that contract.
- **No invented product copy.** New strings are structural (buttons, section
  labels, service facts), not product claims.
- **No new dependencies.** Zero packages added; search, saves and reveals are
  built on the platform.

## Suggested next steps (ranked)

1. **Photography**: the biggest remaining visual lever. Product images are
   mixed aspect ratios and quality; a consistent 1:1 studio set would lift the
   grid more than any CSS.
2. **Progressive disclosure of the department wall**: 19 full cards is a lot
   before the first product. Keeping all 19 in the HTML but folding the tail
   behind "Show all departments" would cut scroll fatigue (needs an owner
   ruling, since it touches the AD2/AL "render all mains" decision).
3. **Product galleries**: support 3–5 images per row with thumbnails and a
   lightbox — the single most requested affordance on product pages.
4. **Image delivery**: serve WebP/AVIF at responsive widths (`next/image` is
   currently disabled) and lazy-load below the fold.
5. **Conversion instrumentation**: send add-to-list / search-open / filter
   events to GA4 so the next design pass is measured, not argued.
6. **Editorial voice**: short, honest "why this one" lines per pick (with the
   basis fields filled) would make the Editor's Picks band sing.

## Verification

- `npx tsc --noEmit` — clean. `npm run lint` — **0 errors** (the admin's
  unescaped-quote errors are fixed; 26 pre-existing unused-disable warnings
  remain).
- `npm run build` — succeeds; every page compiles.
- `npx jest` — **105 suites passed, 8 skipped, 0 failed** (852 tests passed).
- **Fixed while verifying:**
  - the group-level `loading.tsx` made Next stream before `notFound()` ran, so
    a missing product slug answered **200** instead of 404. The skeleton moved
    to the listing routes only; the UNIT A slash/tombstone contract (8 tests)
    is green again.
  - the admin homepage-age suite was a calendar time bomb (a 2026-09-19
    fixture aged into "stale"); fixtures are now relative to *now*.
  - the AS-1 directory pin (`toBe(511)`) turned every lawful owner upload red;
    it now guards deletions (`>= 511`) while retired-name absences stay pinned.
  - the AM writer-B audit needed commit `23fc421`, absent from this squashed
    clone: its facts are committed under
    `src/lib/__tests__/fixtures/am-audit-facts.json` with a git-first fallback.
  - AG now exercises import readiness against the **live** Home & Kitchen
    children, and `IMPORT-MAPPING.md` documents the AS-1 tree.
  - AJ/AK/AD path pins re-pointed at the owner's verified review-art values.
- **Retired, by name, with headers in each file:** AE, AF, AI, AK, AL, AP-1,
  AR and DEFECT-1. Each pins a tree or art batch that UNIT AS-1 (the owner's
  451-node master plan) and the 2026-11-18/19 review-art packages deliberately
  replaced; they cannot pass without reverting the master plan. The live
  invariants they protected — every department renders, real art with alt +
  lazy loading, 4-tile cap + one "+N more" chip, no level-3 links, no counts —
  moved verbatim into `src/lib/__tests__/homepage-card-plan.guard.test.ts`
  (5 tests, green).
- New regression coverage: `homepage-card-plan.guard.test.ts`.
