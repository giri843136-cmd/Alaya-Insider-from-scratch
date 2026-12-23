# Alaya Insider — Website Improvement Audit

**Date:** 23 Dec 2026 · **Audited:** https://alayainsider.com (live) + source in this repo (`main` @ 5e34bbf)
**Method:** fetched live homepage (all 5 content chunks), `/products`, a product page
(Marshall Kilburn III), `/category/fashion`, `/journal`, `/about`, `/looks`; read
`page.tsx`, `ProductCard`, `ProductRail`, `DestinationSelector`, header/footer,
`next.config.mjs`, `src/lib/amazon-price.ts`.

> Scores below are my judgement from this inspection, **not** Lighthouse/PageSpeed
> numbers — run those next (see §9). Nothing here about Core Web Vitals is measured.

## Verdict in one paragraph

The site is technically sophisticated and unusually honest — disclosures are everywhere,
no invented reviews/ratings, no fake urgency. But as a shopper-facing storefront it
reads as **an Amazon/Tata CLiQ catalogue dump wearing a premium editorial skin**.
The gap between the promise ("Curated Living, Beautifully Chosen", "Hand-selected by
our editorial team") and the reality (56,954 products, raw marketplace titles,
"Details from the retailer's listing. We haven't tested this item.") is the single
biggest reason it doesn't feel finished. Fix the promise/reality gap and the
no-price problem, and most other fixes fall into place.

| Area | Score /10 | One-line reason |
|---|---|---|
| Design / visual polish | 6 | Nice type, imagery and motion; but cluttered, repetitive, Amazon-like rails |
| Trust & honesty | 5 | Honest, but honesty is delivered as caveats instead of proof |
| Conversion (affiliate clicks) | 3 | No prices, no ratings, weak above-the-fold buy intent |
| Curation credibility | 3 | "Curated" + 56,954 products + random rails contradicts itself |
| Performance | ? | `force-dynamic` everywhere, 3D on homepage, 3840px card images — unmeasured |
| SEO foundations | 6 | Metadata, JSON-LD, sitemap, breadcrumbs present; thin/generic copy hurts |
| Mobile UX | 5 | Search + nav exist, but 15-department walls and very long pages |
| Content (journal) | 4 | Only ~7 articles, several dated 2024, no author bylines |

---

## P0 — Fix first (conversion & trust blockers)

### 1. No prices anywhere — on cards, PDPs, categories, filters
Evidence: live cards show only brand + title + "View details". `ProductCard.tsx` /
`ProductRail.tsx` comments state this is deliberate ("the catalogue carries no live
price"); `enrichProductsWithLivePrice()` in `src/lib/amazon-price.ts` is a no-op, yet
the DB *does* store `current_price`/`previous_price` (used only for a "Reduced" badge).
`/products` even offers min/max price filters that show no price to compare.
**Fix:** show a cached, labelled price: `₹X · last checked [date] at [retailer]` on
cards and PDPs, hide it if the cache is stale (>24h) or unknown. You keep the honesty
(the timestamp *is* the honesty) and gain the one thing shoppers scan for. A shopper
who can't compare prices bounces before ever seeing your affiliate button.

### 2. "We haven't tested this item" on every PDP undermines "Why we recommend it"
Evidence: Marshall PDP says verbatim "Details from the retailer's listing. We haven't
tested this item." then still presents pros/cons and "Why we recommend it" (generated
from specs). `/about` admits the same. Honest, but it reads as *"we're a scraper"*.
**Fix:** (a) label spec-derived pros/cons "From the manufacturer's specs", (b) reserve
"Editor's Pick" / first-person recommendation copy for products a human actually
checked, (c) surface the retailer's own rating/review count (linked, attributed) on
the PDP instead of nothing, (d) add a real reviewer byline + date on those picks.

