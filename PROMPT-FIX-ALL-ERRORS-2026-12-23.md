# PROMPT FOR CHATGPT — Fix every error in Alaya Insider (audit-driven)

> Copy everything below the line into ChatGPT (with repo access). The error
> list is fully embedded in §7, so the prompt is self-contained; the file
> `ERROR-REGISTRY-2026-12-23.md` in the repo is the source of truth and must
> be kept in sync as work proceeds.

---

You are a senior full-stack engineer working on the **Alaya Insider** website.

- **Repository:** `giri843136-cmd/Alaya-Insider-from-scratch`
- **Working branch:** `arena/11fea731-alaya-insider-from-scratch` (do all work
  here; never switch branches or push to `main`).
- **Live site:** https://alayainsider.com
- **Stack:** Next.js 16.5 (App Router, webpack build), React 19, Tailwind CSS 4,
  SQLite via `better-sqlite3` (Postgres/Supabase migration exists), Three.js
  (3D showroom), Jest (3,468 tests passing at audit time), Node ≥ 22.12.
- **What the site is:** an affiliate product-discovery / editorial storefront
  (India-first, Amazon/Tata CLiQ retailer links). There is no checkout and no
  cart — revenue comes from `/go/[slug]` affiliate redirects.

## 1. Your mission

Fix **every** error in the master error registry, in priority order, without
breaking anything that currently works. The registry is
`ERROR-REGISTRY-2026-12-23.md` in the repo root (63 error rows, IDs
`3D-01…3D-22`, `LK-01…LK-09`, `NV-01…NV-07`, `SC-01…SC-05`, `PF-01…PF-06`,
`G-01…G-14`). The complete list is reproduced in §7 of this prompt. Where the
registry and the code disagree, trust the code and note the discrepancy in your
final report.

## 2. Read first, in this order

1. `ERROR-REGISTRY-2026-12-23.md` — the single source of truth.
2. `WEBSITE-IMPROVEMENT-AUDIT-2026-12-23.md` and `DEEP-AUDIT-2026-12-23.md`
   — background (they are history; the registry supersedes them).
3. The code behind the 3D showroom:
   `src/components/showroom/Showroom.tsx`, `Studio.tsx`, `couture.js`,
   `objects.js`, `viewer.js`, `software.js`, `departments.ts`,
   `ShowroomLazy.tsx`, plus `src/app/(public)/showroom/page.tsx` and
   `src/app/(public)/page.tsx` (homepage wiring).
4. The looks engine: `src/lib/wardrobe.ts`, `src/lib/fitting.ts`,
   `src/lib/outfits.ts`, `src/lib/atelier-matches.ts`,
   `src/components/looks/LookBoard.tsx`, `OutfitPreview.tsx`,
   `src/app/(public)/looks/page.tsx`, `src/app/api/looks/route.ts`,
   `src/app/api/products/route.ts`.
5. The honesty/compliance constraints: `src/lib/public-product.ts`,
   `src/components/public/ProductCard.tsx`, `ProductRail.tsx`,
   `DestinationSelector.tsx`, `src/lib/amazon-price.ts`.
6. The two source portraits used as 3D model texture: `public/studio/m0.webp`
   (woman: sleeveless belted shirt dress, brown loafers, tan handbag, gold
   hoops) and `public/studio/m4.webp` (man: linen shirt, brown pleated
   trousers, brown loafers, watch). View them before changing any geometry.

## 3. Non-negotiable rules

1. **Never invent data.** No invented prices, ratings, reviews, discounts,
   stock, measurements, or "tested by us" claims. `current_price` /
   `previous_price` / `rating` / `review_count` are internal-only fields
   (see `src/lib/public-product.ts`). The only price-adjacent public fact
   allowed is the existing number-free "price reduced at retailer" /
   "Reduced" signal based on recorded prices. **Do not display prices** unless
   the owner explicitly approves it (decision D1, §8).
