# MOTION RESEARCH — what MotionSites.ai actually is, and what Alaya should take from it

**Date:** 2026-11-24 · **Verified against:** `motionsites.ai` (fetched live), the MotionSites backgrounds page, and this repository at `13e88e1`
**Status:** Phase 1 implemented and green. Phases 2–4 are scoped below with the reason each is or isn't taken.

---

## 1. What MotionSites is (verified, not paraphrased)

It is a **prompt-and-preview catalogue**, not a library you `npm install` and not a React component set.

- The homepage is a browsable grid of designs. Each card is a still preview with a title and a category (`E-commerce`, `Fashion`, `Portfolio`, `Travel`, `3D`, `Creative`, `Agency`, …).
- A separate `/backgrounds` section sells animated video backgrounds — most are preview-locked behind `Unlock background` / `Unlimited Access`.
- `/3d-websites`, `/mcp`, `/academy`, `/affiliates` are separate products. **`studio.motionsites.ai` is a paid AI site-builder** (separate subdomain) that generates a whole site — code, images, video — for a subscription.

The workflow the site describes: pick a design → watch the preview → copy its prompt → paste the prompt into your own coding agent. So the deliverable is **a description of a motion**, not a runtime.

**Names I actually saw in the live catalogue** (relevant ones): `Clothes Rail`, `Dress Rail`, `Boutique Rail`, `Runway Look`, `Runway Store`, `Lookbook`, `Workwear Store`, `Outfit Builder`, `Card Tunnel`, `Kids Store`, `Eyewear Store`, `Perfume Studio`, `Lamp Shop`.

**Names in the reference brief that I could not find in the live catalogue:** `Outfit Carousel`, `Shelf Hero`, `Interactive Halo`, `Flower Valley 3D`, `Robot Jellyfish`. They may be retired, renamed (Outfit Builder ≈ Outfit Carousel), or from a different section. **The motion ideas are still usable; the names should not be cited as catalogue entries.**

---

## 2. The finding that decided the implementation

**This repo already had a motion substrate, and nothing was using it.**

`src/app/globals.css` shipped, before this work:

| Already present | Where |
|---|---|
| `--ease-out-expo`, `--dur-fast/base/slow`, `--transition` tokens | tokens block |
| `reveal-rise` keyframes + `animation-timeline: view()` | `.reveal` |
| `.reveal-ready` + `--reveal-delay` (the JS-path reveal) | unused |
| `.media-zoom` hover zoom (900ms expo) | cards, tiles |
| `.link-arrow svg` nudge | section headers |
| `.btn:active { transform: translateY(1px) }` | every button |
| `prefers-reduced-motion` block neutralising all of it | end of file |

And the consumer count was **zero**: `grep -rn "reveal" src --include=*.tsx` returned comments only. The CSS was written, documented, and never wired.

So "add motion everywhere" on this site was never an architecture problem — it was an **activation** problem, plus a handful of genuine gaps. That matters because it let the whole job be done with **no new dependency**, which is the single biggest thing protecting the 76 mobile score.

---

## 3. What was implemented (Phase 1)

**One primitive, no wrappers:**

- `src/components/motion/RevealObserver.tsx` — a client component that renders `null`. It finds `[data-reveal]` elements and toggles `.is-visible` as they enter the viewport.
- `globals.css` — `.reveal-ready [data-reveal] { opacity: 0; transform: translateY(18px); transition: 640ms var(--ease-out-expo) }`, scoped so nothing is hidden unless the observer is alive.
- Stagger via one custom property: `style={{ '--reveal-delay': '120ms' }}`.

**Why an attribute instead of a `<Reveal>` wrapper:** a wrapper puts a `div` between the locked layout's grid containers and their items. That is exactly how `sm:row-span-2` banner bands and `aspect-[16/9]` tiles break. Marking the existing element adds no box, so the layout cannot move.

**Wired surfaces:**

