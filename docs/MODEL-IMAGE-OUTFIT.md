# Model Image — outfit completion pipeline

## 24 December 2026 | Occasion-mapped model photos from 618d18e

**Status:** live — every female look wears the owner's own photo, calibrated
per occasion. The renderer paints the selected photo full-bleed and pastes
every worn piece into its region (garments clipped to the photo's silhouettes;
accessories via the transparent cutout pipeline with oversize-fit scaling).
The male path keeps the illustrated SVG mannequin — no male-model photo has
been provided, and the UI never pretends a female silhouette is a man's body.

**Occasion → photo (honest mapping — the photos are the owner's own shoots;
the occasion is what that garment honestly reads as):**

| Occasion | Photo | Worn garment | Framing |
|---|---|---|---|
| Everyday | `public/models/casual.webp` | white tee + denim + sneakers | 800×1200, same framing as the others |
| Work | `public/models/kurta.webp` | dusty-rose kurta set + palazzo + dupatta | 800×1200 |
| Evening | `public/models/navy-dress.webp` | maroon maxi dress + handbag | 800×1200 |
| Festive | `public/models/saree.webp` | teal silk saree + sandals | 800×1200 |

The multi-angle turnaround (`image-5.png`, 1280×714 — not a single
front-facing full-body portrait) is deliberately NOT wired in: it has no
honest geometry to calibrate against.

Where a rig could not trust a pose (e.g. the saree photo's folded hands),
clips are kept inside the garment areas so the pose reads as worn, not pasted
over; accessories live at the wrists/ears/neck/shades where a fashion jewel
would be seen. Every clip and box is asserted to stay inside the 800×1200
viewBox by `src/lib/__tests__/photo-rig.test.ts` (every occasion × every role).

**No shoulder strap on the non-casual rigs.** The casual photo holds a
shoulder bag (the strap is drawn honestly along the diagonal). The kurta/navy
photos hold handle-bags at the hand and the saree photo folds the arms — in
those poses a diagonal strap would be invented geometry, so the rigs ship
without one. This is documented in the code (`PhotoRig.bagStrap`) and the
tests assert it.

## What the customer sees

One selection drives the whole surface: `/looks?piece=<slug>` (or a product
page, via `OutfitPreview`) shows an anchor piece — the shirt the customer
clicked — with an occasion switcher (Everyday / Work / Evening / Festive), a
model wearable that updates live as the customer swaps pieces, remixes, pins,
or changes occasion, and a row of matching picks. The selected occasion
decides which photoreal model is painted.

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

`PHOTO_RIGS` is `Record<Occasion, PhotoRig>`; every `PhotoRig` carries the
photo path, the region geometry (same `RegionId` set) and a bag-strap path or
`null`. Geometry is calibrated per photo, landmarks included.

| Role(s) | Region(s) | Notes |
|---|---|---|
| shirt, tee, top, layer, set, ethnic, kurta, trousers, jeans, ethnicBottom, skirt, dress, sari | torso / jacket / torsoLong / dress / skirt / pants | garment clips follow the photo's actual silhouette per occasion |
| shoes (trainer, loafer, flat, sandal, heel, jutti) | feet | one clip covering both feet |
| socks | socks | ankle band above the shoe |
| belt | belt | thin waist band |
| watch | wristL | wrist where a watch would sit in the pose |
| bracelet | wristR | wrist where a bracelet would sit in the pose |
| shades | shades | over the eye band |
| bag, clutch | bag | hand-bag clip; Everyday also draws the shoulder strap behind it |
| pendant | neck | collar zone |
| earrings | earL + earR | hoop/dangly zone at the ears |

The clip shapes were measured from each photo's landmarks (ears, chin,
neckline, shoulders, waist/belt, hem, ankle, feet — see `docs/TEST_RESULTS.md`
for the verification pass). Every region box/clip is asserted to stay inside
the viewBox by `src/lib/__tests__/photo-rig.test.ts` (per occasion, plus the
male-fallback, strap-per-rig and mapping tests).

### Managed-mannequin rig (src/lib/model-rig.ts)

Used for male looks, and for female looks if a photo is missing. Every slot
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

To add a new occasion's photo, drop it at `public/models/<occasion>.webp`
(2:3 aspect recommended, at least 800×1200), add its region geometry to
`photo-rig.ts`, register the occasion in `PHOTO_RIGS`, and re-run
`src/lib/__tests__/photo-rig.test.ts` (it asserts every box sits inside the
viewBox for every occasion). The casual path is the reference for
Calibration: measure the photo's ears, chin, collar, waist, hem, ankle, shoes
exactly, then write the boxes. Male looks need a separate male photo and a
second rig before they should switch to the photographic treatment; today they
keep the illustrated mannequin.

The upgrade path stays a one-file change in `LookModel.tsx` (the base image)
plus one static asset — the rig's clip/box numbers are the only thing that
depends on the photo.

## What this is not

- **Not a fitted-change simulator.** The model shows the same pieces in the
  same regions; it does not re-drape fabric, simulate fit, or predict drape.
- **Not a measurement predictor.** The photos are illustrative stand-ins and
  the disclaimer is printed under the model.
- **Not a live camera.** Pieces render once per selection; the 3D atelier is
  the toggle for a closer look.
- **Not a fabric-real render.** Every accent (embroidery, dupatta fringe,
  photographic noise) is a photographed stand-in, not a garment simulation.
