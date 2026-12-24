// Model rig — pure geometry and piece-to-region mapping for the illustrated
// model (orders of magnitude similar to the 3D atelier, but rendered as a
// 2D image). No DOM, no fetches, no styling logic: everything here is data,
// so the renderer and the tests can share one source of truth.
//
// How the feature works:
//  - every supported slot role (shirt, trousers, heels, watch …) maps to one
//    or more "regions" of the mannequin;
//  - each region carries a clip shape (a garment path, a band, a small
//    accessory box) and the exact placement box for the product image;
//  - the renderer pastes the product image into each region, clipped to that
//    shape, so the model always wears exactly the pieces that are selected.
//
// TO PROVIDE YOUR OWN MODEL IMAGE later: keep this rig's proportions
// (400 x 900 viewBox, head near the top) and drop your full-body photo at
// public/models/model.png, then point the renderer at it per
// docs/MODEL-IMAGE-OUTFIT.md (the SVG mannequin is the default until then).

import type { Piece, Role } from './wardrobe';

export const VIEW_W = 400;
export const VIEW_H = 900;

/**
 * A local image the renderer can fetch directly (or transform in-process).
 * Absolute URLs (supplier CDN links) are excluded — the cutout route refuses
 * to proxy them, and the model must render them as-is.
 */
export function isLocalImage(src: unknown): src is string {
  return typeof src === 'string' && src.startsWith('/') && !src.startsWith('//') && !src.includes('%');
}

export type Clip =
  | { type: 'rect'; x: number; y: number; w: number; h: number; rx?: number }
  | { type: 'path'; d: string };

export type RegionId =
  | 'torso'
  | 'jacket'
  | 'torsoLong'
  | 'dress'
  | 'skirt'
  | 'pants'
  | 'feet'
  | 'socks'
  | 'belt'
  | 'neck'
  | 'shades'
  | 'bag'
  | 'earL'
  | 'earR'
  | 'wristL'
  | 'wristR';

export type Region = {
  id: RegionId;
  /** Stacking order — larger values are drawn later (on top). */
  z: number;
  /** Where the product image lands, in viewBox coordinates. */
  box: { x: number; y: number; w: number; h: number };
  /** 'slice' — the (oversized) box is covered and clipped to the visible region. */
  fit: 'slice';
  /**
   * The image is scaled UP this many times around the region box and clipped
   * to the region. A watch photo shows the watch in the centre of its white
   * square; cropping the box 2-3x larger and slicing fills the region with the
   * actual jewel instead of a boxed sticker.
   */
  oversize?: number;
  /** The shape the image is clipped to. Gender-aware for garments. */
  clip: (male: boolean) => Clip;
  /** When true the renderer also draws the clutch/bag strap behind the image. */
  strap?: boolean;
};

type CutPath = string;

// Body geometry, viewBox 400x900. Male and female silhouettes differ in the
// torso/hip (and use identical legs, arms and feet). These paths are
// intentionally simple so a human can audit them; they are NOT the 3D avatar.

function torsoPath(male: boolean): CutPath {
  return male
    ? 'M141 132 C164 117 236 117 259 132 C266 168 261 210 252 246 C246 282 245 312 243 332 L157 332 C155 312 154 282 148 246 C139 210 134 168 141 132 Z'
    : 'M146 132 C168 117 232 117 254 132 C258 168 254 208 248 246 C246 282 245 312 243 332 L157 332 C155 312 154 282 152 246 C146 208 142 168 146 132 Z';
}
function jacketPath(male: boolean): CutPath {
  return male
    ? 'M133 125 C161 110 239 110 267 125 C273 162 268 210 258 248 C252 284 250 312 248 330 L152 330 C150 312 148 284 142 248 C132 210 127 162 133 125 Z'
    : 'M138 125 C165 110 235 110 262 125 C266 162 261 210 253 246 C249 282 248 312 246 330 L154 330 C152 312 151 282 147 246 C139 210 134 162 138 125 Z';
}
function torsoLongPath(male: boolean): CutPath {
  return male
    ? 'M140 128 C164 112 236 112 260 128 C266 168 261 210 253 246 C249 286 246 316 244 336 L246 468 Q200 482 154 468 L156 336 C154 316 151 286 147 246 C139 210 134 168 140 128 Z'
    : 'M145 128 C169 112 231 112 255 128 C259 168 255 206 248 244 C246 284 245 314 243 336 L244 466 Q200 480 156 466 L157 336 C155 314 154 284 152 244 C145 206 141 168 145 128 Z';
}
function dressPath(male: boolean): CutPath {
  return male
    ? 'M140 122 C163 108 237 108 260 122 C266 160 260 214 252 250 C246 280 245 308 246 332 C253 372 263 430 267 472 Q270 522 264 566 L136 566 Q130 522 133 472 C137 430 147 372 154 332 C155 308 154 280 148 250 C140 214 134 160 140 122 Z'
    : 'M141 122 C165 107 235 107 259 122 C265 162 258 214 250 250 C245 280 245 308 246 332 C254 372 264 430 268 470 Q272 522 266 566 L134 566 Q128 522 132 470 C136 430 146 372 154 332 C155 308 155 280 150 250 C142 214 135 162 141 122 Z';
}

