// Photo-model rig — the region geometry for the photoreal female model.
//
// Each occasion maps to its own owner photo of the same model at the same
// framing (800x1200, head near the top, feet near the bottom). Every rig
// describes where each worn piece lands on that photo — region shape (clip
// path), placement box and z-order — so the renderer can paste any product
// image onto the model as if it were worn.
//
// The illustrated-mannequin rig (model-rig.ts) is still used for men: no
// male-model photo has been provided, and the UI must never pretend a posed
// or glamorous female silhouette is a man's body. Until the facing photo is
// uploaded, the SVG mannequin is the honest fallback for male looks.
//
// Occasion → photo (honest mapping — the photos are the owner's own garment
// shoots; the occasion is what that garment honestly reads as, documented in
// docs/MODEL-IMAGE-OUTFIT.md):
//   Everyday → casual.webp     (white tee + denim jeans — a walking day)
//   Work     → kurta.webp      (structured kurta set + dupatta — office-friendly)
//   Evening  → navy-dress.webp (maroon maxi dress + handbag — evening gown weight)
//   Festive  → saree.webp      (teal silk saree — festive/traditional)
// The multi-angle turnaround (image-5.png) is deliberately excluded: it is
// not a single front-facing full-body portrait, so it cannot be calibrated
// honestly for the model rig.
//
// Coordinate system: every photo at 800x1200 — matching the casual rig's
// geometry so the four rigs stay visually consistent.

import type { Piece, Role, Occasion } from './wardrobe';
import {
  buildRenderPlan,
  type Clip,
  type Region,
  type RegionId,
  type RenderBox,
} from './model-rig';

export const PHOTO_VIEW_W = 800;
export const PHOTO_VIEW_H = 1200;

