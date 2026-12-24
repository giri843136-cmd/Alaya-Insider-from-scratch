# Model Image — outfit completion pipeline

**Status:** live with the owner's model photo. The female casual photo
(public/models/casual.webp, 800×1200, 2:3) is wired in as the model the
try-on renders behind every worn piece. The male path keeps the illustrated
SVG mannequin — no male-model photo has been provided, and the UI never
pretends a female silhouette is a man's body.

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
       ├─ female  → src/lib/photo-rig.ts        geometry + piece→region mapping (800×1200 photo)
       └─ male    → src/lib/model-rig.ts        illustrated-mannequin rig (400×900, gender-aware)
       └─ /api/looks/cutout?image=<path>        transparent accessory cutout (see below)
└─ src/lib/look-preview.ts + showroom/Stage    (3D atelier — optional toggle)
```

The LookBoard stores one selection per occasion in state; every control that
changes the selection (tab, swap slot, remix, personalize, occasion change,
pin toggle) re-renders the model with derived boxes — no fetch, no animation,
no stale state. The pieces passed to `LookModel` are the same `Piece[]` the
product-photo strip shows.

## The rigs

Two coordinate systems, sharing one shape: every slot role maps to 1–2
regions, every region carries a clip shape and a placement box, and
`buildRenderPlan()` sorts stack-ordered boxes for the renderer to paint.

### Photographic rig (src/lib/photo-rig.ts)

`public/models/casual.webp` (owner's photo, 800×1200, 2:3) — the model is a young woman in a white tee and denim, feet near the bottom edge. Regions in photo coordinates:

| Role(s) | Region(s) | Notes |
|---|---|---|
| shirt, tee, top, layer, set, ethnic, kurta, trousers, jeans, ethnicBottom, skirt, dress, sari | torso / jacket / torsoLong / dress / skirt / pants | garment clips are the photo's actual silhouette |
| shoes (trainer, loafer, flat, sandal, heel, jutti) | feet | one clip covering both feet |
| socks | socks | ankle band above the shoe |
| belt | belt | thin waist band |
| watch | wristL | wrist on the viewer's right |
| bracelet | wristR | wrist on the viewer's left |
| shades | shades | over the eye band |
| bag, clutch | bag | shoulder strap drawn behind the image |
| pendant | neck | collar zone |
| earrings | earL + earR | hoop zone at the ears |

The clip shapes were calibrated from the landmarks in the model photo
(head top ≈ y 20, chin ≈ y 165, collar ≈ y 195, hem of tee ≈ y 448, waistband
≈ y 452, jeans hem ≈ y 1082, shoes at y 1078+). Every region box/clip is
asserted to stay inside the viewBox by `src/lib/__tests__/photo-rig.test.ts`.

### Managed-mannequin rig (src/lib/model-rig.ts)

Used for male looks, and for female looks if the photo is missing. Every slot
role maps to 1–2 regions of a 400×900 viewBox mannequin — the male/female
silhouettes differ by torso/hip path. Shapes are intentionally simple so a
human can audit them; they are NOT the 3D avatar.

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

In the photographic rig the accessory's cutout fills its enlarged region box
(`oversize`) clipped to the jewel-sized clip, so a watch photo shows the
actual jewel instead of a boxed sticker.

## Providing a new model photo

To swap the casual photo out for another full-body photo, drop it at
`public/models/casual.webp` (2:3 aspect recommended, at least 800×1200) and
re-calibrate the region boxes in `src/lib/photo-rig.ts` from the photo's
landmarks — then re-run `src/lib/__tests__/photo-rig.test.ts` (it asserts
every box sits inside the viewBox). Male looks need a separate male photo and
a second rig before they should switch to the photographic treatment; today
they keep the illustrated mannequin.

The upgrade path stays a one-file change in `LookModel.tsx` (the base image)
plus one static asset — the rig's clip/box numbers are the only thing that
depends on the photo.

## What this is not

- **Not a fitted-change simulator.** The model shows the same pieces in the
  same regions; it does not re-drape fabric, simulate fit, or predict drape.
- **Not a measurement predictor.** The casual photo is an illustrative stand-in
  and the disclaimer is printed under the model.
- **Not a live camera.** Pieces render once per selection; the 3D atelier is
  the toggle for a closer look.
