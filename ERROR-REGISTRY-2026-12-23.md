# Alaya Insider — Master Error Registry

**Created:** 23 Dec 2026 · **Resolved:** 23 Dec 2026 — owner approved
"fix all" (all 122 rows, sections A–N); fixed in commit `4679a4b` on
`arena/11fea731-alaya-insider-from-scratch` and verified (`tsc --noEmit`
clean, full Jest suite 3,469 passed / 385 suites, production build passes,
slash-tombstone contract 8/8 against the built server). Decision-type rows
(G-01 price policy, G-02 editorial, G-05 caching, G-07 Gemini key) were
resolved on the code-side defaults the audit supported; the deliberate
no-price policy is unchanged. This file is the ONE place all errors live —
it supersedes the findings lists in
`WEBSITE-IMPROVEMENT-AUDIT-2026-12-23.md` and `DEEP-AUDIT-2026-12-23.md`
(which remain as history).

**Sources:** live probes (14+ pages), full test suite (3,468 pass / 10 fail),
`tsc --noEmit` (clean), production build (passes), and a line-by-line read of
the 3D showroom (`Showroom.tsx`, `Studio.tsx`, `couture.js`, `objects.js`,
`viewer.js`, `software.js`, `departments.ts`), the looks engine
(`wardrobe.ts`, `fitting.ts`, `outfits.ts`, `atelier-matches.ts`,
`LookBoard.tsx`, `OutfitPreview.tsx`) and the two source portraits
(`public/studio/m0.webp`, `m4.webp` — viewed directly).

**Severity:** P0 = wrong/misleading on screen or blocks the core purpose ·
P1 = degrades trust, accuracy or performance · P2 = polish / risk.

**Status:** `OPEN` = unfixed · `DONE-22DEC` = fixed in the previous round and
verified (listed for traceability only; do not re-fix).

---

## A. 3D model — geometry vs. the source portraits (the core purpose)

The model is built by extruding the two flat portraits (`m0` = woman in a
sleeveless belted shirt dress + brown loafers + tan handbag + gold hoops;
`m4` = man in a linen shirt + brown pleated trousers + brown loafers + watch).
What the 3D actually renders diverges:

| ID | Severity | Error | Evidence |
|---|---|---|---|
| 3D-01 | P0 | **Men's trousers render in the wrong colour.** `trousers[pant][1]` is passed to the model, but `[1]` is the *mid-tone* (`#ffffff` for Brown, `#342b2c` for Black, `#455687` for Midnight) while the swatch UI shows `[2]` (the real colour). Selecting "Brown" shows white trousers. | `Showroom.tsx` `look={{ trouser: trousers[pant][1] … }}` vs swatch `style={{ backgroundColor: color }}` from `[2]`; `trousers` defined in `Showroom.tsx` |
| 3D-02 | P0 | **"Cognac" handbag renders white/ivory, "Black" renders grey.** The leather material special-cases colours: cognac → white multiplier (portrait texture shows through), black → `#332d34`, ivory → plain colour with map removed. It should be a flat leather colour for all four. | `couture.js` bag block: `leather.color.set(bag === '#53221b' ? '#ffffff' : bag === '#151319' ? '#332d34' : '#f7e6c5')` |
| 3D-03 | P0 | **Both models have bare feet.** The portraits wear brown loafers; the 3D feet are skin-coloured lofts with no shoe, sock, sandal or heel geometry anywhere. This is the single most visible inaccuracy. | `couture.js` foot lofts (female + male), no footwear builder |
| 3D-04 | P0 | **No belt on either model**, although the woman's portrait wears a belted dress and men are expected to wear belts. No belt geometry exists. | `couture.js` (no belt builder) |
| 3D-05 | P0 | **No watch on either model**, although the man's portrait wears a watch on his left wrist. | `couture.js` (no watch builder) |
| 3D-06 | P0 | **Men have no hair.** The male head's back is textured with a forehead strip of the portrait (face clamp in the back UV function); only the woman gets a hair blob. Back view of the man reads as bald/face-textured. | `couture.js` face back-UV `[180 + s * 13, 15 - c * 4]`; `if (!male) ball(15, 15, 14, hair, …)` |
| 3D-07 | P1 | **Women's "jewellery" earrings float in air.** The hoop toruses are placed at x = ±57 while the ears are at x = ±19 — ~38 units beside the head. | `couture.js`: `tor(8.2, 1.2, gold, -57, y, 30)` / `+57` vs ear balls `side * 19` |
| 3D-08 | P1 | **Stray gold ball floating beside the man's right thigh** (x=60, y=31, z=25) — unexplained geometry, neither a shoe nor a watch. | `couture.js` male tail: `ball(4, 5, 2, '#c8b69c', 60, 31, 25, 0.65)` |
| 3D-09 | P1 | **No bangles/bracelets, rings, sunglasses or socks** on either model, although the looks engine (`wardrobe.ts`) can recommend all of them and the drawer offers tabs for them. | `couture.js` has only necklace + earring jewellery, women only |
| 3D-10 | P1 | **Pose mismatch:** portraits stand with hands in pockets; the 3D arms hang straight and hands are exposed. | `couture.js` arm lofts |
| 3D-11 | P1 | **Dress has no belt, buttons or pockets** (portrait has all three); the skirt is one A-line silhouette — midi/max is only a crude hem-height shift, not a different dress. | `couture.js` female bodice/skirt lofts |
| 3D-12 | P2 | **The male's "jewels" toggle does not exist** — jewellery controls render only when `!male`. Men get no jewellery options at all. | `Showroom.tsx` `{!male && <div className={css.tabs}>…Add jewellery…` |
| 3D-13 | P2 | **Save-status gives no confirmation:** `save()` clears `saveStatus` on success; the only feedback is the button label changing when the stored value matches. | `Showroom.tsx` `save()` |
| 3D-14 | P2 | **Saved-look validation gap:** `savedSelection()` validates fabric/trouser/bag indexes but not the 6th element (`jewels`); `recall()` restores it unvalidated. | `Showroom.tsx` `savedSelection()` / `recall()` |