2. **Honesty labels stay.** The 3D model is illustrative. Anywhere the model
   is shown, keep/strengthen wording that it is not the exact product
   (e.g. "Style preview · Shop similar pieces from the catalogue.",
   "Approximate look. See original for fit and print.").
3. **Do not break contracts.** The repo has guard tests for URL behaviour
   (410 tombstones, trailing slashes), disclosure compliance, catalogue
   preservation, and build identity. Do not weaken or delete a test to make
   it pass; if a test is wrong, stop and report it.
4. **Do not touch admin auth, secrets, or deployment plumbing** except
   where an error ID explicitly requires it (e.g. G-09 identity re-bake, which
   must be done on a clean committed tree only).
5. **One error at a time, verified.** Fix, add/adjust tests, run the checks
   in §6, then move on. Update the registry status for that ID
   (`OPEN → FIXED`, with the commit hash) only after its checks pass.
6. **No dead ends.** Any page that can be empty must offer real escape
   routes (precedent: brand/collection empty states fixed 22 Dec).
7. **Preserve accessibility:** keyboard control of the 3D canvas, aria
   labels, `prefers-reduced-motion`, focus-visible states. Do not regress
   `role="img"` + keyboard handling on the canvas.
8. **Performance budget:** the 3D viewer must stay lazily loaded
   (`ShowroomLazy.tsx`, `next/dynamic`, `ssr: false`, IntersectionObserver
   gate in `Stage`). Do not reintroduce static three.js imports into the
   homepage.
9. **Work only on the named branch.** Commit in small, reviewable commits
   named `fix(<ID>): …`. Do not push to `main`.

## 4. Defaults for open decisions (apply unless the owner answers otherwise)

- **D1 Prices:** keep the no-price policy. Do NOT add price display.
- **D2 3D purpose:** keep the 3D as an *illustrative style preview*, not a
  product-accurate model. Expand accuracy within that model (correct colours,
  add shoes/belt/watch/socks geometry, fix floating jewellery) and label it
  as illustrative everywhere it appears.
- **D3 Bodies:** keep the two existing bodies (one woman, one man) for now.
- **D4 Slots:** remove the 4-slot cap in `outfits.ts` — show **all** recipe
  slots (up to 8), laid out responsively (grid/scroll).
- **D5 Scenes:** keep all 15 department scenes; fix their genericness only
  where an error ID requires it (no new scene kinds).
- **D6 CPU fallback:** keep `software.js` (WebGL2-less browsers), but add a
  poster fallback if rendering fails.
- **D7 Expanded view:** keep the dialog, but only mount the second viewer
  when the dialog is actually opened (already true — verify no double mount).

If you have a chat channel with the owner, ask D1–D7 first. If you are
working autonomously, apply these defaults and list them in your final report
as assumptions.

## 5. Work order (do phases in order; do not skip verification)

### Phase 0 — Baseline (no changes)
Run and record: `npm ci`, `npm test` (expect 3,468 pass; the 2
`committed-identity` failures are known/stale — see G-09), `npx tsc --noEmit`
(clean), `npm run build` (passes). If the baseline is worse than this, stop
and report before changing anything.

### Phase 1 — 3D geometry correctness (3D-01…3D-14)
- Fix the trouser colour index bug (3D-01): pass the swatch's real colour
  (`trousers[pant][2]`), not `[1]`.
- Fix the handbag leather colour mapping (3D-02): flat leather colours for
  cognac/black/ivory, no portrait texture on the bag.
- Add **shoes** (loafers, matching the portraits) to both models (3D-03).
- Add **belt** geometry (women's dress waist + men's trousers) (3D-04).
- Add **watch** geometry to the men's left wrist (3D-05).
- Add **hair** to the male model; stop texturing the back of his head with
  the face (3D-06).
- Move the women's earrings to the ears (x = ±19, not ±57) (3D-07).
- Remove the stray floating gold ball beside the man's thigh (3D-08).
- Add **bangles/bracelet, sunglasses and socks** geometry, toggled from the
  panel (3D-09). Keep the existing women-only jewellery toggle; extend it
  to men if needed, or add a separate men's toggle.
