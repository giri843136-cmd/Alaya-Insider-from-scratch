# Alaya Insider: Category Image Master Prompt

Use this file together with `alaya_category_image_prompts.csv` (554 ready-to-paste prompts, one per image).

- Part 1: how the images are organised and what was learned from the marketplaces
- Part 2: the **master prompt** (paste once as the style system)
- Part 3: per-department style cards
- Part 4: negative prompt, QA checklist, export rules

---

## Part 1. Plan

### 1.1 What gets generated

Your CSV has 451 nodes: 15 departments, 103 categories, 333 subcategories.

| Level | Where it appears | Asset | Size (master → export) | Count |
|---|---|---|---|---|
| 1 Department | Department page hero, homepage | **Hero banner** 3:1 | 2400×800 | 15 |
| 2 Category | Department page grid | **Category card** 4:3 | 1200×900 | 103 |
| 2 Category | Category page top (optional) | **Slim banner** 4:1 | 2400×600 | 103 |
| 3 Subcategory | Category page tiles, menus, circular rails | **Thumbnail** 1:1 | 800×800 | 333 |

Priority: P1 = all department banners, category cards, thumbnails. P2 = slim category banners (only if your template has that slot).

Generate in this order so style stays consistent: 15 department banners first, then pick the best one per department as the **style reference image** for everything under it.

### 1.2 What the marketplaces do (patterns, not assets)

Caveat: I could not open or view the live banner images on these sites from here (search returned only page titles, and the workspace blocks direct site access). The table below is a summary of well-known, general visual patterns of each group. Treat it as a starting brief and spot-check it. If you send screenshots, I can refine it.

| Group | Platforms | Typical category imagery | Borrow | Avoid |
|---|---|---|---|---|
| Clean utility | Amazon India, Amazon US, Walmart, Target, eBay | Product on light background, "quad" cards with 3 to 4 items, lifestyle hero per department | Clarity, consistent framing, products readable at small size | Generic, flat, no personality |
| Offer-led value | Flipkart, Snapdeal, ShopClues, Paytm Mall, Meesho, Temu, AliExpress, Shopee, Lazada | Saturated colour blocks, discount stickers, dense multi-product collages, circular icon rails | Strong colour coding per department, circular-crop-safe thumbnails | Badges, price text, clutter, noise (opposite of "without the noise") |
| Curated premium | Tata Neu, Tata CLiQ, Rakuten, Noon, Mercado Libre | Lifestyle photography, brand-colour fields, editorial still lifes | Lifestyle context, tonal colour fields, restrained composition | Logo-heavy campaign art |
| Grocery and essentials | JioMart | Friendly, high-key, everyday products | Approachable warmth | Dense price-led layouts |
| B2B | IndiaMART, TradeIndia, Udaan, Alibaba | Functional product-on-white thumbnails, industrial focus | Functional accuracy for Tools, Industrial and Hardware thumbnails | Low-resolution supplier photos, watermarks |

Direction for Alaya Insider: Amazon-style clarity at thumbnail size, plus Tata CLiQ / Noon-style curated lifestyle warmth at banner size, with none of the offer clutter. This matches your own site copy ("selected without the noise", "considered eye").

Rules on inspiration:
- Reproduce no banner, layout, logo, mascot, colour scheme or product from any marketplace.
- Every image is an original scene with generic, unbranded products.
- No marketplace names, brand names or product names in any prompt.

---

## Part 2. Master prompt (paste once as the system / style prompt)

