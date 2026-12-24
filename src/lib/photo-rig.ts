// Photo-model rig — the region geometry for the photoreal female model.
//
// The casual photo (public/models/casual.webp, the owner's own model photo) is
// a full-body shot on a seamless warm-grey sweep: white tee, denim jeans, white
// sneakers, hoop earrings, crossbody bag and a watch. This rig describes where
// each worn piece lands on that photo — the region shape (clip path), the
// placement box and the z-order — so the renderer can paste any product image
// onto the model as if it were worn.
//
// The illustrated-mannequin rig (model-rig.ts) is still used for men: no
// male-model photo has been provided, and the UI must never pretend a posed or
// glamorous female silhouette is a man's body. Until the facing photo is
// uploaded (public/models/model.webp, see docs/MODEL-IMAGE-OUTFIT.md), the
// SVG mannequin is the honest fallback for male looks.
//
// Coordinate system: the casual photo at 800x1200, head near the top, feet
// near the bottom — matching the garment geometry of the mannequin rig so the
// two paths stay visually consistent.

import type { Role } from './wardrobe';
import {
  ACCESSORY_REGIONS as MANNEQUIN_ACCESSORY_REGIONS,
  buildRenderPlan,
  describeLook as describeLookMannequin,
  type Clip,
  type Region,
  type RegionId,
  type RenderBox,
} from './model-rig';

export const PHOTO_VIEW_W = 800;
export const PHOTO_VIEW_H = 1200;

// The photograph is female-only, so clips are constant. The gender parameter
// is kept only to satisfy the shared clip signature.
function clip(d: string) {
  return () => ({ type: 'path', d }) as Clip;
}

// Region geometry, in 800x1200 photo coordinates, anchored to the landmarks
// measured from the model photo (see docs/MODEL-IMAGE-OUTFIT.md).
export const PHOTO_REGIONS: Record<RegionId, Region> = {
  torso: {
    id: 'torso', z: 28, fit: 'slice',
    box: { x: 258, y: 202, w: 264, h: 252 },
    clip: () => ({
      type: 'path',
      d: 'M262 210 Q400 196 522 208 L520 448 Q400 460 280 448 L258 210 Z',
    }),
  },
  jacket: {
    id: 'jacket', z: 30, fit: 'slice',
    box: { x: 252, y: 198, w: 274, h: 258 },
    clip: () => ({
      type: 'path',
      d: 'M252 204 Q400 188 534 204 L528 452 Q400 464 272 452 L248 204 Z',
    }),
  },
  torsoLong: {
    id: 'torsoLong', z: 26, fit: 'slice',
    box: { x: 258, y: 202, w: 264, h: 542 },
    clip: () => ({
      type: 'path',
      d: 'M262 205 L518 205 L526 744 Q400 758 274 744 Z',
    }),
  },
  dress: {
    id: 'dress', z: 24, fit: 'slice',
    box: { x: 240, y: 198, w: 320, h: 960 },
    clip: () => ({
      type: 'path',
      d: 'M262 205 L518 205 L556 1158 L240 1158 Z',
    }),
  },
  skirt: {
    id: 'skirt', z: 22, fit: 'slice',
    box: { x: 326, y: 452, w: 208, h: 268 },
    clip: () => ({
      type: 'path',
      d: 'M350 456 L522 456 L548 724 L326 724 Z',
    }),
  },
  pants: {
    id: 'pants', z: 20, fit: 'slice',
    box: { x: 348, y: 450, w: 174, h: 634 },
    clip: () => ({
      type: 'path',
      d: 'M350 452 L516 452 L514 502 L356 502 Z'
        + ' M362 500 L448 500 L440 1082 L358 1082 Z'
        + ' M450 500 L512 500 L508 1082 L452 1082 Z',
    }),
  },
  feet: {
    id: 'feet', z: 15, fit: 'slice',
    box: { x: 336, y: 1078, w: 186, h: 76 },
    clip: () => ({
      type: 'path',
      d: 'M340 1080 L442 1080 L438 1154 L346 1154 Z'
        + ' M446 1080 L516 1080 L512 1154 L452 1154 Z',
    }),
  },
  socks: {
    id: 'socks', z: 16, fit: 'slice', oversize: 1.5,
    box: { x: 352, y: 1046, w: 168, h: 38 },
    clip: () => ({
      type: 'path',
      d: 'M356 1050 L442 1050 L440 1082 L354 1082 Z'
        + ' M452 1050 L510 1050 L508 1082 L456 1082 Z',
    }),
  },
  belt: {
    id: 'belt', z: 44, fit: 'slice', oversize: 1.3,
    box: { x: 358, y: 448, w: 152, h: 30 },
    clip: () => ({ type: 'rect', x: 358, y: 450, w: 152, h: 28, rx: 10 }),
  },
  neck: {
    id: 'neck', z: 36, fit: 'slice', oversize: 2.1,
    box: { x: 378, y: 178, w: 100, h: 48 },
    clip: () => ({ type: 'rect', x: 378, y: 178, w: 100, h: 42, rx: 10 }),
  },
  shades: {
    id: 'shades', z: 40, fit: 'slice', oversize: 1.9,
    box: { x: 362, y: 90, w: 118, h: 30 },
    clip: () => ({ type: 'rect', x: 362, y: 92, w: 116, h: 26, rx: 9 }),
  },
  bag: {
    id: 'bag', z: 52, fit: 'slice', oversize: 1.25, strap: true,
    box: { x: 288, y: 516, w: 104, h: 152 },
    clip: () => ({
      type: 'path',
      d: 'M292 520 L388 520 L386 666 L298 666 Z',
    }),
  },
  earL: {
    id: 'earL', z: 46, fit: 'slice', oversize: 2.6,
    box: { x: 332, y: 146, w: 44, h: 38 },
    clip: () => ({ type: 'rect', x: 334, y: 148, w: 40, h: 34, rx: 6 }),
  },
  earR: {
    id: 'earR', z: 46, fit: 'slice', oversize: 2.6,
    box: { x: 462, y: 146, w: 44, h: 38 },
    clip: () => ({ type: 'rect', x: 464, y: 148, w: 40, h: 34, rx: 6 }),
  },
  wristL: {
    id: 'wristL', z: 48, fit: 'slice', oversize: 2.6,
    box: { x: 508, y: 422, w: 46, h: 44 },
    clip: () => ({ type: 'rect', x: 510, y: 424, w: 44, h: 42, rx: 12 }),
  },
  wristR: {
    id: 'wristR', z: 48, fit: 'slice', oversize: 2.6,
    box: { x: 256, y: 422, w: 46, h: 44 },
    clip: () => ({ type: 'rect', x: 258, y: 424, w: 44, h: 42, rx: 12 }),
  },
};