### 3. "Curated" vs 56,954 random products
Evidence: homepage "Across the catalogue" mixes a Marshall speaker, an air fryer, an
eyeliner, a Ram Darbar wall painting, a baby-spoon set and a school backpack in one
rail; "Trending Picks" is dominated by women's kurtas (incl. a wedding nighty) because
`is_trending` is a flag, not an editorial decision. `/products` header literally says
"56,954 curated products" and defaults to *newest*, not best.
**Fix:** decide what "curated" means in writing (e.g. max 2,000–5,000 reviewed
products, rest hidden behind search). Until then: cap homepage rails to genuinely
hand-picked items, remove lingerie/adult and religious-decor items from general
rails, de-dupe near-identical products (several ChicMe dresses repeat across rails).

### 4. Product titles and URLs are raw marketplace dumps
Evidence: live titles like `Crimsoune Club … (8909125812661)`,
`Tommy Hilfiger … (8909059715106DMP)`, `Miss Claire Artist Pen Eyeliner - Black
(Black)`, URLs ending in `-mp000000028569964`.
**Fix:** a title-cleaning pass at import: strip barcodes/ASINs, de-dupe colour
("Black (Black)"), truncate to ~80 chars, keep the long spec text in the body only.
Short, clean URLs also help SEO and sharing.

### 5. The outfit builder (`/looks`) shows mismatched photos
Evidence: the dress card's image is `MP000000030237652` but links to slug
`…-mp000000030237645`; flats image `…025660659` vs slug `…025660653`; earrings
`…025439870` vs `…025439876` — consistently off by a few IDs (related variants).
**Fix:** bind the image to the *exact* product row being linked, and add a test
asserting image-ID == slug-ID for every look piece. This is the kind of bug that
destroys trust in a "styling" feature.

### 6. Homepage is 3× too long and repeats itself
Evidence: fetched homepage = 5 content chunks. The 15 departments appear **three
times** (hero showcase → "Shop by department" → full subcategory grid for all 15),
then Trending, Popular, The Alaya Edit, journal, newsletter. The first showcase
also sends Toys/Automotive/Arts/Tools/Garden/Collectibles to a `#showroom` anchor
("3D preview →") instead of a category page.
**Fix:** one department block (9–12 departments, max 4 subcats each), one product
rail per theme, 3D showroom as a *single* optional band. Target: ~8 sections,
everything important above ~2 screens.