// ---------------------------------------------------------------------------
// Casual — the owner's original photo (public/models/casual.webp): white tee,
// denim jeans, white sneakers, hoop earrings, crossbody bag and a watch.
// This geometry ships as-is from the original photo rig.
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Shared role geometry for the other occasions (same mapping as casual; only
// box/clip placement differs per photo).
// ---------------------------------------------------------------------------

const CASUAL_ROLE_REGIONS = PHOTO_ROLE_REGIONS;

// ---------------------------------------------------------------------------
// Work photo — pink kurta set + palaze/palazzos + dupatta (public/models/kurta.webp)
// Honest landmarks measured from the photo (800x1200):
//   hair/ears  y150-230 | neck y190-260 | shoulders y287 | kurta hem y1035
//   straight palazzo y1030-1150 | feet y1150
// ---------------------------------------------------------------------------

function kurtaRegions(): Record<RegionId, Region> {
  return {
    torso: {
      id: 'torso', z: 28, fit: 'slice',
      box: { x: 262, y: 288, w: 205, h: 172 },
      clip: () => ({
        type: 'path',
        d: 'M262 296 Q365 283 466 296 L468 462 Q365 477 258 462 Z',
      }),
    },
    jacket: {
      id: 'jacket', z: 30, fit: 'slice',
      box: { x: 255, y: 284, w: 215, h: 188 },
      clip: () => ({
        type: 'path',
        d: 'M258 290 Q365 283 470 290 L475 474 Q365 488 255 474 Z',
      }),
    },
    torsoLong: {
      id: 'torsoLong', z: 26, fit: 'slice',
      box: { x: 250, y: 287, w: 215, h: 750 },
      clip: () => ({
        type: 'path',
        d: 'M258 295 L465 295 L470 1028 Q365 1040 252 1030 Z',
      }),
    },
    dress: {
      id: 'dress', z: 24, fit: 'slice',
      box: { x: 245, y: 290, w: 225, h: 865 },
      clip: () => ({
        type: 'path',
        d: 'M258 300 L465 300 L470 1030 L478 1146 Q365 1152 250 1142 L252 1030 Z',
      }),
    },
    skirt: {
      id: 'skirt', z: 22, fit: 'slice',
      box: { x: 256, y: 1032, w: 208, h: 96 },
      clip: () => ({
        type: 'path',
        d: 'M258 1030 L468 1030 L460 1132 L262 1132 Z',
      }),
    },
    pants: {
      id: 'pants', z: 20, fit: 'slice',
      box: { x: 256, y: 1032, w: 208, h: 100 },
      clip: () => ({
        type: 'path',
        d: 'M260 1032 L322 1032 L320 1134 L264 1134 Z'
          + ' M368 1032 L462 1032 L458 1134 L372 1134 Z',
      }),
    },
    feet: {
      id: 'feet', z: 15, fit: 'slice',
      box: { x: 296, y: 1132, w: 150, h: 50 },
      clip: () => ({
        type: 'path',
        d: 'M300 1140 L364 1140 L364 1176 L302 1176 Z'
          + ' M374 1135 L442 1135 L441 1174 L376 1174 Z',
      }),
    },
    socks: {
      id: 'socks', z: 16, fit: 'slice', oversize: 1.5,
      box: { x: 300, y: 1115, w: 142, h: 30 },
      clip: () => ({
        type: 'path',
        d: 'M302 1122 L364 1122 L364 1148 L302 1148 Z'
          + ' M375 1118 L441 1118 L441 1144 L375 1144 Z',
      }),
    },
    belt: {
      id: 'belt', z: 44, fit: 'slice', oversize: 1.3,
      box: { x: 262, y: 448, w: 205, h: 30 },
      clip: () => ({ type: 'rect', x: 266, y: 451, w: 198, h: 26, rx: 9 }),
    },
    neck: {
      id: 'neck', z: 36, fit: 'slice', oversize: 2.1,
      box: { x: 365, y: 190, w: 67, h: 62 },
      clip: () => ({ type: 'rect', x: 368, y: 195, w: 61, h: 52, rx: 12 }),
    },
    shades: {
      id: 'shades', z: 40, fit: 'slice', oversize: 1.9,
      box: { x: 338, y: 92, w: 117, h: 30 },
      clip: () => ({ type: 'rect', x: 341, y: 97, w: 111, h: 26, rx: 9 }),
    },
    bag: {
      id: 'bag', z: 52, fit: 'slice', oversize: 1.25,
      box: { x: 180, y: 645, w: 110, h: 165 },
      clip: () => ({ type: 'rect', x: 185, y: 650, w: 106, h: 158, rx: 14 }),
    },
    earL: {
      id: 'earL', z: 46, fit: 'slice', oversize: 2.6,
      box: { x: 343, y: 134, w: 32, h: 38 },
      clip: () => ({ type: 'rect', x: 346, y: 138, w: 29, h: 34, rx: 7 }),
    },
    earR: {
      id: 'earR', z: 46, fit: 'slice', oversize: 2.6,
      box: { x: 430, y: 132, w: 32, h: 38 },
      clip: () => ({ type: 'rect', x: 434, y: 136, w: 28, h: 34, rx: 7 }),
    },
    wristL: {
      id: 'wristL', z: 48, fit: 'slice', oversize: 2.6,
      box: { x: 480, y: 420, w: 46, h: 40 },
      clip: () => ({ type: 'rect', x: 483, y: 424, w: 42, h: 36, rx: 10 }),
    },
    wristR: {
      id: 'wristR', z: 48, fit: 'slice', oversize: 2.6,
      box: { x: 222, y: 500, w: 44, h: 42 },
      clip: () => ({ type: 'rect', x: 225, y: 504, w: 40, h: 38, rx: 12 }),
    },
  };
}

// ---------------------------------------------------------------------------
// Evening photo — maroon/navy maxi dress + top handle bag (public/models/navy-dress.webp)
// Honest landmarks (800x1200):
//   ears y135-180 | neck y190-267 | shoulders y217 | neckline y217 | belt y333-383
//   skirt y385-1140 | hems y1125 | feet y1135
// ---------------------------------------------------------------------------

function dressRegions(): Record<RegionId, Region> {
  return {
    torso: {
      id: 'torso', z: 28, fit: 'slice',
      box: { x: 262, y: 226, w: 276, h: 180 },
      clip: () => ({
        type: 'path',
        d: 'M265 230 Q400 217 535 230 L530 405 Q400 420 268 405 Z',
      }),
    },
    jacket: {
      id: 'jacket', z: 30, fit: 'slice',
      box: { x: 255, y: 222, w: 290, h: 184 },
      clip: () => ({
        type: 'path',
        d: 'M258 228 Q400 214 542 228 L538 408 Q400 424 262 408 Z',
      }),
    },
    torsoLong: {
      id: 'torsoLong', z: 26, fit: 'slice',
      box: { x: 258, y: 226, w: 284, h: 182 },
      clip: () => ({
        type: 'path',
        d: 'M262 230 L538 230 L535 404 Q400 418 268 404 Z',
      }),
    },
    dress: {
      id: 'dress', z: 24, fit: 'slice',
      box: { x: 205, y: 222, w: 395, h: 926 },
      clip: () => ({
        type: 'path',
        d: 'M262 228 L538 228 L602 1126 Q400 1140 198 1126 Z',
      }),
    },
    skirt: {
      id: 'skirt', z: 22, fit: 'slice',
      box: { x: 242, y: 385, w: 315, h: 500 },
      clip: () => ({
        type: 'path',
        d: 'M252 396 L548 396 L580 860 Q400 890 220 860 Z',
      }),
    },
    pants: {
      id: 'pants', z: 20, fit: 'slice',
      box: { x: 238, y: 390, w: 325, h: 710 },
      clip: () => ({
        type: 'path',
        d: 'M252 396 L548 396 L582 1095 Q400 1110 218 1095 Z',
      }),
    },
    feet: {
      id: 'feet', z: 15, fit: 'slice',
      box: { x: 320, y: 1132, w: 130, h: 46 },
      clip: () => ({
        type: 'path',
        d: 'M324 1138 L365 1138 L364 1178 L326 1178 Z'
          + ' M390 1138 L448 1138 L446 1178 L392 1178 Z',
      }),
    },
    socks: {
      id: 'socks', z: 16, fit: 'slice', oversize: 1.5,
      box: { x: 325, y: 1122, w: 125, h: 28 },
      clip: () => ({
        type: 'path',
        d: 'M325 1128 L365 1128 L365 1154 L325 1154 Z'
          + ' M392 1128 L442 1128 L442 1154 L392 1154 Z',
      }),
    },
    belt: {
      id: 'belt', z: 44, fit: 'slice', oversize: 1.3,
      box: { x: 315, y: 408, w: 170, h: 36 },
      clip: () => ({ type: 'rect', x: 316, y: 412, w: 168, h: 33, rx: 10 }),
    },
    neck: {
      id: 'neck', z: 36, fit: 'slice', oversize: 2.1,
      box: { x: 365, y: 198, w: 67, h: 64 },
      clip: () => ({ type: 'rect', x: 368, y: 204, w: 61, h: 54, rx: 12 }),
    },
    shades: {
      id: 'shades', z: 40, fit: 'slice', oversize: 1.9,
      box: { x: 340, y: 95, w: 112, h: 28 },
      clip: () => ({ type: 'rect', x: 343, y: 99, w: 106, h: 24, rx: 9 }),
    },
    bag: {
      id: 'bag', z: 52, fit: 'slice', oversize: 1.25,
      box: { x: 167, y: 702, w: 123, h: 146 },
      clip: () => ({ type: 'rect', x: 168, y: 705, w: 120, h: 142, rx: 14 }),
    },
    earL: {
      id: 'earL', z: 46, fit: 'slice', oversize: 2.6,
      box: { x: 340, y: 128, w: 32, h: 40 },
      clip: () => ({ type: 'rect', x: 343, y: 133, w: 28, h: 35, rx: 7 }),
    },
    earR: {
      id: 'earR', z: 46, fit: 'slice', oversize: 2.6,
      box: { x: 426, y: 128, w: 32, h: 38 },
      clip: () => ({ type: 'rect', x: 429, y: 133, w: 28, h: 33, rx: 7 }),
    },
    wristL: {
      id: 'wristL', z: 48, fit: 'slice', oversize: 2.6,
      box: { x: 528, y: 558, w: 45, h: 40 },
      clip: () => ({ type: 'rect', x: 532, y: 562, w: 40, h: 36, rx: 10 }),
    },
    wristR: {
      id: 'wristR', z: 48, fit: 'slice', oversize: 2.6,
      box: { x: 222, y: 590, w: 40, h: 36 },
      clip: () => ({ type: 'rect', x: 226, y: 594, w: 35, h: 32, rx: 12 }),
    },
  };
}

// ---------------------------------------------------------------------------
// Festive photo — teal silk saree (public/models/saree.webp)
// Honest landmarks (800x1200):
//   ears y150-200 | neck y192-258 | blouse y225-333 | bangles y400-450
//   waist tuck y533-567 | drape y300-1133 | hem y1100
// ---------------------------------------------------------------------------

function sareeRegions(): Record<RegionId, Region> {
  return {
    torso: {
      id: 'torso', z: 28, fit: 'slice',
      box: { x: 255, y: 228, w: 190, h: 150 },
      clip: () => ({
        type: 'path',
        d: 'M256 238 Q400 228 544 238 L545 382 Q400 400 256 382 Z',
      }),
    },
    jacket: {
      id: 'jacket', z: 30, fit: 'slice',
      box: { x: 258, y: 224, w: 210, h: 168 },
      clip: () => ({
        type: 'path',
        d: 'M258 236 Q400 222 545 236 L548 398 Q400 418 255 398 Z',
      }),
    },
    torsoLong: {
      id: 'torsoLong', z: 26, fit: 'slice',
      box: { x: 255, y: 228, w: 205, h: 332 },
      clip: () => ({
        type: 'path',
        d: 'M262 238 L538 238 L552 558 Q400 574 248 558 Z',
      }),
    },
    dress: {
      id: 'dress', z: 24, fit: 'slice',
      box: { x: 248, y: 228, w: 345, h: 900 },
      clip: () => ({
        type: 'path',
        d: 'M262 238 L538 238 L636 1104 Q400 1130 168 1104 Z',
      }),
    },
    skirt: {
      id: 'skirt', z: 22, fit: 'slice',
      box: { x: 258, y: 545, w: 340, h: 560 },
      clip: () => ({
        type: 'path',
        d: 'M262 550 L542 550 L628 1098 Q400 1115 250 1098 Z',
      }),
    },
    pants: {
      id: 'pants', z: 20, fit: 'slice',
      box: { x: 258, y: 545, w: 340, h: 560 },
      clip: () => ({
        type: 'path',
        d: 'M262 548 L540 548 L618 1098 Q400 1114 250 1098 Z',
      }),
    },
    feet: {
      id: 'feet', z: 15, fit: 'slice',
      box: { x: 322, y: 1136, w: 130, h: 46 },
      clip: () => ({
        type: 'path',
        d: 'M326 1140 L392 1140 L392 1176 L326 1176 Z'
          + ' M402 1140 L440 1140 L440 1176 L402 1176 Z',
      }),
    },
    socks: {
      id: 'socks', z: 16, fit: 'slice', oversize: 1.5,
      box: { x: 328, y: 1128, w: 118, h: 30 },
      clip: () => ({
        type: 'path',
        d: 'M330 1135 L392 1135 L392 1166 L330 1166 Z'
          + ' M402 1135 L440 1135 L440 1166 L402 1166 Z',
      }),
    },
    belt: {
      id: 'belt', z: 44, fit: 'slice', oversize: 1.3,
      box: { x: 315, y: 525, w: 180, h: 32 },
      clip: () => ({ type: 'rect', x: 318, y: 528, w: 176, h: 28, rx: 9 }),
    },
    neck: {
      id: 'neck', z: 36, fit: 'slice', oversize: 2.1,
      box: { x: 368, y: 192, w: 64, h: 46 },
      clip: () => ({ type: 'rect', x: 371, y: 197, w: 58, h: 39, rx: 12 }),
    },
    shades: {
      id: 'shades', z: 40, fit: 'slice', oversize: 1.9,
      box: { x: 338, y: 98, w: 112, h: 28 },
      clip: () => ({ type: 'rect', x: 341, y: 102, w: 106, h: 24, rx: 9 }),
    },
    bag: {
      id: 'bag', z: 52, fit: 'slice', oversize: 1.25,
      box: { x: 250, y: 580, w: 135, h: 168 },
      clip: () => ({ type: 'rect', x: 254, y: 585, w: 128, h: 160, rx: 12 }),
    },
    earL: {
      id: 'earL', z: 46, fit: 'slice', oversize: 2.6,
      box: { x: 332, y: 128, w: 30, h: 44 },
      clip: () => ({ type: 'rect', x: 335, y: 133, w: 26, h: 38, rx: 7 }),
    },
    earR: {
      id: 'earR', z: 46, fit: 'slice', oversize: 2.6,
      box: { x: 430, y: 130, w: 30, h: 42 },
      clip: () => ({ type: 'rect', x: 433, y: 135, w: 26, h: 36, rx: 7 }),
    },
    wristL: {
      id: 'wristL', z: 48, fit: 'slice', oversize: 2.6,
      box: { x: 438, y: 435, w: 34, h: 42 },
      clip: () => ({ type: 'rect', x: 441, y: 439, w: 30, h: 37, rx: 10 }),
    },
    wristR: {
      id: 'wristR', z: 48, fit: 'slice', oversize: 2.6,
      box: { x: 300, y: 455, w: 48, h: 44 },
      clip: () => ({ type: 'rect', x: 303, y: 459, w: 44, h: 39, rx: 12 }),
    },
  };
}

// ---------------------------------------------------------------------------
// Per-occasion rigs
// ---------------------------------------------------------------------------

export type PhotoRig = {
  /** /models/<photo>.webp — the owner's own photo wired to this occasion. */
  photo: string;
  /** Region geometry calibrated to the photo. */
  regions: Record<RegionId, Region>;
  /** Strap path drawn behind bag pieces, or null when the pose has no strap. */
  bagStrap: string | null;
  /** Honesty note attached to the occasion, used by aria + docs. */
  note: string;
};

export const PHOTO_RIGS: Record<Occasion, PhotoRig> = {
  Everyday: {
    photo: '/models/casual.webp',
    regions: PHOTO_REGIONS,
    bagStrap: PHOTO_BAG_STRAP,
    note: 'Everyday — casual photo (owner-provided).',
  },
  Work: {
    photo: '/models/kurta.webp',
    regions: kurtaRegions(),
    bagStrap: null,
    note: 'Work — kurta set photo (owner-provided).',
  },
  Evening: {
    photo: '/models/navy-dress.webp',
    regions: dressRegions(),
    bagStrap: null,
    note: 'Evening — navy maxi dress photo (owner-provided).',
  },
  Festive: {
    photo: '/models/saree.webp',
    regions: sareeRegions(),
    bagStrap: null,
    note: 'Festive — teal saree photo (owner-provided).',
  },
};

export function photoRigFor(occasion: Occasion): PhotoRig {
  return PHOTO_RIGS[occasion] ?? PHOTO_RIGS.Everyday;
}

function rigFor(occasion: Occasion) {
  const rig = photoRigFor(occasion);
  return {
    regions: rig.regions,
    roleRegions: CASUAL_ROLE_REGIONS,
    accessoryRegions: PHOTO_ACCESSORY_REGIONS,
  };
}

/** The boxes a piece renders to on the casual photo. */
export function renderPhotoPlan(pieces: readonly Piece[], male = false, occasion: Occasion = 'Everyday'): RenderBox[] {
  return buildRenderPlan(pieces, male, rigFor(occasion));
}

/** "The completed look" — a short accessible summary for the <img> role. */
export function describePhotoLook(pieces: readonly Piece[]): string {
  const names = pieces.map((p) => p?.name).filter(Boolean) as string[];
  if (!names.length) return 'Model with an empty wardrobe';
  return `Model wearing ${names.join(', ')}`;
}
