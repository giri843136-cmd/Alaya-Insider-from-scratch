/**
 * PHOTOREALISTIC MODEL LINEUP — data for the 360° turntable viewer.
 *
 * The source is one turnaround board supplied by the owner: four figures
 * (women, men, girls, boys), each photographed from front, side, back,
 * three-quarter and close-up. scripts/extract-model-lineup.py cuts the
 * board into one photo card per angle (public/studio/models/<model>/<angle>.jpg).
 * The viewer rotates between the real photographs — the same approach as
 * a product 360 viewer — instead of rendering a procedural mesh.
 */

export type ModelId = 'women' | 'men' | 'girls' | 'boys';

export interface Angle {
  /** File stem under public/studio/models/<model>/. */
  id: string;
  /** Human label shown under the stage. */
  label: string;
  /** Compass heading the photograph faces, for the readout. */
  degrees: number;
}

export const ANGLES: readonly Angle[] = [
  { id: 'front', label: 'Front', degrees: 0 },
  { id: 'side', label: 'Side', degrees: 90 },
  { id: 'back', label: 'Back', degrees: 180 },
  { id: 'three-quarter', label: 'Three-quarter', degrees: 270 },
  // The close-up is a portrait, not a heading: it sits at the end of the
  // turntable sequence (a full 360° spin lands on it).
  { id: 'close-up', label: 'Close-up', degrees: 360 },
] as const;

export interface Garment {
  part: string;
  name: string;
  /** Search query for a "shop similar" link. */
  query: string;
}

export interface LineupModel {
  id: ModelId;
  label: string;
  /** One-line description of the outfit worn in the board. */
  summary: string;
  garments: readonly Garment[];
  accessories: readonly string[];
  /**
   * This model's own turntable stops. Defaults to ANGLES (front, side,
   * back, three-quarter, close-up) when omitted. The women model comes
   * from a richer sheet with three head close-ups, so she gets six.
   */
  angles?: readonly Angle[];
}

export const LINEUP_MODELS: readonly LineupModel[] = [
  {
    id: 'women',
    label: 'Women',
    summary: 'Black spaghetti-strap crop top, black denim shorts, barefoot.',
    garments: [
      { part: 'Top', name: 'Black spaghetti-strap crop top', query: 'black crop top women' },
      { part: 'Bottom', name: 'Black denim shorts', query: 'black denim shorts women' },
    ],
    accessories: ['Hoop earrings', 'Wristwatch', 'Bracelet'],
    angles: [
      { id: 'front', label: 'Front', degrees: 0 },
      { id: 'side', label: 'Side', degrees: 90 },
      { id: 'back', label: 'Back', degrees: 180 },
      { id: 'close-up', label: 'Face close-up', degrees: 270 },
      { id: 'close-up-side', label: 'Profile close-up', degrees: 315 },
      { id: 'close-up-back', label: 'Back of head', degrees: 360 },
    ],
  },
  {
    id: 'men',
    label: 'Men',
    summary: 'Black button-up shirt, blue jeans, white sneakers, wristwatch.',
    garments: [
      { part: 'Top', name: 'Black button-up shirt', query: 'black shirt men' },
      { part: 'Bottom', name: 'Blue jeans', query: 'blue jeans men' },
      { part: 'Footwear', name: 'White sneakers', query: 'white sneakers men' },
    ],
    accessories: ['Wristwatch'],
  },
  {
    id: 'girls',
    label: 'Girls',
    summary: 'Yellow floral dress, white sneakers.',
    garments: [
      { part: 'Dress', name: 'Yellow floral dress', query: 'girls floral dress' },
      { part: 'Footwear', name: 'White sneakers', query: 'white sneakers kids' },
    ],
    accessories: [],
  },
  {
    id: 'boys',
    label: 'Boys',
    summary: 'Navy polo shirt, khaki cargo shorts, white sneakers.',
    garments: [
      { part: 'Top', name: 'Navy polo shirt', query: 'boys polo shirt' },
      { part: 'Bottom', name: 'Khaki cargo shorts', query: 'boys cargo shorts' },
      { part: 'Footwear', name: 'White sneakers', query: 'white sneakers kids' },
    ],
    accessories: ['Wristwatch'],
  },
] as const;

/** Path of one angle card, relative to the site root. */
export function modelImagePath(model: ModelId, angle: Angle['id']): string {
  return `/studio/models/${model}/${angle}.jpg`;
}

/**
 * Nearest turntable stop for a heading in degrees, over the given stop
 * list (defaults to the shared ANGLES). The final stop is reached only
 * near a full turn (315°–360°), so a half spin lands on the back.
 */
export function angleIndexForDegrees(degrees: number, angles: readonly Angle[] = ANGLES): number {
  const d = ((degrees % 360) + 360) % 360;
  if (d >= 315) return angles.length - 1;
  return Math.min(angles.length - 1, Math.round(d / 90));
}

/** Next stop index, wrapping: front → side → back → three-quarter → close-up → front. */
export function nextAngleIndex(index: number, dir: 1 | -1 = 1, count: number = ANGLES.length): number {
  return (index + dir + count) % count;
}