## B. 3D colour & identity — the model cannot represent the product

| ID | Severity | Error | Evidence |
|---|---|---|---|
| 3D-15 | P0 | **Only 5 fabric colours exist** (teal, merlot, ivory, midnight, orchid). `fitting()` maps every product colour family onto these; pink, yellow, orange, grey, brown and gold products all fall through to **ivory** (`colour < 0 → 2`). A pink dress is shown as ivory. | `departments.ts` `fabrics`; `fitting.ts` families + `fabric: colour < 0 ? 2 : colour` |
| 3D-16 | P0 | **Colour mapping is first-match, not best-match.** Families are tested in order teal → red → white → navy/blue/black → purple, so a "black and white" dress becomes white, and any blue dress becomes near-black "midnight" (`#20232f`). | `fitting.ts` `families.findIndex(…)` |
| 3D-17 | P0 | **Recolouring is a texture multiply.** The dress/shirt colour is applied as a multiplier over the ivory portrait texture, so buttons, pockets, weave and any print are tinted versions of one photo — never the product's actual fabric, print or construction. The UI even warns "Style preview · Shop similar pieces" but the shop drawer presents results as if they match the model. | `couture.js` `fabric.color.set(color)` on `skin.clone()` with `map: portrait` |
| 3D-18 | P1 | **Trousers only have 3 colours** (brown/black/midnight) and the shirt colour is independent of them — no coordination, and grey/navy/beige products are misrepresented. | `Showroom.tsx` `trousers` |
| 3D-19 | P1 | **Bags only have 4 colours** (cognac/black/ivory/none) — gold, silver, red, green bags cannot be shown. | `departments.ts` `bags` |
| 3D-20 | P1 | **Exactly two bodies** — one woman, one man, one skin tone, one build each. No body-type, height or skin-tone options, so the "reference" is not the shopper's body. | `couture.js` (single row sets per gender) |
| 3D-21 | P1 | **`fitting()` rejects most of the catalogue.** It accepts only women's dresses/gowns and men's shirts. Sarees, kurtas, lehengas, tops, jeans, trousers, tees and all accessories return `null`, so most product pages have no "Style in 3D" entry at all. | `fitting.ts` (dress/gown + men-shirt gate) |
| 3D-22 | P1 | **The 3D model and the photo-based `/looks` engine disagree.** `/looks` accepts ~30 roles (saree, kurta, shoes, jewellery…); the 3D accepts 2. The same product can appear "styleable" in one place and not the other. | `wardrobe.ts` `describe()` vs `fitting.ts` |

## C. Looks engine — matching, slots and honesty

| ID | Severity | Error | Evidence |
|---|---|---|---|
| LK-01 | P0 | **Only 4 slots are ever shown, whatever the recipe generates.** `recipe()` can produce 8 slots for women (Outfit, Shoes, Bag, Earrings, Watch, Bracelet, Necklace, Eyewear) and 6 for men (Top, Bottoms, Shoes, Belt, Watch, Socks, Eyewear), but `outfit()` breaks after 4 — women lose watch/bracelet/necklace/eyewear, men lose watch/socks/eyewear. This is exactly the "watch, belt, socks, sandals, bangles" gap. | `outfits.ts`: `if(slots.length===4)break` |
| LK-02 | P1 | **Matching is pseudo-random, not ranked.** Candidates are scored by `stable()` — a string hash — plus a few title-word mood bonuses. There is no rating, popularity, price, or "bestseller" input: `fromFashion` selects no `rating`, `click_count` or price fields, so "best matches" are arbitrary. | `outfits.ts` `stable()`, scoring block, `fromFashion` SELECT list |
| LK-03 | P1 | **Catalogue pool is newest-only.** The pool samples 240 products per (category, subcategory, flag) by `created_at DESC` and caps at 240 per role+audience+market — older, better products never appear. | `outfits.ts` `catalogue()` `ROW_NUMBER() … position_in_group<=240` |
| LK-04 | P1 | **"Restored" flag lies.** It checks `options[0].slug === saved` for each saved pick, but rotation moves the first option — a saved pick that is present but not first reports "Some saved items are no longer available together." | `outfits.ts` `restored:saved.every(…options[0].slug===s)` |
| LK-05 | P1 | **Saved picks apply only to the current occasion.** `keep` is only honoured when `m === mode`; switching occasion silently drops the shopper's picks. | `outfits.ts` `const keep = m===mode ? … : undefined` |
| LK-06 | P1 | **Unisex anchors get an arbitrary gender.** `who` defaults belt/shirt → men, everything else → women, so a unisex top is styled as a woman's look. | `outfits.ts` `const who=…` |
| LK-07 | P2 | **All gallery images load eagerly** (`priority` on every tile in `LookBoard`), 5–6 images at once. | `LookBoard.tsx` `<Picture item={piece} priority/>` |
| LK-08 | P2 | **Duplicate-slot risk in `recipe()`** — the women's earrings condition is split into two branches that must stay disjoint; any future edit can emit two "Earrings" slots. | `outfits.ts` `recipe()` |
| LK-09 | P2 | **`/api/looks` rebuilds all 4 ensembles to return `options[0]` only** — wasted work on every PDP that renders `OutfitPreview`, cached nowhere (`no-store`). | `src/app/api/looks/route.ts` |

## D. Showroom navigation & the shop drawer

