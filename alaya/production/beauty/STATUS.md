# Beauty asset status (2026-11-18, product-first rebuild)

## The framing error that caused the "blog website" rejection

All images through pass 2 were built as **lifestyle portraits**: a woman filled
60–70% of the frame in a bathroom, products small and pale at the edge, a lot of empty
wall. That is magazine editorial, not e-commerce taxonomy imagery. The CSV and the
master prompt fix the opposite ratio, and I was not honouring it:

| Asset | Spec composition | What was being produced |
|---|---|---|
| Category card 1200×900 | 1 hero + 2–4 supporting, hero ≈ half the frame height, centred right, 10% margin, calm bottom-left | person-filled portrait, products small |
| Subcategory thumb 800×800 | 1–4 products filling ~70% of frame, 15% margin, **clean seamless sweep tinted with the accent**, legible at 120 px and after circular crop | bathroom scene with a person as the subject |
| Department banner 2400×800 | products right 55%, left 40% calm | (hero only, no complaint recorded) |

A bathroom set is correct for cards and banners. It is **wrong for thumbnails** — those
take the seamless accent-tinted sweep so the products stay legible at 120 px.

## Rebuilt on the corrected formula (installed)

- `ALY00110` Complexion & Base Makeup thumb — 800×800, 34,480 B. Cluster fills the
  frame on the blush→ivory sweep, ink pump and concealer for silhouette separation, a
  hand resting flat beside the foundation, the woman's cheek and jaw a soft sixth of the
  frame at the top left.
- `ALY00122` Deodorant & Freshness thumb — 800×800, 25,240 B. `human_mode=partial`:
  hands only, no face, four separated products, clean sweep. The cleanest frame produced
  so far and the closest to the target look.
- `ALY00114` Haircare card — 1200×900, 44,286 B. Hero shampoo at ~50% frame height plus
  conditioner, rose treatment tube and ink serum dropper; the woman's hand genuinely
  grips the bottle neck; she stays secondary at ~28% height, one stop soft.

## Socks pass (2026-11-18, owner: "i need socks, it brings more natural feel")

Instruction accepted as standing: socks are a **visible natural detail**, not something satisfied
by cropping feet out. Formula that worked:

- woman seated on a low pale oak stool, feet forward and flat on the pale marble floor, socks in
  frame and in focus; products on the ledge/vanity at ~45% frame height in the right two thirds;
  35mm f/4 so the full figure stays undistorted; her head turned away, one stop softer.
- socks: plain ivory ribbed crew/ankle, cuffs and ribbing readable, every toe covered, worn and
  never posed.
- men get no socks: 00124 and 00133 show dark leather loafers instead. Do not add sock cuffs.

Failure caught at 200% on the first sock attempt: both women rendered **bare-shouldered/topless**
because the prompt named trousers but no top. Modesty lines are now mandatory on every people
frame ("loose ivory cotton shirt, long sleeves, buttoned to the collar, no bare shoulders, no bare
chest, no midriff").

Six cards rebuilt and installed with visible socks: 00103, 00109, 00119, 00124, 00128, 00133.
00110 and 00122 thumbs from the product-first pass remain current.

Weak frames to redo:
- `00114` haircare card — the forearm bars across the left third and she has no socks in frame;
  recompose to match the seated, socks-visible language.
- `00124` fragrance card — products read small and the arm hides behind his back.
- `00103` — a loose black lid on the marble reads as an unconnected object; remove or attach it.
- `00133` — razor handle is implausibly long; shorten.
- `00104` thumb — socks and products now share the frame, but product mass is ~50% not 70%.
- `00105` thumb `r3` — hand is malformed and oversized. Reject, do not install.

## Still non-compliant / still live from earlier passes

Hero `ALY00102` and cards `00103, 00109, 00119, 00124, 00128, 00133`; thumbs
`00104, 00105, 00106, 00107, 00108, 00117, 00120, 00131`. All carry the pass-1/2
breaches: product-only treatment of `person` rows, off-palette walls, or hard/moody light.

## Rejects kept on disk (do not install)

- `ALY00104-r6`, `ALY00110-r5`, `ALY00114-r7`, `ALY00133-r6` — products too small, bare
  shoulder floating at frame edge.
- `ALY00104-r7` — better mass but the face is as sharp as the product; redo.
- `ALY00114-r8` — hand hovering above the bottle instead of gripping it.
- `ALY00103-r6`, `ALY00124-r5`, `ALY00114-r5`, `ALY00119-r5`, `ALY00128-r5` — compliant
  palette but pass-2 portrait framing (person dominant).

## Review sheets

``.cache/beauty/product-led-review.jpg``, `product-led-review2.jpg`,
`product-led-review3.jpg` — the three iterations that fixed the ratio.

## Next

Cards `00103, 00109, 00119, 00124, 00128, 00133` and the remaining 25 thumbs on the
product-first formula, using `alaya/production/prompt_builder.py` so every prompt is
generated from the CSV row rather than written by hand.
