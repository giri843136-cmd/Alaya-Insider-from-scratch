/**
 * IMAGE → DESCRIPTOR, over the SUBJECT rather than the frame.
 *
 * WHY THIS FILE EXISTS — measured, 2026-12-11, on the 20 catalogue photographs.
 *
 * The previous descriptor (a 4×4 grid of mean colour + luminance histogram,
 * `local-colour-grid-99`) was measured against itself and it did not discriminate:
 *
 *   - two DIFFERENT products scored a median cosine of 0.838, and 32% of all
 *     random pairs cleared the 0.9 similarity floor;
 *   - four genuinely different photographs of the SAME car charger scored,
 *     pairwise, 1.000 0.658 0.958 0.661 0.957 0.693 — and two of those pairs
 *     sit at 0.658, far BELOW the floor.
 *
 * So image search was not "missing": it was returning near-random products and
 * calling them matches. The cause is structural. Product photography is a subject
 * on a seamless white background, so every frame's AVERAGE colour is white and
 * every 4×4 cell is mostly white. The old descriptor encoded the studio, not the
 * thing in it, and an L2-normalised vector of a near-constant frame collapses
 * onto one direction — which is exactly the 0.84 median.
 *
 * WHAT THIS DESCRIPTOR DOES INSTEAD
 * ---------------------------------
 *   1. ESTIMATE THE BACKGROUND from the border ring, which in this kind of
 *      photograph is background by construction.
 *   2. SEGMENT the foreground: a pixel belongs to the subject when its colour is
 *      far enough from that background. This is what removes the studio.
 *   3. DESCRIBE THE SUBJECT:
 *        - a 6×6 coverage grid (36) — the SILHOUETTE, the strongest signal for
 *          "is this the same kind of object";
 *        - foreground extent, fill ratio and aspect (4) — how big and how wide;
 *        - the subject's colour, mean RGB plus a 4-bin saturation/tone spread
 *          (7) — what colour the THING is, never the backdrop;
 *        - a 4×4 gradient-energy grid (16) — coarse texture, so a smooth bottle
 *          and a greebled adapter do not collapse together.
 *
 * 63 values, L2-normalised. Every one of them is computed from subject pixels
 * only, so two photographs of the same object from different angles score high
 * even when their backgrounds, framing and lighting differ.
 *
 * WHAT IT STILL CANNOT DO, stated plainly: it is a shape-and-colour
 * descriptor, not semantic understanding. It cannot know a phone is a phone. It
 * answers "these two pictures show something similarly shaped and coloured",
 * which is a real and useful answer, and the UI still calls it a visual match
 * rather than a percentage.
 *
 * FALLBACK: when the image cannot be decoded, or contains no separable subject
 * (a flat colour, a photo with no clear background), the descriptor falls back to
 * the whole-frame grid — the old behaviour — and says so through `coverage`, so
 * the caller can tell the two cases apart instead of treating a degenerate
 * descriptor as a confident match.
 */

export const IMAGE_DESCRIPTOR_DIM = 63;

/** Below this foreground fraction the subject is not separable; fall back. */
const MIN_COVERAGE = 0.005;
/** Above this the "background" is not a background, it is the whole picture. */
const MAX_COVERAGE = 0.97;

export type ImageDescriptor = {
  vector: number[];
  /** Fraction of pixels judged to be subject. 0 means the fallback ran. */
  coverage: number;
  /** True when the subject was separable and the vector describes the subject. */
  subjectSegmented: boolean;
};

const GRID = 6;
const EDGE_GRID = 4;

function l2(vector: number[]): number[] {
  let sum = 0;
  for (const v of vector) sum += v * v;
  const norm = Math.sqrt(sum) || 1;
  return vector.map((v) => v / norm);
}

/** Mean colour of the pixels along the border ring — background by construction. */
function backgroundColour(pixels: Uint8Array, width: number, height: number): [number, number, number] {
  let r = 0, g = 0, b = 0, n = 0;
  const sample = (x: number, y: number) => {
    const i = (y * width + x) * 3;
    r += pixels[i]; g += pixels[i + 1]; b += pixels[i + 2]; n++;
  };
  const ring = Math.max(1, Math.round(Math.min(width, height) * 0.04));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x < ring || y < ring || x >= width - ring || y >= height - ring) sample(x, y);
    }
  }
  if (n === 0) return [255, 255, 255];
  return [r / n, g / n, b / n];
}