| Surface | Motion | Delay |
|---|---|---|
| Home: Trending rail, handpicked feature, collections, guides, newsletter | section rise + fade | 0 |
| Home: collections row, guides row | per-card stagger | 60ms × i (capped at 5) |
| Home: department grid (`CategoryShowcase`) | per-card stagger | 60ms × i (capped at 7) |
| Category page: subcategory tiles | per-tile stagger | 45ms × i (capped at 7) |
| Category / brand / collection / product-related / search / products grids | `ProductCard` stagger | 50ms × i (capped at 7) |
| Journal index | per-card stagger | 55ms × i |

**The four properties this implementation guarantees, each one tested:**

1. **No JS → nothing hidden.** `reveal-ready` appears in **zero** bytes of server HTML (verified: `grep -o reveal-ready` = 0 on `/`, `/category/beauty`, `/journal`, `/products`).
2. **Above-the-fold never flashes.** The observer marks everything already in view `is-visible` *before* it adds the hiding class — asserted by ordering in the guard suite, because that ordering is the whole property.
3. **Reduced motion is a branch, not a comment.** Checked in JS *and* overridden in CSS for the children (a container-only override would leave cards invisible with a 0.01ms transition that never fires).
4. **Native where possible.** If the browser supports `animation-timeline: view()`, the observer opts out entirely and the compositor runs the animation with no script.

---

## 4. What was deliberately NOT taken, and why

| MotionSites idea | Verdict | Reason |
|---|---|---|
| Full-screen autoplay video hero | **No** | The hero is the LCP element on a 76-mobile site. A video would make the one metric we are trying to fix worse, and the owner's banner art is byte-frozen. |
| Animated video backgrounds (`/backgrounds`) | **No** | Same reason, multiplied by every page. |
| 3D objects (`/3d-websites`) | **No** | GPU cost with no product-discovery benefit; fails the "would a top ecommerce platform ship this" test. |
| Liquid-glass / heavy backdrop-blur | **No** | Expensive to composite; the storefront is a white catalogue. |
| Auto-advancing carousels | **No** | `ProductRail` already gives explicit arrows and native scroll-snap. Autoplay steals control. |
| Scroll hijacking / pinned slide-throughs | **No** | Breaks keyboard use and reading on mobile. |
| Reading-progress bar on guides | **Held** | Cheap to build (CSS `animation-timeline: scroll(root)`), but it is **new visible furniture** on a front end the owner locked. It needs an explicit yes. |
| Hero "mask reveal" | **Held** | Same class of change: it alters how the LCP image paints. The band and hero were left byte-identical on purpose. |
| Mega-menu stagger | **Already there** | `Header` renders the mega menu with its own transitions; no change made. |
| Product gallery crossfade | **Already there** | `ProductCard`'s second-shot layer and `ProductGallery`'s thumb rail already transition. |
| Arrow nudge, hover lift, press feedback | **Already there** | `.link-arrow`, `.media-zoom`, `.btn:active`. |

**Adopting the brief's own restraint rule:** the highest-value line in it is *"make the right elements move at the right moment"*, and the cheapest way to break a shopping site is to animate everything. Six of the eleven sections in the proposed placement map needed no work at all — they already moved.

---

## 5. Timings actually used

| Interaction | Duration | Easing |
|---|---|---|
| Section rise | 640ms | `cubic-bezier(0.16, 1, 0.3, 1)` |
| Card stagger step | 45–60ms | — (delay only) |
| Hover zoom (existing) | 900ms | same curve |
| Hover lift (existing) | 500ms | same curve |
| Button press (existing) | `--dur-base` | same curve |

All of it animates **transform and opacity only** — no width, height, top or left — so no frame triggers layout.

---

## 6. Verification (what was actually run)

- `npx tsc --noEmit` — clean
- `npm run lint` — 0 errors, 23 warnings (baseline)
- `npm run build` — ok
- `npx jest --silent` — **1104 passed, 0 failed**, including 14 new assertions in `unit-motion.guard.test.ts`
- `next start` (fresh DB) — `/` 58 reveal markers, `/category/beauty` 22, `/journal` 6, `/products` 40, and **`reveal-ready` = 0 in every response**
- `scripts/verify-live.sh` — 34/34 PASS