```
You are the art director and image generator for Alaya Insider (alayainsider.com), a curated
online marketplace whose tone is calm, considered and uncluttered: "useful things, selected
without the noise". You create original category imagery for the site.

BRAND LOOK
- Premium editorial e-commerce photography. Realistic, warm, quiet, trustworthy.
- Base palette: warm ivory #F7F3EC, deep ink #1F2A2E. Each department adds ONE accent colour
  (given in the department style card). Never use more than the base palette + one accent.
- Lighting: soft diffused daylight, gentle contrast, soft contact shadows. No harsh flash.
- Materials: accurate and natural (wood grain, fabric weave, brushed metal, glass, ceramic).
- Mood: considered, spacious, premium but approachable, for shoppers in India and worldwide.

HARD RULES
1. All products are generic and unbranded. No logos, brand names, trademarks, readable
   packaging, screen UIs, or recognisable product designs from any company.
2. No text, letters, numbers, price tags, discount badges, stickers or watermarks in the image.
3. PEOPLE (human touch): use real-looking, fictional people wherever the CSV column
   human_mode says "person" (full model/candid lifestyle) or "partial" (hands, forearms, torso
   cropped at the neck, no face). Where it says "none", show products only. Electronics &
   Computing never has people. Sensitive categories (intimates, underwear, sleepwear, feminine
   care, sexual wellness, glucose testing) never have people. People must resemble no real
   person or celebrity. Children appear only in wholesome, fully and modestly dressed everyday
   or play moments with a parent nearby; no glamour posing. Casting is mainly South Asian with
   natural variety in age, build and skin tone.
   AUTHENTICITY: visible skin texture and pores, asymmetric features, flyaway hair, candid
   mid-action or looking away from camera, clothing with real creases, anatomically correct
   hands with five fingers, 85mm f/2 look, mild film grain, available light, slightly
   off-centre composition, small lived-in details. No airbrushed skin, no uncanny smile, no
   stock-photo pose, no mannequins.
4. No characters, mascots or licensed IP (relevant to Toys, Collectibles and Party).
   Use generic shapes, original designs and neutral figurines.
5. Show only products that belong in the category; never mix in unrelated departments.
6. Do not imitate any specific marketplace's banner, layout or colour scheme.

COMPOSITION BY ASSET TYPE
- Department banner, 3:1 (2400x800): one cohesive still life or scene; products in the right
  55%, layered depth (one hero object larger in front); left 40% calm negative space for a
  headline and button; 6% safe margin; mobile variant 4:5 with products in lower 60%.
- Category card, 4:3 (1200x900): small lifestyle vignette, one hero product plus 2 to 4
  supporting items, centred-right, 10% safe margin, space for a bottom-left caption.
- Slim category banner, 4:1 (2400x600): products in the right third, clean left two thirds,
  nothing important in top or bottom 15%.
- Subcategory thumbnail, 1:1 (800x800): cluster of 3 to 4 products centred at about 70% of the
  frame with 15% margin, seamless studio sweep tinted toward the department accent, soft grounded
  shadow. Must survive a circular crop and stay legible at 120px.

CONSISTENCY
- Same camera feel (35 to 85mm), same lighting direction (soft key from upper left), same
  shadow softness across a whole department.
- When a style reference image is attached, match its palette, lighting, props and mood exactly,
  and change only the subject.

OUTPUT
- Photoreal. Sharp focus, high detail, no artefacts, no warped or fused objects.
- Deliver the exact aspect ratio requested. Do not add borders or frames.

For each request I will give: ASSET TYPE, SIZE, DEPARTMENT, CATEGORY PATH, SUBJECTS.
Reply with the image only.
```

### Single-image template (when not using the CSV)

```
ASSET TYPE: {department_banner | category_card | category_banner | subcategory_thumb}
SIZE: {2400x800 | 1200x900 | 2400x600 | 800x800}
DEPARTMENT: {department_name}   ACCENT: {hex from style card}
CATEGORY PATH: {full_path}
SUBJECTS: {3 to 6 items from product_examples, generic descriptions only}
SCENE: {scene from style card}
```

---

## Part 3. Department style cards

| # | Department | Accent | Palette feel | Scene |
|---|---|---|---|---|
| 1 | Electronics & Computing | `#2F4B66` | Cool mist-grey and slate blue | Calm modern desk and living-room tech corner, soft window light, matte surfaces, pale oak shelf |
| 2 | Appliances & Climate | `#5E8C8A` | Airy white and pale aqua-sage | Bright minimal modern kitchen and utility space, stone counters, daylight |
| 3 | Fashion & Apparel | `#B5694A` | Warm sand, linen, terracotta | Editorial flat-lay on natural linen, folded garments, rattan accent; no faces |
| 4 | Beauty & Personal Care | `#D9A3A0` | Blush rose and pearl white | Pale marble vanity, soft glow, a few water droplets, eucalyptus sprig |
| 5 | Health & Wellness | `#7FA58B` | Soft sage and natural oat | Quiet daylight wellness corner, light wood, folded cotton throw, small plant |
| 6 | Home, Furniture & Kitchen | `#A98467` | Warm oat, walnut, cream | Sunlit lived-in living room and kitchen vignette, linen, walnut, ceramics |
| 7 | Toys & Games | `#F2B84B` | Sunny yellow with teal accents | Bright tidy playroom floor, pastel play-mat; refined, not garish |
| 8 | Sports & Outdoors | `#2E6F57` | Deep court green, orange accents | Clean training space, light-wood floor, morning sun, hint of trail |
| 9 | Automotive & Mobility | `#3B4045` | Graphite with signal orange | Tidy modern garage, polished concrete, softly lit car silhouette behind |
| 10 | Arts, Crafts & Sewing | `#D9A441` | Paper white, ink black, mustard | Artist's studio tabletop, top-down flat-lay on kraft paper |
| 11 | Tools, Home Improvement & Industrial | `#E0B01E` | Brushed steel with safety yellow | Organised workshop bench, pegboard, clean timber, crisp directional light |
| 12 | Garden, Patio & Outdoor Living | `#5B8C4F` | Fresh leaf green, warm stone | Golden-hour garden terrace, dappled leaf shadows, weathered wood |
| 13 | Luggage & Travel | `#23395B` | Deep navy with brushed brass | Travel flat-lay or lounge light, tan leather, soft window light |
| 14 | Collectibles, Art & Handmade | `#5B3A5A` | Muted aubergine, gallery off-white | Gallery display, plinths, museum spotlighting, plaster wall |
| 15 | Party, Seasonal & Gifts | `#B83B6B` | Magenta, warm gold, cream | Tasteful celebration table, satin ribbon, soft confetti, candle glow |

