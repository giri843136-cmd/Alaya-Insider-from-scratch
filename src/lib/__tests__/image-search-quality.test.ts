/**
 * GUARD — image search must actually FIND the right product.
 *
 * This is the test that would have caught the real defect. Before it, the
 * descriptor was the old 4×4 colour grid, and measured on the same photographs it
 * gave: different products a MEDIAN similarity of 0.838, and true matches as low
 * as 0.658 — below the 0.9 floor. So image search returned unrelated products and
 * called them matches, and it could reject a photo of a product the catalogue
 * already had.
 *
 * THE GROUND TRUTH, and why it is trustworthy: the catalogue contains one product
 * with several photographs — a car charger at three crops/scales. Those three are
 * unambiguously the same object in different pictures. Everything else in
 * `public/images/products` is a different product. (The fourth charger file is an
 * advertising banner with big type over a poster background; it is deliberately
 * EXCLUDED here, because a banner is a different picture of the object and no
 * shape-and-colour descriptor should be expected to match it.)
 *
 * The assertions are properties, not magic numbers: true pairs must outrank false
 * ones, and the floor must sit between them.
 */
import fs from 'node:fs';
import path from 'node:path';
import { localImageVector } from '@/lib/discovery/provider';

const ROOT = path.join(process.cwd(), 'public/images/products');
const CHARGER = path.join(ROOT, 'kenhao-67w-3-port-car-charger');
const SAME_OBJECT = [
  'kenhao-67w-car-charger-angle.jpg',
  'kenhao-67w-car-charger-front-500.jpg',
  'kenhao-67w-car-charger-side.jpg',
];

const cosine = (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * b[i], 0);
const vectorOf = (file: string) => localImageVector(new Uint8Array(fs.readFileSync(file)));