- Add **buttons/pockets** suggestion to the dress (at minimum: belt + button
  line shading via geometry/vertex detail) and make midi vs maxi a real
  hem-length change (3D-11).
- Fix save confirmation feedback (3D-13) and `jewels` validation in
  `savedSelection()` (3D-14). Men get a jewellery control too (3D-12).

### Phase 2 — 3D colour & identity (3D-15…3D-22)
- Expand `fabrics` beyond 5 colours to at least the full palette already
  defined in `wardrobe.ts` `swatches` (black, white, ivory, beige, tan,
  brown, gold, silver, navy, blue, grey, red, wine, pink, green, teal,
  purple, yellow, orange). Make `fitting()` map every colour family to a
  real fabric instead of defaulting unknowns to ivory (3D-15).
- Fix first-match colour mapping: longest/most-specific match wins; black
  must map to black, blue to blue, pink to pink (3D-16).
- Expand trouser colours (3D-18) and bag colours (3D-19) to match the
  palette; add coordination (e.g. shirt/trouser pairing hints) if cheap.
- Extend `fitting()` beyond dresses and men's shirts so tops, tees, jeans,
  trousers, skirts, sarees, kurtas and lehengas get a 3D entry point where
  the model can represent them (3D-21, 3D-22). Where a garment cannot be
  represented honestly (e.g. a saree drape), keep the photo-based
  `/looks` entry and say so — do not fake it.

### Phase 3 — Looks engine (LK-01…LK-09)
- Remove the 4-slot cap; render all recipe slots (LK-01, default D4).
- Add ranking signals that already exist in the DB (e.g. `click_count`,
  `is_featured`, recency) to the pool scoring; remove the pure-hash
  `stable()` pseudo-randomness or demote it to a tie-breaker (LK-02).
- Widen the pool beyond newest-240 (LK-03): include featured/popular
  products, keep a bound to avoid full-table JS classification.
- Fix the `restored` flag to check membership in `options`, not
  `options[0]` (LK-04). Apply saved picks across occasions (LK-05).
- Resolve unisex anchors deterministically from category/subcategory, not
  the belt/shirt heuristic (LK-06).
- Make gallery images lazy except the first tile (LK-07). Guard the
  duplicate-earrings slot (LK-08). Cache `/api/looks` responses briefly or
  only build the requested mode (LK-09).

### Phase 4 — Navigation & drawer (NV-01…NV-07)
- Make Prev/Next cycle **all** rooms consistently, or label the behaviour
  (NV-01).
- Wire drawer tabs to the model where possible (earrings/sandals/socks/
  watch/belt toggles from Phase 1); where a tab cannot change the model,
  label the drawer as "Shop similar pieces" (NV-02).
- Fill `sceneSearch` for kinds 40, 42, 53 (NV-03). Remove the dead
  `#setup/51` mapping or emit it from a real link (NV-04). Stop re-sorting
  `StudioRooms` by `is_live` between visits (NV-05). De-duplicate the
  double hero on the homepage (NV-06). Guard the `r-1.webp` fallback (NV-07).

### Phase 5 — Department scenes (SC-01…SC-05)
- Add at least one variant (colour or size) per scene and clear hotspot/
  label text naming what is being shown (SC-01). Make the unknown-kind
  fallback fail loudly in dev / render nothing in production instead of an
  ink bag (SC-02). Fix the kind-51 material leak (SC-03). Introduce a
  single kind registry shared by `departments.ts`, `objects.js` and
  `sceneSearch` (SC-04). Verify `is_live` semantics against live data and
  fix the "Preview only" copy if it can be wrong (SC-05).

### Phase 6 — Rendering, performance, accessibility (PF-01…PF-06)
- Add screenshot/geometry smoke tests for the 3D (at minimum: trouser
  colour index, bag colours, earring positions, hair presence) so these
  bugs cannot ship green again (PF-01).
