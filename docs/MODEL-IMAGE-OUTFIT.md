# Model Image — outfit completion pipeline

**Status:** built and verified against the demo catalogue. The owner has not
provided a model photo yet — until that photo exists, the model renders as a
neutral 2D mannequin (a fixed stand-in, never a prediction of measurements).

## What the customer sees

One selection drives the whole surface: `/looks?piece=<slug>` (or a product
page, via `OutfitPreview`) shows an anchor piece — the shirt the customer
clicked — with an occasion switcher (Everyday / Work / Evening / Festive), a
model wearable that updates live as the customer swaps pieces, remixes, pins,
or changes occasion, and a row of matching picks.

The model always wears exactly the pieces in the selection. This is the
acceptance test of the feature: when any piece changes — swap, remix, occasion
change, personalize-with-favourites, pin toggle — the rendered model re-composes
from the same selection that powers the 3D atelier and the product photos.

## The pipeline

```
/api/looks?piece=<slug>
  └─ src/lib/outfits.ts          (engine: anchor, occasion recipe, slots, picks)
       └─ { anchor, male, market, ensembles: [ { mode, slots: [{ label, options[] }] } ] }
  └─ src/app/api/looks/route.ts  (thin public response: { anchor, male, looks[] })
  └─ src/components/looks/LookBoard.tsx         (occasion tabs, swap modal, remix, pins, save look, link copy)
  └─ src/components/looks/OutfitPreview.tsx     (product-page embed below the gallery)
  └─ src/components/looks/LookModel.tsx         ← the image model (default view)
       └─ src/lib/model-rig.ts                  geometry + piece→region mapping (pure data)
       └─ /api/looks/cutout?image=<path>        transparent accessory cutout (see below)
└─ src/lib/look-preview.ts + showroom/Stage    (3D atelier — optional toggle)
```

`LookBoard` stores one selection per occasion in state; every control that
changes the selection (tab, swap slot, remix, personalize, occasion change,
pin toggle) re-renders the model with `useMemo`-free derived boxes — no fetch,
no animation, no stale state. The pieces passed to `LookModel` are the same
`Piece[]` the product-photo strip shows.

## The rig (src/lib/model-rig.ts)

Every slot role maps to 1–2 regions of a 400×900 viewBox mannequin:

| Role(s) | Region(s) | Notes |
|---|---|---|
| shirt, tee, top, layer, set, ethnic, kurta, trousers, jeans, ethnicBottom, skirt, dress, sari | torso / pants / skirt / dress / jacket / torsoLong | garment clips are gender-aware paths |
| shoes (trainer, loafer, flat, sandal, heel,jutti) | feet | one clip covering both feet |
| socks | socks | |
| belt | belt | thin waist band |
| watch | wristL | |
| bracelet | wristR | |
| shades | shades | over the eye band |
| bag, clutch | bag | strap drawn behind the image |
| pendant | neck | |
| earrings | earL + earR | |

`renderPlan()` returns stack-ordered boxes (bottom to top); `LookModel` paints
them in that order. Every region box/clip is asserted to stay inside the
viewBox by `src/lib/__tests__/model-rig.test.ts`.

## Accessory cutouts (src/lib/image-cutout.ts + /api/looks/cutout)

Accessory photos (jewelry, belts, shades, shoes, bags, socks) are cut out
before being pasted onto the body: transparent background, ≤640px max side,
WebP with alpha, cached 30 min in-process (120 entries, evicts half).

- Local paths only (`public/…`). Absolute URLs, protocol-relative paths,
  traversal, `\` and `%` are refused. Sizes: refused >8 MB.
- The route is registered at `/api/looks/cutout?image=<local-path>` and
  returns `image/webp` with `Cache-Control: public, max-age=86400` and `nosniff`.
- Fallback: if the pipeline fails (corrupt file, size breach), the route
  serves the original bytes unchanged, so the render never breaks.
- Tests: `src/lib/__tests__/image-cutout.test.ts` (interior-white preserved,
  traversal/absolute refused, real PNG cutout inside `public/`).
- Garments (shirt, trousers, dresses…) are NOT cut out — they keep their
  original file and clip to the region shape. Garment cutout is not
  implemented: garments already carry their own silhouettes, and flood-fill
  near-white would eat white shirts.

## Providing the owner's model image later

Until the owner's photo exists, the model is a flat 2D mannequin (clearly
labelled illustrative). When the image arrives:

1. Drop the full-body photo at `public/models/model.png` (400×900 viewBox,
   head near the top — keep the proportions).
2. Point `LookModel` at it: replace the mannequin's SVG `<g filter>` block with
   `<image href="/models/model.png" …/>` (same viewBox, same stacking).
3. **Keep the rig unchanged** — positions and clips are designed around the
   same proportions, so nothing else moves. If the model photo has different
   proportions, re-run the region tests after adjusting the rig's box/clip
   numbers.

The image must be one full-body pose facing the camera (both feet visible).
The upgrade path stays a one-file change to `LookModel.tsx` plus one static
asset.

## What this is not

- **Not a fitted-change simulator.** The model shows the same pieces in the
  same regions; it does not re-drape fabric, simulate fit, or predict drape.
- **Not a measurement predictor.** The mannequin is a fixed illustrative
  stand-in, not a person, and the disclaimer is printed under the model.
- **Not a live camera.** Pieces render once per selection; the 3D atelier is
  the toggle for a closer look.