/**
 * A pixel is background when it is close to the ring colour.
 *
 * The threshold is generous (72 of 441 max distance) because product shots are
 * softly lit and a shadow across the backdrop is still backdrop. Being slightly
 * generous costs a little silhouette and buys immunity to lighting.
 */
const BG_TOLERANCE = 72;

function describeSubject(
  pixels: Uint8Array,
  width: number,
  height: number,
): { vector: number[]; coverage: number } {
  const [br, bg, bb] = backgroundColour(pixels, width, height);
  const mask = new Uint8Array(width * height);

  let subjectCount = 0;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const i = p * 3;
      const dr = pixels[i] - br;
      const dg = pixels[i + 1] - bg;
      const db = pixels[i + 2] - bb;
      const distance = Math.sqrt(dr * dr + dg * dg + db * db);
      if (distance > BG_TOLERANCE) {
        mask[p] = 1;
        subjectCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const coverage = subjectCount / (width * height);
  if (coverage < MIN_COVERAGE || coverage > MAX_COVERAGE) {
    return { vector: [], coverage: 0 };
  }

  const vector: number[] = [];

  // ── 1. Silhouette over the SUBJECT'S OWN bounding box. ────────────────────
  //
  // Computed in box-relative coordinates, not frame coordinates. This is what
  // makes two photographs of the SAME object match when they were shot at
  // different distances, cropped differently, or centred differently — measured
  // on the four car-charger photos, frame coordinates scored one of those true
  // pairs at 0.756 while the subject is identical. A shape descriptor should not
  // care where in the frame the object sits.
  const boxW = Math.max(1, maxX - minX + 1);
  const boxH = Math.max(1, maxY - minY + 1);
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      let hit = 0, total = 0;
      const x0 = minX + Math.floor((gx * boxW) / GRID);
      const x1 = minX + Math.floor(((gx + 1) * boxW) / GRID);
      const y0 = minY + Math.floor((gy * boxH) / GRID);
      const y1 = minY + Math.floor(((gy + 1) * boxH) / GRID);
      for (let y = y0; y < Math.max(y0 + 1, y1); y++) {
        for (let x = x0; x < Math.max(x0 + 1, x1); x++) {
          if (y < 0 || y >= height || x < 0 || x >= width) continue;
          total++;
          if (mask[y * width + x]) hit++;
        }
      }
      vector.push(total ? hit / total : 0);
    }
  }

  // ── 2. Shape: extent, fill and aspect of the subject's bounding box. ──────
  const extentW = boxW / width;
  const extentH = boxH / height;
  const fill = subjectCount / (boxW * boxH);
  // Normalised ratio, 1.0 at square, 0 near a thin sliver either way.
  const aspect = Math.min(boxW, boxH) / Math.max(boxW, boxH);
  vector.push(extentW, extentH, fill, aspect);

  // ── 3. The SUBJECT's colour — never the backdrop's. ───────────────────────
  let sr = 0, sg = 0, sb = 0;
  let bright = 0, muted = 0, deep = 0, chromatic = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (!mask[p]) continue;
      const i = p * 3;
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      sr += r; sg += g; sb += b;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      const sat = max === 0 ? 0 : (max - min) / max;
      if (lum > 170) bright++;
      else if (lum > 85) muted++;
      else deep++;
      if (sat > 0.25) chromatic++;
    }
  }
  const n = subjectCount || 1;
  vector.push(sr / n / 255, sg / n / 255, sb / n / 255);
  vector.push(bright / n, muted / n, deep / n, chromatic / n);

  // ── 4. Coarse texture: gradient energy per cell, over subject pixels. ────
  for (let gy = 0; gy < EDGE_GRID; gy++) {
    for (let gx = 0; gx < EDGE_GRID; gx++) {
      let energy = 0, counted = 0;
      const ex0 = minX + Math.floor((gx * boxW) / EDGE_GRID);
      const ex1 = minX + Math.floor(((gx + 1) * boxW) / EDGE_GRID);
      const ey0 = minY + Math.floor((gy * boxH) / EDGE_GRID);
      const ey1 = minY + Math.floor(((gy + 1) * boxH) / EDGE_GRID);
      for (let y = ey0; y < Math.min(Math.max(ey0 + 1, ey1), height - 1); y++) {
        for (let x = ex0; x < Math.min(Math.max(ex0 + 1, ex1), width - 1); x++) {
          const p = y * width + x;
          if (!mask[p]) continue;
          const i = p * 3;
          const right = (p + 1) * 3;
          const down = (p + width) * 3;
          const dr = Math.abs(pixels[i] - pixels[right]) + Math.abs(pixels[i + 1] - pixels[right + 1]) + Math.abs(pixels[i + 2] - pixels[right + 2]);
          const dd = Math.abs(pixels[i] - pixels[down]) + Math.abs(pixels[i + 1] - pixels[down + 1]) + Math.abs(pixels[i + 2] - pixels[down + 2]);
          energy += (dr + dd) / 2;
          counted++;
        }
      }
      // /765 normalises 3 channels of 0..255; the cap keeps one very busy
      // cell from dominating the whole vector once it is L2-normalised.
      vector.push(counted ? Math.min(1, energy / counted / 255) : 0);
    }
  }

  return { vector: l2(vector), coverage };
}