/** Regions served as transparent-background cutouts, not boxed garments. */
export const ACCESSORY_REGIONS: ReadonlySet<RegionId> = new Set<RegionId>([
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

export const REGIONS: Record<RegionId, Region> = {
  torso: {
    id: 'torso', z: 28, fit: 'slice',
    box: { x: 132, y: 118, w: 136, h: 216 },
    clip: (male) => ({ type: 'path', d: torsoPath(male) }),
  },
  jacket: {
    id: 'jacket', z: 30, fit: 'slice',
    box: { x: 126, y: 108, w: 148, h: 226 },
    clip: (male) => ({ type: 'path', d: jacketPath(male) }),
  },
  torsoLong: {
    id: 'torsoLong', z: 26, fit: 'slice',
    box: { x: 132, y: 114, w: 136, h: 356 },
    clip: (male) => ({ type: 'path', d: torsoLongPath(male) }),
  },
  dress: {
    id: 'dress', z: 24, fit: 'slice',
    box: { x: 126, y: 110, w: 148, h: 452 },
    clip: (male) => ({ type: 'path', d: dressPath(male) }),
  },
  skirt: {
    id: 'skirt', z: 22, fit: 'slice',
    box: { x: 130, y: 328, w: 140, h: 186 },
    clip: () => ({ type: 'path', d: 'M155 330 L245 330 L268 514 Q200 532 132 514 Z' }),
  },
  pants: {
    id: 'pants', z: 20, fit: 'slice',
    box: { x: 150, y: 326, w: 104, h: 478 },
    clip: () => ({
      type: 'path',
      d: 'M154 328 L199 328 L195 802 L158 802 Z M201 328 L246 328 L242 802 L205 802 Z',
    }),
  },
  // Socks sit between the trouser hem (~782) and the top of the shoe (~824).
  socks: {
    id: 'socks', z: 10, fit: 'slice', oversize: 1.4,
    box: { x: 150, y: 778, w: 106, h: 48 },
    clip: () => ({
      type: 'path',
      d: 'M152 782 L194 782 L193 824 L153 824 Z M206 782 L248 782 L247 824 L207 824 Z',
    }),
  },
  feet: {
    id: 'feet', z: 15, fit: 'slice',
    box: { x: 136, y: 792, w: 128, h: 58 },
    clip: () => ({ type: 'rect', x: 136, y: 792, w: 128, h: 58, rx: 20 }),
  },
  // A thin waist band, drawn over the shirt and trousers.
  belt: {
    id: 'belt', z: 44, fit: 'slice', oversize: 1.25,
    box: { x: 152, y: 311, w: 96, h: 27 },
    clip: () => ({ type: 'rect', x: 153, y: 312, w: 94, h: 25, rx: 9 }),
  },
  neck: {
    id: 'neck', z: 36, fit: 'slice', oversize: 2.0,
    box: { x: 172, y: 126, w: 56, h: 34 },
    clip: () => ({ type: 'rect', x: 172, y: 124, w: 56, h: 38, rx: 8 }),
  },
  shades: {
    id: 'shades', z: 40, fit: 'slice', oversize: 1.7,
    box: { x: 158, y: 54, w: 84, h: 28 },
    clip: () => ({ type: 'rect', x: 159, y: 54, w: 82, h: 26, rx: 9 }),
  },
  bag: {
    id: 'bag', z: 52, fit: 'slice', oversize: 1.35, strap: true,
    box: { x: 240, y: 350, w: 60, h: 66 },
    clip: () => ({ type: 'rect', x: 242, y: 352, w: 56, h: 64, rx: 13 }),
  },
  earL: {
    id: 'earL', z: 46, fit: 'slice', oversize: 2.6,
    box: { x: 152, y: 58, w: 18, h: 28 },
    clip: () => ({ type: 'rect', x: 153, y: 59, w: 15, h: 26, rx: 5 }),
  },
  earR: {
    id: 'earR', z: 46, fit: 'slice', oversize: 2.6,
    box: { x: 230, y: 58, w: 18, h: 28 },
    clip: () => ({ type: 'rect', x: 232, y: 59, w: 15, h: 26, rx: 5 }),
  },
  wristL: {
    id: 'wristL', z: 48, fit: 'slice', oversize: 2.6,
    box: { x: 88, y: 377, w: 28, h: 29 },
    clip: () => ({ type: 'rect', x: 90, y: 378, w: 26, h: 27, rx: 9 }),
  },
  wristR: {
    id: 'wristR', z: 48, fit: 'slice', oversize: 2.6,
    box: { x: 284, y: 377, w: 28, h: 29 },
    clip: () => ({ type: 'rect', x: 284, y: 378, w: 26, h: 27, rx: 9 }),
  },
};

/** Every slot role the outfit engine can produce maps to at least one region. */
export const ROLE_REGIONS: Record<Role, RegionId[]> = {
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

export type Box = { x: number; y: number; w: number; h: number };
export type RenderBox = {
  piece: Piece;
  regionId: RegionId;
  clip: Clip;
  box: Box;
  fit: 'slice';
  accessory: boolean;
  z: number;
};

export type PlanRegions = {
  regions: Record<RegionId, Region>;
  roleRegions: Record<Role, RegionId[]>;
  accessoryRegions: ReadonlySet<RegionId>;
};

/**
 * Build the render boxes for a piece list from a named rig. Shared by the
 * illustrated-mannequin rig and the photoreal-model rig — the caller picks
 * the region geometry. Sorted bottom-to-top so the caller can paint in order.
 * Pieces with unknown roles or missing images are skipped, so a half-broken
 * selection degrades rather than crashing the model.
 */
export function buildRenderPlan(
  pieces: readonly Piece[],
  male: boolean,
  rig: PlanRegions,
): RenderBox[] {
  const seen = new Set<string>();
  const boxes: RenderBox[] = [];
  for (const piece of pieces) {
    if (!piece || !piece.image) continue;
    const regionIds = rig.roleRegions[piece.role];
    if (!regionIds?.length) continue;
    for (const regionId of regionIds) {
      const region = rig.regions[regionId];
      if (!region) continue;
      const key = `${piece.slug}:${regionId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const oversize = region.oversize ?? 1;
      let box = region.box;
      if (oversize !== 1) {
        const w = region.box.w * oversize;
        const h = region.box.h * oversize;
        box = {
          x: region.box.x - (w - region.box.w) / 2,
          y: region.box.y - (h - region.box.h) / 2,
          w,
          h,
        };
      }
      boxes.push({
        piece,
        regionId,
        clip: region.clip(male),
        box,
        fit: 'slice',
        accessory: rig.accessoryRegions.has(regionId),
        z: region.z,
      });
    }
  }
  boxes.sort((a, b) => a.z - b.z || a.piece.slug.localeCompare(b.piece.slug));
  return boxes;
}

export function renderPlan(pieces: readonly Piece[], male: boolean): RenderBox[] {
  return buildRenderPlan(pieces, male, {
    regions: REGIONS,
    roleRegions: ROLE_REGIONS,
    accessoryRegions: ACCESSORY_REGIONS,
  });
}

/** "The completed look" — a short accessible summary for the <img> role. */
export function describeLook(pieces: readonly Piece[]): string {
  const names = pieces.map((p) => p?.name).filter(Boolean) as string[];
  if (!names.length) return 'Model with an empty wardrobe';
  return `Illustrated model wearing ${names.join(', ')}`;
}