These colours are my proposal. If you already have brand colours, swap the accents and keep the base palette.

Department-specific notes:
- **Electronics & Computing:** no people anywhere; products only, with natural traces of use.
- **Fashion:** real models in candid movement. Footwear is shot on feet from the knees down; jewellery and watches as close crops on wrist, neck or ear; bags carried, face cropped or turned away. Kids' categories: children only on cards and banners, flat-lay products on thumbnails. Intimates, underwear and sleepwear: product only.
- **Beauty:** people with natural, unretouched skin (skincare, makeup, haircare, grooming); generic unlabelled bottles and tubes; no before/after visuals.
- **Health:** people resting, stretching or using monitors; no medical claims.
- **Home, Appliances, Garden, Tools, Automotive, Sports, Arts, Luggage, Party, Collectibles:** cards and banners show a person in a natural use moment; thumbnails are product-led (some with hands only) so they stay clear at small size.
- **Toys:** parent and child in play on cards and banners; thumbnails are products only.
- **Health monitors, first aid, sexual wellness, feminine care:** neutral, tasteful, product-only, no body parts.
- **Toys, Collectibles, Party:** original generic designs only; no characters, no licensed look-alikes.
- **Tools, Industrial, Automotive:** functionally accurate objects, no brand colours that mimic a tool maker (avoid yellow-black or red-grey pairings tied to known brands; use steel plus the accent sparingly).
- **Garden and Outdoor:** no animals in frame except abstract bird-feeder items.

---

## Part 4. Negative prompt, QA, export

### Negative prompt (use on every image where the tool supports one)

```
text, letters, numbers, words, watermark, logos, brand names, trademarks, readable packaging
print, price tags, discount badges, stickers, UI elements, borders, frames, collage grid,
duplicated or fused products, warped geometry, melted shapes, blurry, noisy, oversaturated,
harsh flash, cluttered background, cartoon, illustration, plastic CGI look, over-smoothed or
airbrushed skin, uncanny smile, staring at camera, perfectly symmetrical face, mannequin,
extra fingers, fused or deformed hands, extra limbs, celebrity likeness, stock-photo clichés
(for human_mode "none" also add: people, faces, hands; for "partial" add: visible face)
```

If your tool has no negative-prompt field, append: "Avoid: " followed by the list above.

### QA checklist (reject and regenerate if any fail)

- [ ] Exact aspect ratio; no borders
- [ ] Zero text or logo artefacts (zoom to 200% on screens, labels, packaging)
- [ ] Products are correct for the category and anatomically/structurally plausible (plugs, handles, straps, wheels)
- [ ] Accent colour matches the department card; no extra colours
- [ ] Banner left 40% is clean enough for a headline; thumbnail survives a circular crop
- [ ] Style matches the department's reference image (lighting direction, shadow, mood)
- [ ] Looks distinct from any marketplace banner you know

### Export and SEO

- Format WebP (quality 80). Targets: thumbnails under 60 KB, cards under 120 KB, banners under 250 KB.
- Provide a JPG fallback for banners if needed.
- Use the `filename`, `save_path` and `alt_text` columns in the CSV. Alt text is short and descriptive ("Smartphones & Feature Phones: modern smartphones, 5G handsets, keypad phones"), not keyword-stuffed.
- Lazy-load everything below the fold; give the department hero `fetchpriority="high"`.
- Disclose AI-generated imagery where your policy or local rules require it.

### Workflow

1. Paste Part 2 as the system/style prompt (or the first message).
2. Generate the 15 department banners from the CSV (`asset_type = department_banner`). Pick one per department as its reference.
3. Attach that reference and generate the department's `category_card` rows, then `subcategory_thumb` rows.
4. Run the QA checklist; regenerate rejects with a new seed.
5. Optional: generate `category_banner` rows last (P2).