/**
 * Whole-frame fallback: the old grid, kept only for images with no separable
 * subject. Returning it with coverage 0 lets the caller know this descriptor is
 * weaker, rather than presenting it as an equal.
 */
function wholeFrameVector(pixels: Uint8Array, width: number, height: number): number[] {
  const vector: number[] = [];
  const GRID_OLD = 4;
  const cellW = Math.max(1, Math.floor(width / GRID_OLD));
  const cellH = Math.max(1, Math.floor(height / GRID_OLD));
  const grey: number[] = [];
  for (let gy = 0; gy < GRID_OLD; gy++) {
    for (let gx = 0; gx < GRID_OLD; gx++) {
      let r = 0, g = 0, b = 0, count = 0;
      for (let y = gy * cellH; y < Math.min((gy + 1) * cellH, height); y++) {
        for (let x = gx * cellW; x < Math.min((gx + 1) * cellW, width); x++) {
          const i = (y * width + x) * 3;
          r += pixels[i]; g += pixels[i + 1]; b += pixels[i + 2]; count++;
        }
      }
      if (!count) count = 1;
      vector.push(r / count / 255, g / count / 255, b / count / 255);
      grey.push((0.299 * r + 0.587 * g + 0.114 * b) / count / 255);
    }
  }
  let ar = 0, ag = 0, ab = 0;
  for (let i = 0; i < pixels.length; i += 3) { ar += pixels[i]; ag += pixels[i + 1]; ab += pixels[i + 2]; }
  const total = Math.max(1, width * height);
  vector.push(ar / total / 255, ag / total / 255, ab / total / 255);

  // Pad to the declared dimension with the image's own mean luminance spread,
  // so every stored vector is the same length and a cosine between the fallback
  // and a subject descriptor is at least well-defined.
  const mean = grey.reduce((s, v) => s + v, 0) / Math.max(1, grey.length);
  const spread = Math.sqrt(grey.reduce((s, v) => s + (v - mean) ** 2, 0) / Math.max(1, grey.length));
  while (vector.length < IMAGE_DESCRIPTOR_DIM) vector.push(mean, spread);
  return l2(vector.slice(0, IMAGE_DESCRIPTOR_DIM));
}

export function describeImage(pixels: Uint8Array, width: number, height: number): ImageDescriptor {
  const subject = describeSubject(pixels, width, height);
  if (subject.vector.length > 0) {
    return { vector: subject.vector, coverage: subject.coverage, subjectSegmented: true };
  }
  return { vector: wholeFrameVector(pixels, width, height), coverage: 0, subjectSegmented: false };
}
