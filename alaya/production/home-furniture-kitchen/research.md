# Home, Furniture & Kitchen — research pass (2026-11-18)

38 P1 assets: 1 banner (ALY00165), 8 category cards (00166, 00171, 00177, 00181,
00187, 00191, 00195, 00199), 29 subcategory thumbs. Every thumb row in the CSV is
`human_mode=none`; every card and the banner are `person`.

**Style card in force.** Accent `#A98467` (clay / warm walnut), base warm ivory `#F7F3EC`
and deep ink `#1F2A2E`. Scene: sunlit, lived-in living room and kitchen vignette — linen,
walnut, ceramics. One accent only, plus natural material tones (oak, walnut, stoneware,
wool, jute).

## What the market does

| Source | Pattern | Borrow | Avoid |
|---|---|---|---|
| IKEA "Warm Minimalism" style guide (2024) | Muted warm neutrals, natural materials, closed storage, clutter-free but welcoming | Closed storage as a styling device; warmth over sterility; one tone of wood per vignette | Bright primary-colour accents, seasonal trend props |
| West Elm lookbook | Sun-dappled rooms, curvilinear forms, layered neutrals, light wood | Layered texture in one tonal family (bouclé + linen + wool); long afternoon shadows | Campaign typography, lifestyle posing |
| Amazon / Flipkart home grids | White-background packshots, quad cards, badges | Clarity at small size only | White packshots, badges, collage grids, price blocks |
| Interior trend reporting 2025 | "Organic modern": sculptural forms, live-edge wood, handmade ceramics with irregular rims, lime-plaster walls, richer walnut | Hand-thrown ceramic rims and speckled glazes; plaster wall texture; sculptural silhouettes | Render-perfect CGI interiors, colour-drenched maximalism |
| Stock interior libraries (e.g. the search result we rejected) | Fully CGI 3D interiors with perfect symmetry and no grain | Nothing | Everything — this is the anti-reference for the whole department |

**Take.** The department's register is *photographed*, not rendered: real rooms with one
honest light source, real material failure (a slumped cushion, a burnt wick, a crease in
the linen, end-grain on a table edge). Tonal, not contrasty. The clay accent lives in
ceramics and wood rather than in paint.

## Anti-reference

The CGI interior: perfectly straight cushions, no dust, no wear, symmetry, ambient-occlusion
glow, a floor with no grain direction. If a frame could be mistaken for a Blender render it
is a reject. Secondary anti-reference: the chalk-white packshot grid, and the "staged open
house" shot with a bowl of lemons as the only personality.

## Real-product construction notes

- **Stoneware / ceramics** — hand-thrown rims that are slightly uneven, speckled glaze with
  visible pooling at the foot, a matte body with one glossy band where the glaze ran.
- **Linen and cotton** — visible slub, a selvedge, an honest fold with shadow; bedding with
  a real slept-in crease rather than a hotel tuck.
- **Wood** — one dominant species per frame (oak for airy, walnut for grounded); visible
  grain running with the form, end-grain showing on table edges, a matte oiled finish rather
  than a lacquered sheen.
- **Cast iron / enamel** — matte seasoned surface with a faint sheen, honest weight, a
  spout or pour lip that is actually functional.
- **Woven** — rattan and wicker with visible warp and weft, no moulded plastic imitation.
- **Candles / diffusers** — a burnt wick, a wax pool with an honest lip, reeds stained at
  the bottom where they have sat in oil.
- **Furniture** — correct joinery: visible leg taper, an apron rail, a real seam at the
  cushion, a shadow gap under the frame. No floating, no scaled-down props.

## Casting

Cards and banner: a South Asian woman in a natural moment — arranging, folding, pouring,
reaching — never posing at camera, never a seated figure parked beside the products. Socks
are visible wherever her feet are in frame and men are not cast in this department (the
owner's note: men read as blog photography). Kids' category ("Little Rooms") keeps the
master brief's rule: a parent nearby, wholesome, fully dressed.

## Two structural decisions for this department

1. **Furniture thumbs cannot sit on a studio sweep.** Twenty-nine thumbs include sofas,
   beds, dining sets and wardrobes; a sofa floating on a sage gradient would look like a
   catalogue cut-out. Those nodes are shot as a *styled room corner* — plaster wall, oak
   floor, one honest light — while decor, tableware, storage and lighting stay on the
   seamless sweep. The split is `ROOM_THUMBS` in `prompt_builder.py`.
2. **The banner is person-led**, per the master brief for this department (`person`), unlike
   Health's still-life banner. One continuous room, woman in the moment, products layered in
   the right 55 %, the left 40 % kept as real empty room for the headline.