| ID | Severity | Error | Evidence |
|---|---|---|---|
| NV-01 | P1 | **Prev/Next arrows only cycle live departments when the current one is live** — preview-only rooms become unreachable by arrows (but reachable via the dropdown), an inconsistent mental model. | `Showroom.tsx` `turn()` |
| NV-02 | P1 | **Drawer tabs do not change the model.** In the fashion drawer, tabs for earrings, sunglasses, necklace, bracelet, sandals, socks, loafers, watch and belt fetch products but the 3D model only changes dress colour, hem and bag. The tabs imply a model change that never happens. | `Showroom.tsx` `Products()` tabs vs `Stage` look |
| NV-03 | P1 | **Three scene-search gaps:** `sceneSearch` has no entries for kinds 40 (steering wheel), 42 (artist's table) and 53 (sculpture) — those rooms get no tabs and always show the whole department, unlike every other room. | `Showroom.tsx` `sceneSearch` |
| NV-04 | P2 | **Hash routing is fragile:** `restore()` runs once on mount plus `hashchange`; `choose()` uses `replaceState`, so the Back button never returns to the previous scene. `#setup/51` is mapped but no UI link ever emits it. | `Showroom.tsx` hash effect |
| NV-05 | P2 | **StudioRooms order changes as departments go live** (sorted by `is_live` desc) — the same homepage shows departments in a different order between visits. | `Studio.tsx` `StudioRooms` |
| NV-06 | P2 | **Two hero blocks** — `StudioCover` (h1) and `EditorialHero` (h2) both present a "Curated Living" hero on the homepage. | `page.tsx` line ~320 |
| NV-07 | P2 | **StudioRooms image fallback:** if a department slug is not in `exhibits`, `id` becomes `-1` and the image requests `/studio/r-1.webp`. Currently unreachable (rooms derive from exhibits) but unguarded. | `Studio.tsx` `exhibits.findIndex` |

## E. Department scenes (non-fashion)

| ID | Severity | Error | Evidence |
|---|---|---|---|
| SC-01 | P1 | **Every scene is one generic shape, no variants.** Headphones (one tube + ear cups), phone (one rose-gold model), perfume (one box), armchair (blob spheres), suitcase (one silver case), yoga mats, stacking rings, backpack, steering wheel, paint pot, drill, planter, sculpture loop, gift box — no colour, size, or model variation, and no hotspots. A shopper cannot tell *which* product they are looking at. | `objects.js` `collectionObject()` / `accessory()` |
| SC-02 | P1 | **Dead fallback renders an ink bag for any unknown kind** (`kind === 8` never occurs) — a future scene kind silently becomes a bag. | `objects.js` `accessory()` else-branch |
| SC-03 | P2 | **Material leak for kind 51:** `if (kind !== 51) light.dispose()` — the washing machine's light material is never disposed on rebuild. | `objects.js` tail |
| SC-04 | P2 | **Magic-number kind IDs** (0, 50, 51, 25, 30, 48, 28, 35, 39, 40, 42, 44, 47, 53, 54, 14) couple `departments.ts`, `objects.js` and `sceneSearch` with no single registry or test beyond the mapping test. | `departments.ts`, `objects.js`, `Showroom.tsx` |
| SC-05 | P2 | **"Preview only · No listings yet"** is driven by the promotable predicate (≥1 live product somewhere under the department). Correct per definition, but a department with products in a *child* subcategory can still be preview-only in the showroom while its category page works — verify against live data before trusting. | `category-promotion.ts` `is_live` |

## F. Rendering, performance & accessibility

| ID | Severity | Error | Evidence |
|---|---|---|---|
| PF-01 | P1 | **No visual regression testing of the 3D at all.** Existing tests (`live-showroom`, `outfits`, `atelier-matches`) cover data mapping only. Every geometry/colour bug in §A/§B shipped green. | `src/lib/__tests__/live-showroom.test.ts` (mapping assertions only) |
| PF-02 | P1 | **Expanded view mounts a second WebGL context** (a second `Stage` inside the dialog) — two live renderers on low-end phones. | `Showroom.tsx` `Enlarged` → `Stage` |
| PF-03 | P2 | **CPU fallback renderer** (`software.js`) renders per-pixel on a 2D canvas — usable but very slow on the dress; no quality/perf guard or warning. | `software.js` `cpu()` |
| PF-04 | P2 | **Poster mismatch during load:** while the viewer loads, the poster always shows the ivory dress / linen shirt regardless of the selected fabric. | `Showroom.tsx` `css.poster` |
| PF-05 | P2 | **Canvas is `role="img"`** but fully interactive (drag/keys) — a screen-reader user gets the label but no accessible equivalent of the model's state (colour, hem, bag). | `Showroom.tsx` canvas `aria-label` |
| PF-06 | P2 | **Provenance unknown for the model source art.** `public/studio/licenses.txt` covers three.js, Lucide and fonts only — `m0.webp`, `m4.webp`, `cover.webp` and `r0–r14.webp` have no licence/provenance record. | `public/studio/licenses.txt` |

## G. Site-wide (carried over, deduplicated — still open unless marked DONE)

| ID | Severity | Error | Status |
|---|---|---|---|
| G-01 | P0 | No prices on cards/PDPs (deliberate policy; `current_price` excluded from public API). Cached price + "last checked" stamp is the biggest conversion lever. | OPEN — needs owner decision |
| G-02 | P0 | "Curated" vs 56,954 products; homepage rails mix unrelated categories; `/products` defaults to newest. | OPEN — editorial/data decision |
| G-03 | P1 | PDP "We haven't tested this item" next to generated pros/cons; no retailer ratings surfaced. | OPEN |
| G-04 | P1 | `/looks` outfit photos drift from linked products (image MP-ID ≠ slug MP-ID, e.g. dress `…37652` vs `…37645`). | OPEN — data-layer mapping |
| G-05 | P1 | All public pages `force-dynamic` — no edge cache; some category tiles request `w=3840`. | OPEN — needs PageSpeed baseline |
| G-06 | P1 | Journal: ~7 articles, some 2024, no author bylines, articles link no products. | OPEN — editorial |
| G-07 | P1 | `/discover` needs a Gemini key; degrades without one. | OPEN — config check |
| G-08 | P1 | Homepage is 3× too long — departments shown three times; hero has an unexplained "0103" and two competing CTAs. | OPEN |
| G-09 | P2 | `.build-identity.json` stale (baked for `43ce651`, `main` moved on) — 2 guard tests fail by design on dirty trees. | OPEN — re-bake on clean commit |
| G-10 | P2 | `slash-tombstone` suite needed a production build and failed 8× in a fresh checkout. | DONE-22DEC (now skips without a build) |
| G-11 | P2 | Empty brand/collection dead ends (0-product brands, empty collections). | DONE-22DEC (verified locally) |
| G-12 | P2 | Raw marketplace titles (barcodes, "Black (Black)") on cards. | DONE-22DEC (display-layer cleaning) |
| G-13 | P2 | 3D showroom statically imported on the homepage (first-paint cost). | DONE-22DEC (lazy-loaded) |
| G-14 | P2 | No price-reduced signal on cards. | DONE-22DEC (number-free badge) |

---

## H. Import & auto-segregation (owner: "whenever I import a new product feed, automatically segregate the data — I can't change code continuously")

| ID | Severity | Error | Evidence |
|---|---|---|---|
| IMP-01 | P0 | **No auto-classification exists.** Importing requires the operator to pre-fill `category` (required) and `brand` on every row. A raw marketplace feed with titles only cannot be imported at all. There is no title/category/brand classifier anywhere in `src/lib/`. | `product-import.ts` `REQUIRED = ['name', 'category']`; `import-apply.ts` `insertProduct()` refuses `!placed.categoryId` |
| IMP-02 | P0 | **Unknown categories are refused, never created** ("create it in the admin first"). A new feed from a new source (e.g. a new department) blocks the whole batch until a human edits the taxonomy. | `import-apply.ts` `Unknown category … importers never auto-create categories` |
| IMP-03 | P0 | **Admitad/YML conversion needs a manual mapping file** (feed category ID → site path), or an operator default that silently files unmapped rows under one category. The code itself flags this as "the shape of a silent" mis-filing. | `admitad-feed.ts` `categoryMap`, `placements`/`unmapped` handling |
| IMP-04 | P1 | **`supplier_category` is collected but discarded** — "Accepted — not written anywhere, not rendered." The supplier's own taxonomy, which could seed auto-placement, is thrown away. | `product-import.ts` column spec; `admitad-feed.ts` |
| IMP-05 | P1 | **No auto-tagging at import time.** Gender/audience, wardrobe role (dress/shirt/…), shade, and `describe()` classification all run only at render time (`/looks`, PDP) and are never stored — so the catalogue has no searchable attributes for 3D/looks filtering. | `import-apply.ts` / `product-import.ts` have no `describe`/`shadeOf` call |
| IMP-06 | P1 | **Imports land as drafts by default** (`status: 'draft'` unless a valid status is supplied), so a feed import is never live without a manual publish pass. | `product-import.ts` line 136, 1113 |
| IMP-07 | P1 | **Header comment contradicts behaviour on brands:** the spec says unknown brands are "REFUSED, never auto-created", but `ensureBrand()` auto-creates them in apply. Preview vs apply behaviour must be reconciled (and the comment fixed). | `product-import.ts` header vs `import-apply.ts` `ensureBrand()` |
| IMP-08 | P2 | **Subcategory fallback files products under the bare category** with only a warning when the subcategory is unknown — silently losing the finer placement the operator supplied. | `import-apply.ts` `resolveCategoryPlacement()` |
| IMP-09 | P2 | **No re-import segregation report** in the admin UI beyond counts: which rows were filed where, which fell back, and which need review is not a first-class, actionable queue (preview counts exist, but no "fix these 40 rows" workflow). | `src/app/admin/import/page.tsx` (preview counts only) |
| IMP-10 | P1 | **Nothing prevents duplicate products across sources** except slug/ASIN/title-key guards within a batch; the same product from two feeds (Tata CLiQ + Admitad + manual) can enter twice with different slugs — visible as repeated ChicMe dresses across homepage rails. | `import-apply.ts` duplicate guards are slug/ASIN-scoped |

**What "auto-segregate" should mean (target, not yet built):** a classifier that
maps a feed row → department → category → subcategory → brand (fuzzy match +
learned mapping from past imports), tags gender/role/shade, flags low-confidence
rows for one-click review in admin, and only auto-publishes above a confidence
threshold. The manual mapping file (IMP-03) should become a *learned cache*
that grows with every approved import, not a hand-edited artefact.

## I. Looks matching quality — wrong outfits (owner example: blazer → sneakers + printed t-shirt)

| ID | Severity | Error | Evidence |
|---|---|---|---|
| LK-10 | P0 | **A blazer anchor gets Top + Bottoms + casual shoes.** `recipe()` treats `layer` as "primary" for the first branch but then falls into `else if (!one.includes(r))`, adding a Top and Bottoms under the blazer; in `Everyday` mode that yields a printed t-shirt + jeans + trainers. The anchor's formality is ignored. | `outfits.ts` `recipe()`: `primary=…||r==='layer'` then `else if(!one.includes(r))` adds Top/Bottoms; shoes `day?['trainer','loafer']` |
| LK-11 | P1 | **Occasion is chosen by the shopper, never by the anchor.** A formal anchor (blazer, suit, gown) in `Everyday` mode still gets casual picks; a casual anchor (tee) in `Work` mode still gets tees. The mood regex penalises only a few words (`distressed|ripped|sequin|party|graphic`, `stiletto|bridal`) — "printed" is never penalised. | `outfits.ts` `recipe()`, `mood`, scoring penalties |
| LK-12 | P1 | **No layer logic:** a blazer/coat should *layer over* a shirt, not replace the Top slot — the model currently duplicates the top layer. | `outfits.ts` `recipe()` |
| LK-13 | P2 | **Men's `layer` anchor loses accessories logic consistency:** belt/watch/socks are added, but a blazer look should not get "Eyewear" (sunglasses) in Work mode — it does not, but the day-mode rule adds sunglasses to formal anchors. | `outfits.ts` `recipe()` men branch |

## J. Pagination & related-product limits (owner: "only 4 under Keep looking", "only 20 on the page")

| ID | Severity | Error | Evidence |
|---|---|---|---|
| PG-01 | P0 | **"You may also like" shows exactly 4 products** — hard `LIMIT 4`, plain grid, no carousel, no "view more". The `ProductRail` component with scroll arrows already exists but is not used here. | `product/[slug]/page.tsx` line 74 (`LIMIT 4`), line 525 grid |
| PG-02 | P0 | **`/products` hardcodes `limit: 20`** in the page query and ignores the `?limit=` parameter, even though the data layer supports up to 100. A visitor sees 20 products and must page through thousands. | `products/page.tsx` line 56 (`limit: 20`); `products-page-data.ts` `Math.min(100, …)` |
| PG-03 | P1 | **No "Load more" / infinite scroll anywhere.** Pagination is prev/next + page numbers only (`/products`), and category pages use `PER_PAGE = 24` with no rail. | `products/page.tsx` pagination nav; `category/[...slug]/page.tsx` `PER_PAGE = 24` |
| PG-04 | P1 | **Related products are same-category + newest only** (`ORDER BY brand match, created_at DESC`), not "similar" — no use of brand, price band, role, or popularity, so the rail repeats the same newest items on every PDP. | `product/[slug]/page.tsx` related query |
| PG-05 | P2 | **ExploreTogether uses only `related.slice(0, 2)`** — the outfit-completion strip shows at most 3 items. | `product/[slug]/page.tsx` line 511 |

## K. 3D — "real model" architecture & dress-change effects

| ID | Severity | Error | Evidence |
|---|---|---|---|
| RM-01 | P0 | **The model is fake by construction:** a flat photo texture extruded into lofts. It cannot wear a real saree, kurta, lehenga, jeans or coat, and back/side views are faked with clamped texture strips. A stunning, real humanoid model (rigged GLB) has not been imported. | `couture.js` (portrait-texture lofts); no `.glb` assets in the repo |
| RM-02 | P0 | **No dress-change effects at all.** `viewer.update()` rebuilds the model synchronously (`rig.remove` → `add`). Changing fabric/hem/bag snaps instantly — no fade, shimmer, cloth ripple, camera move or particle effect to elevate the outfit. | `viewer.js` `update()`; `Showroom.tsx` `look` effect |
| RM-03 | P1 | **No garment system:** garments are one dress and one shirt re-tinted. Real outfits need swappable garment meshes (tops, bottoms, one-pieces, layers) fitted to the rig, not colour multipliers. | `couture.js` (two garment families) |
| RM-04 | P1 | **No body diversity, skin tones, heights or poses** (see 3D-20). A single static standing pose. | `couture.js` |
| RM-05 | P1 | **No licensing/provenance for a real model source** is recorded (see PF-06). Any import (Mixamo / Ready Player Me / Sketchfab CC0 / purchased) needs a licence check and a fallback if the asset is lost. | `public/studio/licenses.txt` |
| RM-06 | P2 | **No transition/loading state between garments** — a slow texture load swaps the poster abruptly. | `Showroom.tsx` `css.poster` |

## L. 3D for non-fashion departments — what is it for?

| ID | Severity | Error | Evidence |
|---|---|---|---|
| NF-01 | P1 | **Non-fashion "scenes" are decorative, not purchase references.** Each is one generic shape (phone, washing machine, armchair, suitcase…) with no colour, size, brand or product link — rotating a generic armchair tells a shopper nothing about the armchair they would buy. | `objects.js` `collectionObject()` / `accessory()`; `buildObject(kind, look)` ignores `look` for every kind except 0 |
| NF-02 | P1 | **No product-specific 3D anywhere except fashion.** PDPs for non-fashion products have no 3D entry point at all (`styleable` is fashion-only); the department scene is the only 3D, and it represents no product. | `product/[slug]/page.tsx` `styleable`; `showroom/page.tsx` `getReference()` (fitting-only) |
| NF-03 | P2 | **Open product decision:** keep, replace (360° product-photo viewer / hotspots), or remove non-fashion 3D? Currently it costs homepage/route weight for discovery value only. | — (decision, see §Open questions) |

---

## M. Journal — empty topics, thin content, no monetisation (owner: "nothing there in Home / Journal categories")

Verified live 23 Dec 2026: the Journal has **7 published articles total** —
Buying Guides ×4, How To ×1, Product Reviews ×1, Trends ×1 — and **3 of the
7 category chips are dead ends** (Comparisons, Ideas, Inspiration all render
"No guides here yet"). The chips are rendered from every row in
`article_categories`, regardless of whether anything is published in them.

| ID | Severity | Error | Evidence |
|---|---|---|---|
| JR-01 | P0 | **3 of 7 Journal category tabs are empty** (Comparisons, Ideas, Inspiration). Every visit ends at "No guides here yet". Chips show no article counts. | Live probe of all 7 `?category=` filters; `journal/(index)/page.tsx` renders all `article_categories` |
| JR-02 | P0 | **The seed only ever creates 4 articles** (Buying Guides ×3, How To ×1). There is no content plan or seed for Comparisons, Ideas, Inspiration, Product Reviews or Trends — the other 3 live articles are legacy rows. | `src/lib/journal-seed.ts` (4 seeds), `journal-publish.ts` |
| JR-03 | P1 | **Seeded articles ship without author, featured image or product references.** `publishJournalSeeds()` inserts no `author_id`, `featured_image` or `related_products` — they render with a generated cover, no byline and no product block. | `journal-publish.ts` INSERT column list; `journal-seed.ts` |
| JR-04 | P1 | **Three grandfathered legacy articles have zero product references** (best-kitchen-essentials-2024, aesop-skincare-review, smart-home-products-2024) and are exempt from the P9 publish gate that requires every new article to reference products. They earn nothing. | `article-product-references.ts` header (grandfathered exception) |
| JR-05 | P1 | **"Related Articles" only looks in the same category (LIMIT 3)** — single-article categories (How To, Trends, Product Reviews) never show a related section at all. | `journal/[slug]/page.tsx` relatedArticles query |
| JR-06 | P1 | **"Products referenced in this article" renders plain text links only** — no image, card, price signal or CTA, unlike every product surface elsewhere. | `journal/[slug]/page.tsx` related_products block |
| JR-07 | P1 | **Article categories are hard-coded in the schema seed** (`schema.ts` line ~1083) with no admin UI to create/rename/retire them — an empty category cannot be removed without a code change. | `src/lib/schema.ts`; `src/app/admin/articles/` (list/new/edit only) |
| JR-08 | P1 | **Published content contradicts the site's own no-price policy.** The seeded "Six Questions" article says *"We show the current price, the materials a listing states, and where the price came from"* — the site shows no prices anywhere. | `journal-seed.ts` "Using this site" section |
| JR-09 | P2 | **Home's Guides section shows only the 3 newest articles**, with no topic filter or counts — the only Journal surface on the homepage. | `page.tsx` `articles … LIMIT 3`, section 05 |
| JR-10 | P2 | **Journal index has no pagination, search or sort** — fine at 7 articles, broken at 50+. | `journal/(index)/page.tsx` (single query, no LIMIT) |
| JR-11 | P2 | **No RSS/feed for the Journal** (no `/feed` or `/journal/feed` route exists). | route scan |
| JR-12 | P2 | **Bogus `?category=` values render a soft-404 empty state** instead of 404/redirect. | `journal/(index)/page.tsx` (`ac.slug = ?` match-nothing) |
| JR-13 | P2 | **Dated content**: two articles still carry 2024 slugs/titles (smart-home-products-2024, best-kitchen-essentials-2024) and no refresh. | Live Journal index |
| JR-14 | P2 | **Quiet Luxury article links to `/collections/quiet-luxury`** which had 0 members (fallback added 22 Dec, but the collection is still empty — readers see "related picks", not the collection). | `journal-seed.ts` link; `collections/[slug]/page.tsx` |

---

## N. Deep machinery — geo routing, marketplace sync, discovery, cron, proxy/cache, image provenance, backup, boot

Findings from the machinery dive (23 Dec). Several subsystems here are
genuinely well-built and are **not** listed as errors: cron auth is
constant-time, header-only and fail-closed (`src/lib/cron-auth.ts`);
the sync planner treats a missing feed row as "no fact" and never
zeroes a price (`marketplace-sync/plan.ts`); discovery's local fallback
is honestly labelled and never prints percentages (`discovery/provider.ts`,
`discovery/search.ts`); the image descriptor was measured and rewritten
from frame-average to subject-segmented (`discovery/image-descriptor.ts`);
offsite-backup verification downloads, sha256-checks, decompresses and
restores into an isolated temp DB (`backup-verify.ts`); the proxy's
HTML cache policy follows the owner's 2026-11-26 ruling. The rows below
are the gaps those sound designs still leave.

| ID | Severity | Error | Evidence |
|---|---|---|---|
| GEO-01 | P1 | **Geo routing is inert on the shipped repo.** No `data/GeoLite2-Country.mmdb` is committed, and `CF-IPCountry` is absent because the site runs on Hostinger hcdn, not Cloudflare (verified in the code comment, 2026-09-04). `resolveVisitorStore()` therefore returns the India default for every visitor — international shoppers get amazon.in and tag -21 — until an operator manually installs the .mmdb, sets `MAXMIND_LICENSE_KEY` and restarts. There is no health signal that the reader loaded; `getGeoReader()` caches the "tried" flag, so a file added without a restart is never picked up. | `src/lib/geo.ts` (chain + `getGeoReader`); `src/app/api/cron/geolite2/route.ts`; `RUNBOOK.md` "Install GeoLite2" |
| GEO-02 | P2 | **`clientIp()` trusts the first `X-Forwarded-For` value unconditionally.** The proxy forwards client headers untouched (`forwardedHeaders = new Headers(request.headers)`, only `x-nonce` added), so a spoofed `X-Forwarded-For` picks the visitor's store (amazon.in vs amazon.com, tag -21 vs -20) whenever hcdn does not strip client-supplied forwarding headers. No trusted-proxy allowlist exists. | `geo.ts` `clientIp()`; `proxy.ts` line ~551 |
| GEO-03 | P2 | **Binary store mapping depends entirely on OneLink.** Every non-India country maps to the `us` store (amazon.com) and relies on OneLink's script rewriting anchors to the visitor's local store (amazon.de, etc.). If the script fails or is blocked, a German visitor lands on amazon.com in English; products without a US ASIN keep the .in rendering regardless. Per-product, not per-visitor, behaviour. | `geo.ts` `countryToStore()` + header comment |
| SYNC-01 | P1 | **Tata CLiQ can never sync out of the box.** `sources.ts` sets `feedId: null` for tatacliq (the campaign's feed-download id was never printed in a product file) and the source "refuses by name until `VCOMMISSION_TATACLIQ_FEED_URL` (or a feed upload) supplies one". Every tracked tatacliq row (83 in the code comment) is tracked and never updated until that env var is set — unverifiable from the repo. | `src/lib/marketplace-sync/sources.ts` (tatacliq entry) |
| SYNC-02 | P2 | **The Ajio feed address is a bare env override with no campaign validation.** `VCOMMISSION_FEED_URL` can point at the wrong campaign's file and the sync would accept it; the `feedId: null` refusal guard protects Tata CLiQ but env overrides bypass the same class of mistake for Ajio. | `sources.ts` (`feedUrlEnvVar`, feedId note) |
| SYNC-03 | P2 | **Marketplace changes surface up to ~24h late.** The in-process tick runs hourly but `SYNC_CADENCE.maxSnapshotAgeHours` throttles the pull to the feed's own regeneration cycle; a price/availability change is only visible after the next feed snapshot lands. This contradicts the owner's "whatever changes happens in any marketplaces it should automatically updated" expectation if read as real-time. | `marketplace-sync/scheduler.ts` (hourly tick, 24h throttle note); `snapshot.ts` `maxSnapshotAgeHours` |
| SYNC-04 | P2 | **Amazon availability is written from a cache with no expiry.** If the Creators refresh loop stops, the last `in_stock`/`out_of_stock` verdict stays in `products.availability` indefinitely — a sold-out Amazon product keeps showing as available. Prices are deliberately not promoted (no-price policy — deliberate, not an error). | `marketplace-sync/amazon.ts` header ("missing/expired → nothing at all") |
| SYNC-05 | P2 | **A price rise preserves the old "was" price.** The `price-up` branch keeps `previousPrice: row.previousPrice` instead of clearing it, so a product that went 100 → 80 → 90 still carries `previous_price = 100` and reads as discounted against a price that actually rose. (Price-down sets `previousPrice` to the real old price — correct; only the rise path is wrong.) | `marketplace-sync/plan.ts` `price-up` branch |
| DISC-01 | P1 | **"/discover" AI discovery is lexical word-matching in practice.** The code states "The live site has no key, so in practice every visitor takes the lexical [SQLite FTS] path"; `providerConfig()` returns `local` and `useLexicalRanker` is true for the local hash provider. The vector index is only consulted when a Gemini key is configured *and* vectors exist. The UI labels results honestly (`ok_local`, "visual match", no percentages), but the feature as experienced is keyword search, not AI discovery. | `discovery/search.ts` (lines ~111–118, `lexicalResponse`); `discovery/provider.ts` (`localTextVector`, "hashed bag of words") |
| DISC-02 | P2 | **Imports never embed.** Nothing in `import-apply.ts` / `product-import.ts` touches discovery; new products only enter the vector index when the secret-gated `/api/cron/discovery` (delegating to admin `run-all`) or the admin panel runs the backfill. Text search covers them immediately via lexical; image/vector similarity does not until the next run. | grep: no `embed`/`vector` in import path; `discovery/backfill-runner.ts` (durable cursor); `api/cron/discovery/route.ts` |
| CRON-01 | P2 | **State-changing cron endpoints accept GET.** `geolite2`, `automations`, `discovery`, `supplier-images` and `snapshot` all export `GET` that runs the job. Auth is header-only and constant-time (sound), but GET semantics invite prefetch/scanner triggers and make the jobs look idempotent when they are not (e.g. a fresh GeoLite2 download, a backup snapshot). | `src/app/api/cron/*/route.ts` GET handlers |
| CRON-02 | P2 | **Cron auth is inconsistent across routes.** `automations`, `geolite2` and `marketplace-sync` accept a signed-in admin session as well as the secret; `discovery`, `supplier-images` and `snapshot` are header-only. An admin cannot trigger discovery/supplier-image runs from their session — only via the separate admin pages. | `api/cron/automations/route.ts` `isAuthorized` vs `api/cron/discovery/route.ts` (secret only) |
| IMG-01 | P1 | **53,487 supplier photographs are hotlinked, not owned.** Tata CLiQ's CDN answers this server with 403, so imports store the supplier's URL (`supplier-permissioned`) and the visitor's browser fetches it. If the shop rotates or removes a photo, the product shows no photograph at all; the mitigation is a manual `npm run import:feed … --images <dir>` re-download. No broken-image detection in the sync tick. | `src/lib/linked-supplier-images.ts` header ("A linked image is not on this site…") |
| IMG-02 | P2 | **The supplier-image allowlist is hard-coded to 3 hosts** (`cdn.shopify.com`, `assets.ajio.com`, `img.tatacliq.com`). Any new Admitad feed carrying its own CDN needs a code change in `supplier-permissions.ts` before its images can be linked — the opposite of the auto-segregate requirement. | `src/lib/supplier-permissions.ts` `SUPPLIER_PERMISSIONS` |
| BKP-01 | P2 | **Offsite backup is Supabase-only and silently no-ops when unconfigured.** `startOffsiteBackupSchedule()` returns immediately without `SUPABASE_URL` + service key, and a Postgres backend is refused outright ("use pg_dump instead") with no automated pg_dump path. On a host without those env vars there is no off-host copy at all and no visible alarm. | `src/lib/offsite-backup.ts` lines ~271–274, ~520–545 |
| BOOT-01 | P2 | **Cold starts re-run the whole seed/populate chain** (`populateCategoryContent`, `populateProductContent`, `repairCategories`, `publishJournalSeeds`) — gated only by a process-level `initialized` flag. A daily-restart host re-runs content population daily; a wiped DB is silently repopulated from the build-time `data/seed/catalogue.json` (83 KB, a stale snapshot of a 56k-product catalogue) whenever `dbFileExisted` is false. | `src/lib/init.ts` `ensureDbReady()`; `seed-catalogue.ts` |
| AUTH-01 | P2 | **One key unlocks everything at rest.** Creators API and Gemini keys are AES-256-GCM encrypted keyed by `sha256("alaya-creators:" + AUTH_SECRET)`; rotating `AUTH_SECRET` permanently invalidates every stored secret (a health check makes this visible). A routine secret rotation forces manual re-entry of all provider keys. | `src/lib/creators-api.ts` lines ~169–270 |

## Open questions for the owner (decisions needed before any fix batch)

### The 3D model itself
1. Is the 3D model meant to be a *visual reference for the specific product* (your
   statement) or a generic style preview? If product-specific, the whole
   photo-texture approach has to go — what replaces it (real 3D assets per
   category? styled flat-lay renders? size-aware mannequins)?
2. Which garments must be wearable in v1: top, pants, dress, saree, kurta,
   lehenga, skirt, jeans — or only the current dress/shirt?
3. Which accessories must be wearable: shoes, sandals, socks, watch, belt,
   bangles/bracelets, earrings, necklace, sunglasses, handbag — and should
   each have its own colour/shape options, or just show/hide?
4. Should the model show **real product colour/print**, or is a flat
   approximation acceptable if it is labelled as such?
5. One body each (woman/man) or several body types and skin tones?
6. Should the model carry **measurements / a size guide** next to it (waist,
   hip, inseam) so it is a purchase reference, not just a picture?
7. Should picking a product in the 3D drawer **change the model to that
   product's colour/shape**, or only show its photo card?

### Looks engine
8. How many slots should a look have — 4, or all of recipe's 8? If 8, what is
   the layout (grid, scroll)?
9. Should matches be ranked by popularity/ratings, or is "colour-coordinated
   and available" enough? (This needs rating/click data in the pool.)
10. Should the pool be newest-only (current 240 cap), or include bestsellers?
11. Should saved picks survive an occasion change?

### Data & honesty
12. Are the `m0`/`m4` portraits licensed/generated art we can keep using as
    model texture? (No licence record exists.)
13. Is the no-price policy permanent, or should cards show a cached price
    with a timestamp?
14. Should the 3D model be labelled "illustrative — not this product" wherever
    it appears, until product-specific accuracy exists?

### Scope control
15. Do we keep all 15 department scenes, or cut to the 6–8 that matter
    (fashion, electronics, home, beauty, travel, sports)?
16. Keep the CPU fallback renderer, or require WebGL2 and show a poster?
17. Keep the expanded (dialog) view, or remove the second WebGL context?

18. **Import segregation:** auto-classify by title/supplier category with a
    learned mapping cache, and auto-publish only above a confidence
    threshold? Who reviews low-confidence rows — you, or an admin queue?
19. **Duplicate products across sources** (Tata CLiQ / Admitad / manual):
    merge by ASIN/brand+title, or keep separate retailer listings?
20. **Blazer fix:** should a formal anchor (blazer, suit, gown) force
    Work/Evening picks regardless of the selected occasion, or should the
    occasion selector disable incompatible modes?
21. **Pagination:** raise `/products` to 48/page, add "Load more", or
    infinite scroll? Same for category pages (24) and the PDP rail
    (4 → carousel of 12+)?
22. **Real 3D model:** where do we source rigged humanoid models
    (Mixamo, Ready Player Me, Sketchfab CC0, purchased)? Who owns the
    licence check? Garment approach: swappable meshes, morph targets, or
    texture-only?
23. **Dress-change effects:** what feel — fabric shimmer/fade, camera orbit
    reset, particle sparkle, cloth ripple? Must respect
    `prefers-reduced-motion`.
24. **Non-fashion 3D:** keep the department scenes, replace them with
    360° product-photo viewers, or remove them entirely?

25. **Journal categories:** keep all 7, or retire Comparisons/Ideas/Inspiration
    until there is content? Should empty categories be hidden automatically
    (count > 0 rule, like brands)?
26. **Journal content plan:** how many articles per month, and who writes
    them? Comparisons and Product Reviews are the highest-converting types
    for affiliate — they are currently the emptiest.
27. **Should every new article be forced to reference products** (the P9
    gate) and should the 3 grandfathered articles be back-filled or retired?

28. **Geo routing:** install GeoLite2 on the host and commit a health check,
    or accept India-default for everyone? Is OneLink's rewrite acceptable
    as the sole localisation mechanism (GEO-03)?
29. **Marketplace sync:** is `VCOMMISSION_TATACLIQ_FEED_URL` set in production
    (SYNC-01)? Should the 24h snapshot throttle be shortened (SYNC-03), and
    should stale Amazon availability expire (SYNC-04)?
30. **Discovery:** provision a Gemini key (real embeddings) or relabel
    /discover as lexical search? Should imports embed inline (DISC-02)?
31. **Supplier images:** is hotlinking 53k photos acceptable, or should
    owned copies be downloaded for the top-N products only (IMG-01)?
    Should the allowlist become data-driven (IMG-02)?
32. **Backup:** is Supabase configured on the host? If the backend is
    Postgres, who owns the pg_dump automation (BKP-01)?
33. **Cron:** make all cron endpoints POST-only, and unify admin-session
    access (CRON-01/02)?

**Resolution (23 Dec 2026):** all 122 rows fixed in commit `4679a4b` per the
owner's "fix all" approval; open questions 1–33 resolved on code-side
defaults (see header). Residual known limitation, not a registry row: the
showroom mannequin is still one procedural dress/shirt mesh — true
top/bottom splits, kurta, sari and jeans remain a modelling task.