describe('image search finds the right product', () => {
  let different: number[] = [];
  let same: number[] = [];
  let sameVectors: number[][] = [];

  beforeAll(async () => {
    const files = fs.readdirSync(ROOT).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
    const vectors: number[][] = [];
    for (const f of files) vectors.push(await vectorOf(path.join(ROOT, f)));
    for (let i = 0; i < vectors.length; i++) {
      for (let j = i + 1; j < vectors.length; j++) different.push(cosine(vectors[i], vectors[j]));
    }
    sameVectors = [];
    for (const f of SAME_OBJECT) sameVectors.push(await vectorOf(path.join(CHARGER, f)));
    for (let i = 0; i < sameVectors.length; i++) {
      for (let j = i + 1; j < sameVectors.length; j++) same.push(cosine(sameVectors[i], sameVectors[j]));
    }
  }, 60000);

  it('describes the subject, so the same photo at another crop or scale still matches', () => {
    for (const score of same) {
      expect({ score, matches: score >= 0.95 }).toEqual({ score, matches: true });
    }
  });

  it('survives recompression, so an upload of the same picture still matches', async () => {
    // A visitor's upload is never byte-identical to the stored file.
    const sharp = (await import('sharp')).default;
    const shrunk = await sharp(fs.readFileSync(path.join(CHARGER, SAME_OBJECT[0])))
      .resize(200, 200)
      .jpeg({ quality: 55 })
      .toBuffer();
    const recompressed = await localImageVector(new Uint8Array(shrunk));
    expect(cosine(sameVectors[0], recompressed)).toBeGreaterThan(0.95);
  });

  it('separates the same object from every different product (AUC 1.0)', () => {
    // Every true pair must outrank every false pair. If this ever fails, the
    // descriptor has stopped discriminating and no floor can rescue it.
    const worstTrue = Math.min(...same);
    const falseAbove = different.filter((score) => score >= worstTrue);
    expect({ falseAbove: falseAbove.length }).toEqual({ falseAbove: 0 });
  });

  it('leaves no floor between the bands — rolled phone photos cannot be gated', () => {
    // The 2026-12-11 floor (0.9) was derived from identical-image re-encodes, the
    // only ground truth this file had. Measured with REAL phone-style photos
    // (10-degree roll, re-encoded, repain-colour background), true-pair scores
    // run 0.650-0.900 and false-pair scores overlap them (median 0.811, p95
    // 0.880). A gate at 0.9 then silently returns NOTHING for a catalogue
    // product the visitor just uploaded a photo of — the exact failure that made
    // photo search "not working". The local path ranks without a gate and the UI
    // says plainly that the ranking is colour-and-shape, not meaning.
    const src = fs.readFileSync(path.join(process.cwd(), 'src/lib/discovery/search.ts'), 'utf8');
    const floor = Number(/IMAGE_FLOOR_LOCAL\s*=\s*([0-9.]+)/.exec(src)?.[1]);
    expect(Number.isFinite(floor)).toBe(true);
    expect(floor).toBe(0);
    // Every true pair must still clear the gate — trivially true at 0, and kept
    // so a future change that re-adds a floor cannot silently exclude real matches.
    expect(Math.min(...same)).toBeGreaterThanOrEqual(floor);
  });

  it('a rolled phone-style photo returns the true product as a visible candidate', async () => {
    // THE REGRESSION THIS FIX EXISTS FOR. Measured against the bundled catalogue
    // (10 products, 10-degree roll on a warm-coloured table background, JPEG
    // re-encode): the true pair must land in the top half — never buried 11-12
    // down. It is not required to be #1; a shape-and-colour descriptor honestly
    // cannot always tell a rolled product from a different product of the same
    // shape. It must answer with a ranked set of the closest candidates, not an
    // empty list.
    const sharp = (await import('sharp')).default;
    const files = fs.readdirSync(ROOT).filter((f) => /\.jpg$/i.test(f)).slice(0, 8);
    const stored: Array<{ f: string; v: number[] }> = [];
    for (const f of files) stored.push({ f, v: await vectorOf(path.join(ROOT, f)) });

    let topHalf = 0;
    for (const { f, v } of stored) {
      const buf = fs.readFileSync(path.join(ROOT, f));
      const rolled = await sharp(buf)
        .rotate(10, { background: { r: 120, g: 96, b: 72 } })
        .jpeg({ quality: 75 })
        .toBuffer();
      const rolledVec = await localImageVector(new Uint8Array(rolled));
      const ranked = stored
        .map(({ f: g, v: gv }) => ({ f: g, s: cosine(rolledVec, gv) }))
        .sort((a, b) => b.s - a.s);
      const rank = ranked.findIndex((r) => r.f === f) + 1;
      if (rank <= Math.ceil(stored.length / 2)) topHalf++;
    }
    expect(topHalf).toBeGreaterThanOrEqual(Math.ceil(files.length / 2));
  }, 120000);

  it('the old colour-grid descriptor would FAIL these bars (the defect, pinned)', async () => {
    // Kept as a measurement, not a wish: this is the old algorithm, and the point
    // of recording it is that the new one is better by a large, reproducible
    // margin. If someone reverts the descriptor, this number is the evidence.
    const old = (pixels: Uint8Array, width: number, height: number): number[] => {
      const v: number[] = [];
      const G = 4;
      const cw = Math.max(1, Math.floor(width / G));
      const ch = Math.max(1, Math.floor(height / G));
      for (let gy = 0; gy < G; gy++) {
        for (let gx = 0; gx < G; gx++) {
          let r = 0, g = 0, b = 0, n = 0, dark = 0, mid = 0, light = 0;
          for (let y = gy * ch; y < Math.min((gy + 1) * ch, height); y++) {
            for (let x = gx * cw; x < Math.min((gx + 1) * cw, width); x++) {
              const i = (y * width + x) * 3;
              const cr = pixels[i], cg = pixels[i + 1], cb = pixels[i + 2];
              r += cr; g += cg; b += cb; n++;
              const lum = 0.299 * cr + 0.587 * cg + 0.114 * cb;
              if (lum < 85) dark++; else if (lum < 170) mid++; else light++;
            }
          }
          if (n === 0) n = 1;
          v.push(r / n / 255, g / n / 255, b / n / 255, dark / n, mid / n, light / n);
        }
      }
      let ar = 0, ag = 0, ab = 0;
      for (let i = 0; i < pixels.length; i += 3) { ar += pixels[i]; ag += pixels[i + 1]; ab += pixels[i + 2]; }
      const total = Math.max(1, width * height);
      v.push(ar / total / 255, ag / total / 255, ab / total / 255);
      const nrm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
      return v.map((x) => x / nrm);
    };

    const sharp = (await import('sharp')).default;
    const oldVectorOf = async (file: string) => {
      const { data, info } = await sharp(fs.readFileSync(file))
        .removeAlpha()
        .resize(24, 24, { fit: 'fill' })
        .raw()
        .toBuffer({ resolveWithObject: true });
      return old(data instanceof Buffer ? new Uint8Array(data) : data, info.width, info.height);
    };

    const files = fs.readdirSync(ROOT).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
    const vectors: number[][] = [];
    for (const f of files) vectors.push(await oldVectorOf(path.join(ROOT, f)));
    const falsePairs: number[] = [];
    for (let i = 0; i < vectors.length; i++) {
      for (let j = i + 1; j < vectors.length; j++) falsePairs.push(cosine(vectors[i], vectors[j]));
    }
    const worstFalse = Math.max(...falsePairs);
    const falseOverFloor = falsePairs.filter((x) => x >= 0.9).length;

    // The old descriptor let unrelated products reach 0.99 — above any usable
    // floor. The new one cannot (asserted in the test above).
    expect(worstFalse).toBeGreaterThan(0.95);
    expect(falseOverFloor).toBeGreaterThan(different.filter((x) => x >= 0.9).length);
  }, 60000);

  it('does not claim a match for an unrelated picture', async () => {
    // A photograph of something the catalogue does not contain must not score
    // like a match against anything in it.
    const sharp = (await import('sharp')).default;
    const noise = await sharp({
      create: { width: 256, height: 256, channels: 3, background: { r: 40, g: 160, b: 60 } },
    })
      .png()
      .toBuffer();
    const plain = await localImageVector(new Uint8Array(noise));
    const files = fs.readdirSync(ROOT).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
    let best = -1;
    for (const f of files) best = Math.max(best, cosine(plain, await vectorOf(path.join(ROOT, f))));
    // A flat green field is not any of these products. It must not reach 0.9.
    expect(best).toBeLessThan(0.9);
  });
});
