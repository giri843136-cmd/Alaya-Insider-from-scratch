# Beauty & Personal Care — photo brief for real imagery

Use this if the department images are to come from a real shoot or licensed stock. It maps one-to-one onto the taxonomy and the CSV production sheet, so supplied files can be dropped straight into the site pipeline.

## What the site needs

| Asset class | Count | Size | Format | Notes |
| --- | --- | --- | --- | --- |
| Department banner | 1 | 2400 × 800 | WebP | Copy space on the left; products/people right of centre |
| Category cards | 7 | 1200 × 900 (4:3) | WebP | Product group right of centre, quiet left third for overlay |
| Subcategory thumbs | 27 | 800 × 800 (1:1) | WebP | Product must read inside a circular 120 px crop |

Every frame: no readable brand names, logos, prices or text of any kind. Branded packaging must be turned away, blanked or replaced with unbranded props. Alt text and target URLs are in `alaya_category_image_prompts_v2_GOOGLE_FLOW_READY.csv`.

## Art direction in one paragraph

Premium Indian editorial commerce: real locations, available light, tactile materials. Mixed colour temperature (cool window light plus warm interior lamp), open shadows, honest imperfection — water rings, patched paint, uneven grout, a used product surface, one item slightly askew. Never a symmetrical line-up on a seamless backdrop.

## Shot list by category

1. **Skincare** — bedroom dressing table, oak top, gauzy curtain, morning window light. Cleansing oil, balm jar open and used, serum with a drip on the pipette, ceramic pump bottle. One cotton pad, a faint balm smear.
2. **Makeup** — dressing room with brass-framed mirror, white marble slab, dusty rose-grey plaster. Foundation with a real liquid line, concealer, powder compact with fingerprint texture, blush, one open lipstick, mascara. Three uneven foundation swatches on the marble.
3. **Haircare** — bathroom shelf under a window, fluted glass, cool grey microcement. Shampoo, conditioner, mask jar with lid resting askew, hair oil. Water beads, a faint lather ring.
4. **Body Care & Bath** — actual family bathroom, pale blue-grey tile, chipped concrete ledge, brass tap, steam. Soap bar with collapsing lather, amber body-wash bottle with a drip, body butter jar.
5. **Fragrance** — dark corner, aged brass tray on walnut, one warm lamp, deep shadow. Faceted perfume bottle, discovery vial, travel spray, oil jar with stopper off. One real reflection on brass.
6. **Beauty Tools** — sandy adobe niche or pale wood drawer, hard directional sun or one lamp. Brushes fanned in a ceramic cup, sponge, lash curler, jade roller. Visible bristle and sponge texture, a little powder dust.
7. **Daily Grooming** — terracotta-tiled bathroom, walnut console, afternoon light, linen towel edge. Razor in a stone dish, shaving brush, beard oil, toothpaste-style tube, toothbrush, soap jar.

## Subcategory coverage

Each of the 27 subcategories needs one 800 × 800 frame of its own hero product family. Preferred mix: roughly half product-only, a third with hands genuinely using the product, and a few wider context frames. For any frame with a woman or girl, both feet must be in socks if feet are visible; where socks would contradict the action (shaving, showering), crop the feet out of frame.

## If files are supplied

Drop originals into `public/images/source/beauty/` using the CSV filename stem, then run:

```
python alaya/production/ingest_photo.py --source public/images/source/beauty --out public/images/categories/beauty
```

The script crops to the required aspect with a centre-weighted safe crop, renders WebP at the specified size and quality budget, and reports the actual dimensions, byte size and SHA-256 for the approval ledger.