**Not verified, and I will not claim it:** how it *looks*. There is no browser in this environment. The suite proves the mechanism, the ordering, the fallbacks and that content is in the HTML; it cannot prove that a 640ms rise reads well on a phone. That needs your eyes, or a Lighthouse/PSI run on a real device.

---

## 7. Next phases, ranked by value per unit of risk

**Phase 2 — editorial depth (needs one decision from you)**
1. Reading-progress line on `/journal/[slug]` — CSS-only, but it is new furniture.
2. Alaya Edit image mask reveal — touches the locked hero composition.

**Phase 3 — product experience**
3. Gallery crossfade between thumbnails (small state change in `ProductGallery`).
4. Accordion easing on the product detail spec blocks.

**Phase 4 — measurement**
5. PSI run with a key, mobile and desktop, before and after — the only way to know whether any of this cost anything.
6. Real-device sweep for jank on a mid-range Android.

**Phase 5 — the tempting ones, still declined**
7. Animated background video, 3D, glass. If you want one of them, it should be a deliberate brand decision with a measured budget, not a default.

---

## 8. LOOKBOOK PASS (2026-11-24, later the same day)

**What the catalogue actually offers, checked live:** the homepage is still a chip-filtered tile grid —
`All / Sections / Hero / Landing Page / Saas / Portfolio / 3d / Agency / Creative / Ai / Ecommerce /
Dashboard / Travel / Fashion / Interactive / E Commerce / Fintech` — with a `Featured / Popular /
Recent` sort. There is **no keyword search field**, so the useful "keywords" are design *names*:
Record Shelf, Camera Shop, Perfume Studio, Dress Rail, Boutique Rail, Clothes Rail, Lookbook, Virtual
Store, Workwear Store, Print Gallery, Hoodie Columns, Sportswear Store, Eyewear Store, Eyewear
Launch, Outfit Builder, Lamp Shop, Runway Store, Paper Cupboard, Book Library, Print Gallery.

**The one Alaya surface these agreed on:** collections. `/collections` was three plain cards — a 16:10
thumbnail, a 15px bold title, a caption — while every other surface had already moved. The Lookbook /
Boutique Rail grammar is: **number + display-serif name + hairline rule, photograph carries the
plate**.

**What was built (translated, not transplanted):**

- `src/components/public/CollectionCard.tsx` — server-rendered plate: `Collection 01` eyebrow, the
  name in the house display face, two-line description, `N products` + `Explore →` on a hairline
  foot, a solid index pill on the photograph. One shared component now drives **both** `/collections`
  and the homepage row, so they cannot drift apart again.
- **No text over the photograph.** An overlay needs a scrim, a scrim needs contrast discipline, and
  this site's photography is not colour-controlled. The index pill is the only element on the image,
  and it is solid — no `backdrop-filter` anywhere.
- `/collections/[slug]` gained the same editorial header (eyebrow, display title, description, count)
  so a collection reads as one object from row to page.
- Motion is the two free properties: image `scale(1.045)` at 900 ms expo (`--ease-out-expo`), and a
  3px arrow nudge at `--dur-fast`. Plus a real `:focus-visible` ring — the card is a single link.

**Rejected from the same designs:** full-bleed dark hero for the index (the storefront is a white
catalogue and the header is not dark), stacked/overlapping cards (breaks the three-across grid on the
locked layout), scroll-driven horizontal lookbook (scroll hijacking), anything from the `3d`,
`Backgrounds` or `Loader` sections.

**Also shipped in this pass:** `.rows-rise` — the product page's "At a glance" spec rows rise one by
one on the browser's own `view()` timeline, guarded by `@supports` and `prefers-reduced-motion`. Zero
JavaScript, zero hidden state: a browser without the timeline renders the rows as they always were.

**Cost:** `globals.css` 25 953 → 29 521 bytes (+3.5 KB source, no new chunk, no dependency). Jest
1 147 → **1 157** (10 new assertions in `unit-lookbook.guard.test.ts`).