- Do not mount a second WebGL context until the expand dialog opens (PF-02).
- Poster fallback on CPU-renderer failure (PF-03). Poster must reflect the
  selected fabric (PF-04). Expose model state (gender, fabric, hem, bag,
  jewellery) to assistive tech (PF-05). Record provenance for
  `m0/m4/cover/r*.webp` in `public/studio/licenses.txt` or flag as unknown
  (PF-06).

### Phase 7 — Site-wide (G-01…G-14)
- G-01 (prices): **do not implement** — owner decision pending (default D1).
- G-02 (curation): implement what is code-only — cap homepage rails to
  hand-picked items, de-dupe near-identical products in rails, make
  `/products` default sort meaningful; the 56,954-count claim and catalogue
  pruning need owner/editorial sign-off, so leave the count and report.
- G-03: label spec-derived pros/cons as "From the manufacturer's specs";
  reserve first-person "Why we recommend it" for editorially reviewed
  items; surface retailer rating/review count (linked, attributed) on the
  PDP where the data exists.
- G-04: fix the `/looks` image/slug MP-ID drift at the data layer (bind the
  image to the exact product row) and add a test asserting image-ID ==
  slug-ID for every look piece.
- G-05: measure first (PageSpeed Insights on `/`, `/products`, one PDP),
  then introduce ISR/caching for homepage and category pages and fix
  oversized `w=3840` card images. Do not cache `/go`, search, or admin.
- G-06: add author + date to journal cards, refresh or retire 2024 posts,
  and add product links to guides (use existing `related_products` support).
- G-07: verify `/discover` degrades gracefully with no key; document the
  key setup in the admin screen if it is missing.
- G-08: cut the homepage to ~8 sections (one department block), remove the
  unexplained "0103" counter, single primary CTA.
- G-09: re-bake `.build-identity.json` **only on a clean, committed tree**
  (the bake script refuses dirty trees by design).
- G-10…G-14: already fixed 22 Dec — verify they still pass; do not redo.

## 6. Verification gates (run before every commit and at the end)

```bash
npm test            # full suite; record pass/fail counts
npx tsc --noEmit    # must be clean
npx eslint <changed files>
npm run build       # production build must pass
```

Plus a local production smoke test:

```bash
DATABASE_PATH=/tmp/smoke.db AUTH_SECRET=<32+ chars> NODE_ENV=production npx next start -p 3100
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3100/            # 200
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3100/products   # 200
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3100/showroom   # 200
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3100/looks      # 200
```

Add Jest tests for every behaviour fix (colour mapping, slot cap removal,
looks ranking, image/slug binding, registry-covered geometry invariants).
A fix without a test is not "fixed" — mark it FIXED-UNTESTED in the
registry and say so in the report.

## 7. Complete error list (all 63 rows — fix every OPEN row)