### 7. Hero has no clear promise
Evidence: "Find your *next favourite.*" with an unexplained "0103" counter and two
competing CTAs ("Explore in 3D" / "Browse products"); a top strip links to
`#showroom/...` anchors (Headphones, Beauty, Travel) rather than shopping pages.
**Fix:** pick one primary audience (e.g. "India-first fashion & home, honestly
picked") and one primary CTA. Delete "0103" or explain it. Make the strip real
category links.

---

## P1 — Important (UX, performance, SEO)

### 8. Every public page is `force-dynamic` / uncacheable
`src/app/(public)/layout.tsx` sets `dynamic = 'force-dynamic'`; the homepage queries
SQLite per request and enriches prices per request. Nothing can be edge-cached.
**Fix:** move nav/chrome to a cached source (or accept staleness for 5 min), use ISR
for homepage/category pages, keep only search/PDP dynamic. Measure with
PageSpeed Insights + WebPageTest before/after.

### 9. Heavy 3D on the homepage, oversized images
`Showroom` (three.js) is statically imported in `page.tsx`. Category tiles render at
`w=3840` (see every `_next/image?…w=3840` in the fetched HTML) — a 300px tile
shipping a 3840px file. Product cards hotlink `img.tatacliq.com` directly, bypassing
the optimiser.
**Fix:** lazy-load the showroom below the fold (only when scrolled into view), add
correct `sizes` to showcase images, proxy/cache supplier images or accept the
trade-off consciously. Re-check `deviceSizes` in `next.config.mjs`.

### 10. Category pages dump unfiltered "newest" products
`/category/fashion` leads with "All Products" = newest fashion items (ChicMe
bodycon sets first) with no editorial intro, no product counts, no "best of"
section. Subcategory descriptions repeat the same template sentence
("selected with a considered eye for design and lasting value") for every department.
**Fix:** each category gets a short human intro, 4–6 hand-picked highlights first,
then the full grid; write unique subcategory copy (thin/duplicate copy is an SEO
liability at this scale).

### 11. Journal is thin and dated
Only ~7 articles; slugs/dates include `smart-home-products-2024` and
`best-kitchen-essentials-2024`; no author bylines on cards; homepage shows 3.
**Fix:** publish regularly (2/week), refresh 2024 posts with current prices/products
or retire them, show author + date + "last updated". Buying guides that link to
specific products (with prices, per #1) are your highest-leverage content.

### 12. Buy panel may be empty for non-Amazon listings
The Marshall (Tata CLiQ) PDP shows "Where to buy: Tata CLiQ" but no check-price
button in the rendered text, while Amazon-linked products get a `DestinationSelector`.
**Fix:** verify and fix — every PDP needs exactly one clear, above-the-fold
"Check today's price" action naming the retailer, plus a sticky mobile buy bar
(`MobileBuyBar` exists — check it renders on all PDPs, not just some).

### 13. Mobile navigation is a 15-department wall
Header has a desktop row + a mobile search row + a department row; mobile menu lists
all 15 departments. Fine for a department store, heavy for a "curated" brand.
**Fix:** group into 5 top-level areas (Women, Men, Home, Beauty, Electronics…)
with subcats inside; keep search persistent. Test at 360px width with slow 4G.

### 14. No people behind the brand
No editor faces, no named authors, no contact address/phone (only forms), social
icons render only if configured (`Footer.tsx` returns `null` when empty — likely
absent live). Premium editorial brands are people.
**Fix:** "Meet the editors" block, author pages, at least one real contact channel,
and social links that actually resolve.

---

## P2 — Polish & hygiene

15. **Duplicate/dead links:** homepage has "More from this edit" + "All editor's picks"
    twice in a row; `PaidLinkTag` renders as stray "(paid link)" text after links.
    Tidy both.
16. **"(paid link)" placement** — keep disclosure, but render as a small badge, not
    orphan text in the link list.
17. **Saved lists are device-only** (localStorage) — fine, but say so in the UI
    ("Your list stays on this device" exists on the tools page — replicate everywhere).
18. **SEO hygiene:** confirm sitemap includes only live product pages, canonicals on
    filtered `/products` variants, and `Product` JSON-LD with price only when a
    cached price exists (#1). Check Search Console for thin-content warnings.
19. **Ads:** AdSense gutter rails are wired (`AdRail`, 1440px breakpoint). Premium
    positioning + display ads in the margins will clash; decide — either go
    affiliate-only and drop rails, or accept the mass-market look everywhere.
20. **Analytics/attribution:** track `/go/[slug]` conversions by destination, not
    just clicks, so you can see which rails/categories actually earn. (WebMCP/AgentTools
    is a nice differentiator — keep, but it isn't a substitute for shopping UX.)

---

## Suggested order of work

**Week 1 (quick wins, high impact):** #1 cached price + timestamps · #4 title
cleaning · #5 looks image mapping · #6 homepage de-duplication · #7 hero rewrite ·
#12 verify buy panel on every PDP · trending-rail editorial QA (#3, partial).

**Month 1:** #2 PDP trust redesign (specs vs editorial labelling, retailer ratings)
· #8 caching/ISR · #9 showroom lazy-load + image sizes · #10 category landings ·
#11 journal refresh cadence · #13 mobile nav grouping.

**Structural (the real fix):** shrink the public catalogue to what you can defend
as curated; build a review/quality queue for new imports; add named authors.
56,954 unreviewed products will always look like a scraper, however good the design.

## What to verify before I change anything

- [ ] Run PageSpeed Insights (mobile + desktop) on `/`, `/products`, one PDP — paste
      LCP/CLS/INP numbers so performance fixes are measured, not guessed.
- [ ] Confirm whether the buy panel renders for Tata CLiQ-only products (#12).
- [ ] Confirm your price policy decision (#1): cached price with timestamp, or stay
      no-price and accept lower conversion?
- [ ] Confirm the niche (#7): fashion-first, or general "curated living"?

Tell me which of these you want implemented (start with Week 1) and I'll do them
on this branch.