export const PHOTO_ACCESSORY_REGIONS: ReadonlySet<RegionId> = new Set<RegionId>([
  'neck',
  'shades',
  'bag',
  'earL',
  'earR',
  'wristL',
  'wristR',
  'belt',
  'feet',
  'socks',
]);

/** Every slot role the outfit engine can produce maps to at least one region. */
export const PHOTO_ROLE_REGIONS: Record<Role, RegionId[]> = {
  dress: ['dress'],
  sari: ['dress'],
  set: ['torso', 'pants'],
  ethnic: ['torsoLong', 'pants'],
  kurta: ['torsoLong'],
  top: ['torso'],
  shirt: ['torso'],
  tee: ['torso'],
  layer: ['jacket'],
  trousers: ['pants'],
  jeans: ['pants'],
  ethnicBottom: ['pants'],
  skirt: ['skirt'],
  trainer: ['feet'],
  loafer: ['feet'],
  flat: ['feet'],
  sandal: ['feet'],
  heel: ['feet'],
  jutti: ['feet'],
  socks: ['socks'],
  belt: ['belt'],
  watch: ['wristL'],
  bracelet: ['wristR'],
  pendant: ['neck'],
  earrings: ['earL', 'earR'],
  shades: ['shades'],
  bag: ['bag'],
  clutch: ['bag'],
};

/** Strap geometry for the shoulder bag — a diagonal from the shoulder to the bag. */
export const PHOTO_BAG_STRAP = 'M294 210 Q286 360 322 528';

const rig = {
  regions: PHOTO_REGIONS,
  roleRegions: PHOTO_ROLE_REGIONS,
  accessoryRegions: PHOTO_ACCESSORY_REGIONS,
};

/** The boxes a piece renders to on the casual photo. */
export function renderPhotoPlan(pieces: readonly import('./wardrobe').Piece[], male = false): RenderBox[] {
  return buildRenderPlan(pieces, male, rig);
}

/** "The completed look" — a short accessible summary for the <img> role. */
export function describePhotoLook(pieces: readonly import('./wardrobe').Piece[]): string {
  const names = pieces.map((p) => p?.name).filter(Boolean) as string[];
  if (!names.length) return 'Model with an empty wardrobe';
  return `Model wearing ${names.join(', ')}`;
}