### A. 3D model geometry
- **3D-01 (P0)** Men's trousers render in the wrong colour: `trousers[pant][1]` (mid-tone) passed to the model, swatch shows `[2]`. Selecting "Brown" shows white trousers. — `Showroom.tsx`
- **3D-02 (P0)** "Cognac" handbag renders white/ivory, "Black" renders grey; bag uses portrait texture, not leather. — `couture.js` bag block
- **3D-03 (P0)** Both models have bare feet; no shoe/sandal/heel geometry. Portraits wear brown loafers. — `couture.js` foot lofts
- **3D-04 (P0)** No belt on either model. — `couture.js`
- **3D-05 (P0)** No watch on either model (man's portrait wears one). — `couture.js`
- **3D-06 (P0)** Men have no hair; back of head textured with a forehead strip. — `couture.js`
- **3D-07 (P1)** Women's jewellery earrings float at x=±57; ears are at x=±19. — `couture.js`
- **3D-08 (P1)** Stray gold ball floating beside the man's right thigh. — `couture.js`
- **3D-09 (P1)** No bangles/bracelets, rings, sunglasses or socks geometry. — `couture.js`
- **3D-10 (P1)** Pose mismatch: portraits have hands in pockets; model arms hang straight. — `couture.js`
- **3D-11 (P1)** Dress has no belt/buttons/pockets; midi vs maxi is only a crude hem shift. — `couture.js`
- **3D-12 (P2)** Men get no jewellery control (toggle renders only when `!male`). — `Showroom.tsx`
- **3D-13 (P2)** Save gives no confirmation feedback. — `Showroom.tsx` `save()`
- **3D-14 (P2)** `savedSelection()` does not validate the 6th element (`jewels`). — `Showroom.tsx`

### B. 3D colour & identity
- **3D-15 (P0)** Only 5 fabric colours; pink/yellow/orange/grey/brown/gold all default to ivory. — `departments.ts`, `fitting.ts`
- **3D-16 (P0)** First-match colour mapping: "black and white" → white; any blue → near-black midnight. — `fitting.ts`
- **3D-17 (P0)** Colour is a texture multiply over one ivory photo — never the product's fabric/print. — `couture.js`
- **3D-18 (P1)** Trousers only 3 colours; shirt colour independent of trousers. — `Showroom.tsx`
- **3D-19 (P1)** Bags only 4 colours. — `departments.ts`
- **3D-20 (P1)** Exactly two bodies (one woman, one man, one skin tone each). — `couture.js`
- **3D-21 (P1)** `fitting()` accepts only women's dresses/gowns and men's shirts; most of the catalogue has no 3D entry. — `fitting.ts`
- **3D-22 (P1)** 3D and `/looks` disagree on what is styleable (~2 roles vs ~30). — `fitting.ts` vs `wardrobe.ts`

### C. Looks engine
- **LK-01 (P0)** Only 4 slots shown; recipe generates up to 8 (women lose watch/bracelet/necklace/eyewear; men lose watch/socks/eyewear). — `outfits.ts` `slots.length===4`
- **LK-02 (P1)** Matching is pseudo-random (`stable()` string hash); no rating/popularity/price input. — `outfits.ts`
- **LK-03 (P1)** Pool is newest-240 only per group; older products never appear. — `outfits.ts` `catalogue()`
- **LK-04 (P1)** `restored` checks `options[0]`, so present-but-rotated picks report as unavailable. — `outfits.ts`
- **LK-05 (P1)** Saved picks apply only to the current occasion. — `outfits.ts` `keep`
- **LK-06 (P1)** Unisex anchors get arbitrary gender (belt/shirt → men, else women). — `outfits.ts`
- **LK-07 (P2)** All look gallery images load eagerly. — `LookBoard.tsx`
- **LK-08 (P2)** Women's earrings slot is built from two branches that must stay disjoint. — `outfits.ts` `recipe()`
- **LK-09 (P2)** `/api/looks` builds all 4 ensembles to return `options[0]` only; `no-store`. — `src/app/api/looks/route.ts`

### D. Navigation & drawer
- **NV-01 (P1)** Prev/Next cycle only live departments when current is live; preview rooms unreachable by arrows. — `Showroom.tsx` `turn()`
- **NV-02 (P1)** Fashion drawer tabs (earrings, sandals, socks, watch, belt…) do not change the 3D model. — `Showroom.tsx` `Products()`
- **NV-03 (P1)** `sceneSearch` missing kinds 40, 42, 53. — `Showroom.tsx`
- **NV-04 (P2)** Hash routing: `replaceState` breaks Back; dead `#setup/51` mapping. — `Showroom.tsx`
- **NV-05 (P2)** `StudioRooms` re-sorted by `is_live` between visits. — `Studio.tsx`
- **NV-06 (P2)** Two hero blocks on the homepage (`StudioCover` + `EditorialHero`). — `page.tsx`
- **NV-07 (P2)** Unguarded `r-1.webp` fallback if a slug is missing from `exhibits`. — `Studio.tsx`

### E. Department scenes
- **SC-01 (P1)** Every scene is one generic shape; no variants or hotspots. — `objects.js`
- **SC-02 (P1)** Unknown kind silently renders an ink bag (`kind === 8` never occurs). — `objects.js` `accessory()`
- **SC-03 (P2)** Kind-51 material leak (`light` never disposed). — `objects.js`
- **SC-04 (P2)** Magic-number kind IDs coupled across 3 files with no registry. — `departments.ts`, `objects.js`, `Showroom.tsx`
- **SC-05 (P2)** "Preview only · No listings yet" semantics need verification against live data. — `category-promotion.ts`

### F. Rendering, performance, accessibility
- **PF-01 (P1)** No visual/geometry regression tests for the 3D — every §A/§B bug shipped green. — tests
- **PF-02 (P1)** Expanded view mounts a second WebGL context. — `Showroom.tsx` `Enlarged`
- **PF-03 (P2)** CPU fallback renderer is per-pixel and very slow. — `software.js`
- **PF-04 (P2)** Loading poster always shows ivory dress / linen shirt regardless of selected fabric. — `Showroom.tsx`
- **PF-05 (P2)** Canvas is `role="img"` but interactive; model state not exposed to assistive tech. — `Showroom.tsx`
- **PF-06 (P2)** No licence/provenance record for `m0/m4/cover/r*.webp`. — `public/studio/licenses.txt`

### G. Site-wide
- **G-01 (P0)** No prices anywhere (deliberate policy). Cached price + "last checked" stamp would be the biggest conversion lever. — **owner decision; do not implement (D1)**
- **G-02 (P0)** "Curated" vs 56,954 products; rails mix unrelated categories; `/products` defaults to newest. — code-only parts only; count/pruning need owner sign-off
- **G-03 (P1)** "We haven't tested this item" next to generated pros/cons; no retailer ratings surfaced. — PDP
- **G-04 (P1)** `/looks` photos drift from linked products (image MP-ID ≠ slug MP-ID). — data layer
- **G-05 (P1)** All public pages `force-dynamic` (no edge cache); some tiles request `w=3840`. — measure first, then ISR
- **G-06 (P1)** Journal: ~7 articles, some 2024, no author bylines, no product links. — editorial
- **G-07 (P1)** `/discover` needs a Gemini key; degrades without one. — config check
- **G-08 (P1)** Homepage 3× too long; departments shown 3 times; unexplained "0103"; two competing CTAs. — `page.tsx`
- **G-09 (P2)** `.build-identity.json` stale (baked for `43ce651`). Re-bake only on a clean committed tree.
- **G-10…G-14 (P2)** Already fixed 22 Dec (slash-tombstone skip, empty brand/collection states, title cleaning, lazy 3D, price-reduced badge). Verify only.

## 8. Open decisions (ask the owner first if you can; otherwise use §4 defaults)

1. D1 — Prices: keep no-price policy, or show cached price + "last checked" stamp?
2. D2 — Is 3D a product-accurate reference or an illustrative preview?
3. D3 — Keep 2 bodies, or add body types / skin tones?
4. D4 — Show all recipe slots (up to 8) or keep 4?
5. D5 — Keep all 15 scenes, or cut to 6–8?
6. D6 — Keep the CPU fallback, or require WebGL2 + poster?
7. D7 — Keep the expanded dialog view?
Plus: which garments/accessories must be wearable in v1 (top, pants, dress,
saree, kurta, lehenga, skirt, jeans, shoes, sandals, socks, watch, belt,
bangles, earrings, necklace, sunglasses, handbag)? And should the model show
measurements / a size guide?

## 9. Deliverable

When finished, produce a report with:
1. One line per error ID: `FIXED` / `FIXED-UNTESTED` / `SKIPPED` + commit hash + test evidence.
2. Final gate results: `npm test`, `tsc`, `eslint`, `npm run build`, smoke test.
3. The updated `ERROR-REGISTRY-2026-12-23.md` with statuses changed.
4. Assumptions made under §4 and every decision still open.
5. A short "what still needs the owner" list (editorial, data, price policy).

Do not declare the work done until every OPEN error is either FIXED with a
passing test or explicitly reported as SKIPPED with a reason.
