/**
 * GUARD — the image descriptor must actually discriminate.
 *
 * Every assertion here corresponds to a real defect found while building this
 * feature, none of which a type-checker or a "does it return 200" test would
 * have caught:
 *
 *  1. Sampling raw JPEG bytes gave every image ~0.9996 against every other, so
 *     the ranking was noise dressed as signal.
 *  2. The cache row was written under one model name and read under another, so
 *     the image index was always empty while the admin panel said "21 indexed".
 *  3. The image query was ranked against the TEXT index, comparing two different
 *     vector spaces.
 *  4. finish() ignored the index it was handed and re-resolved the text index.
 */

import fs from 'node:fs';
import path from 'node:path';
import { localImageVector } from '../discovery/provider';
import { cosine } from '../discovery/vector-index';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

const IMAGE_A = 'public/images/products/bo-beosound-a1.jpg';
const IMAGE_B = 'public/images/products/muji-humidifier.jpg';

describe('image descriptor: real pixels, not compressed bytes', () => {
  it('decodes a real JPEG into a deterministic, normalised 63-value descriptor', async () => {
    const bytes = new Uint8Array(fs.readFileSync(IMAGE_A));
    const v1 = await localImageVector(bytes);
    const v2 = await localImageVector(bytes);
    expect(v1).toHaveLength(63);
    expect(v1).toEqual(v2);
    const norm = Math.sqrt(v1.reduce((s, x) => s + x * x, 0));
    expect(norm).toBeCloseTo(1, 5);
  });

  it('an image is exactly itself — self-similarity is 1', async () => {
    const v = await localImageVector(new Uint8Array(fs.readFileSync(IMAGE_A)));
    expect(cosine(v, v)).toBeCloseTo(1, 5);
  });

  it('REGRESSION: two different products do not score near-identical', async () => {
    // The raw-byte version scored these ~0.9996. If that regresses, the whole
    // feature silently becomes "return everything, in arbitrary order".
    const a = await localImageVector(new Uint8Array(fs.readFileSync(IMAGE_A)));
    const b = await localImageVector(new Uint8Array(fs.readFileSync(IMAGE_B)));
    expect(cosine(a, b)).toBeLessThan(0.99);
  });

  it('REGRESSION: a re-encoded, downscaled copy still matches its original', async () => {
    // A shopper's photo is never byte-identical to a catalogue image. The
    // descriptor must survive re-encoding, or the feature would only work when
    // the exact catalogue file is uploaded.
    //
    // Note the earlier version of this test TRUNCATED the file to simulate
    // damage. That makes the JPEG undecodable, which correctly falls back to the
    // 32-bin histogram — testing the fallback rather than the descriptor. A real
    // re-encode keeps the file valid, so sharp is used here.
    const sharpMod: any = await import('sharp');
    const sharp = sharpMod.default ?? sharpMod;
    const recompressed = new Uint8Array(
      await sharp(Buffer.from(fs.readFileSync(IMAGE_A)))
        .resize(400, 400, { fit: 'inside' })
        .jpeg({ quality: 60 })
        .toBuffer(),
    );

    const original = await localImageVector(new Uint8Array(fs.readFileSync(IMAGE_A)));
    const copy = await localImageVector(recompressed);
    expect(copy).toHaveLength(63);

    // Same image after lossy re-encode must stay far closer to itself than a
    // different product is.
    const other = await localImageVector(new Uint8Array(fs.readFileSync(IMAGE_B)));
    expect(cosine(original, copy)).toBeGreaterThan(cosine(original, other));
    expect(cosine(original, copy)).toBeGreaterThan(0.95);
  });

  it('garbage input degrades instead of throwing', async () => {
    const junk = new Uint8Array(2000).map((_, i) => (i * 7) % 256);
    const v = await localImageVector(junk);
    expect(Array.isArray(v)).toBe(true);
    expect(v.length).toBeGreaterThan(0);
  });

  it('an empty input does not throw', async () => {
    await expect(localImageVector(new Uint8Array(0))).resolves.toBeDefined();
  });
});

describe('image index: the cache key names the model that wrote it', () => {
  it('REGRESSION: rows are written under the embedder-reported provider/model', () => {
    const src = read('src/lib/discovery/vector-index.ts');
    // The bug: cachePut('image', slug, callerProvider, callerModel, …) while the
    // embedder stamped a different model, so nothing ever read the row back.
    expect(src).toMatch(/cachePut\('image', row\.slug, r\.provider, r\.model/);
    expect(src).not.toMatch(/cachePut\('image', row\.slug, provider, model/);
    // The text path had the same latent bug for Gemini→local degradation. It now
    // runs through a `write()` helper (batching rewrite, 2026-12-12), so the
    // assertion names the WRITE itself rather than its position in a loop — the
    // rule being protected is "the embedder's reported provider/model is what
    // gets stored", which is true of the helper and was never about the loop.
    expect(src).toMatch(/cachePut\('text', m\.subject, r\.provider, r\.model/);
    // And the loop must actually go through that helper, or the rule is moot.
    expect(src).toMatch(/cachePut\('text', m\.subject/, );
    expect(src).toMatch(/write\(chunk\[j\], r\)|write\(m, await embed\(m\.text\)\)/);
  });

  it('the image model name is not the text model name', () => {
    const src = read('src/lib/discovery/provider.ts');
    // The old name is mentioned only in the comment recording WHY it changed.
    expect(src).not.toMatch(/const LOCAL_IMAGE_MODEL = 'local-colour-grid-99'/);
    // A vision descriptor must not be cached under the text descriptor's name.
    // The name now lives in one constant (LOCAL_IMAGE_MODEL) so the admin panel
    // and the embedder cannot drift apart; assert both the constant's value and
    // that the image path is the thing using it.
    expect(src).toMatch(/const LOCAL_IMAGE_MODEL = 'local-subject-shape-63'/);
    const imageFn = src.slice(src.indexOf('export async function embedImage'));
    expect(imageFn).toContain('LOCAL_IMAGE_MODEL');
    expect(imageFn).not.toContain('local-hash-');
  });
});

describe('image search: right index, right space', () => {
  it('REGRESSION: an image query ranks against the IMAGE index', () => {
    const src = read('src/lib/discovery/search.ts');
    expect(src).toContain('getImageIndex(');
    // finish() must accept the index it is given rather than re-resolving text.
    expect(src).toMatch(/opts\.index \?\? getIndex\(/);
    // And the image path must pass it through.
    const imageFn = src.slice(src.indexOf('export async function discoverByImage'));
    expect(imageFn).toContain('index,');
  });

  it('the image and text indexes are separate maps', () => {
    const src = read('src/lib/discovery/vector-index.ts');
    expect(src).toContain('const imageMemo');
    expect(src).toContain('const memo');
  });

  it('an image path cannot read an arbitrary file', () => {
    const src = read('src/lib/discovery/vector-index.ts');
    // Traversal guard plus an allow-list of the two real storage shapes.
    expect(src).toMatch(/full\.startsWith\(root \+ path\.sep\)/);
    expect(src).toContain("startsWith('/images/')");
    expect(src).toContain("startsWith('/api/uploads/')");
  });
});

describe('catalogue image reading is confined to the public root', () => {
  const root = `${process.cwd()}/public`;

  it('refuses traversal shapes before the path is even built', async () => {
    const { readProductImage } = await import('../discovery/vector-index');
    for (const bad of [
      '/images/../../etc/passwd',
      '/images/./secret.jpg',
      '/images/a/../../b.jpg',
      '/images\\..\\..\\etc\\passwd',
      '/images/a\u0000.jpg',
    ]) {
      await expect(readProductImage(bad)).resolves.toBeNull();
    }
  });

  it('refuses any prefix other than the two real storage shapes', async () => {
    const { readProductImage } = await import('../discovery/vector-index');
    for (const bad of ['/etc/passwd', 'public/images/a.jpg', '/../public/images/a.jpg']) {
      await expect(readProductImage(bad)).resolves.toBeNull();
    }
  });

  it('still reads a genuine catalogue image', async () => {
    const { readProductImage } = await import('../discovery/vector-index');
    const got = await readProductImage('/images/products/bo-beosound-a1.jpg');
    expect(got).not.toBeNull();
    expect(got!.bytes.length).toBeGreaterThan(1000);
    expect(got!.mime).toBe('image/jpeg');
    // And the bytes really came from inside the public root.
    expect(fs.existsSync(`${root}/images/products/bo-beosound-a1.jpg`)).toBe(true);
  });
});

/**
 * GUARD — the image backfill must spend its budget on rows that have a picture.
 *
 * `products.primary_image` is `TEXT DEFAULT ''`, so most rows have no image. The
 * backfill used to select the whole published catalogue and then discover, row
 * by row, that there was nothing to embed. With 20 illustrated products out of
 * 57,636, a "backfill 40" pass embedded nothing and the missing-count never
 * moved — the index looked permanently broken.
 *
 * The scan is now restricted to rows that really carry an image, using the same
 * predicate the health panel counts with, so the remaining-work number and the
 * work actually attempted describe the same set.
 */
describe('image backfill targets only illustrated products', () => {
  it('selects the same set the health panel counts', async () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Database = require('better-sqlite3');
    const { HAS_IMAGE_DATA_SQL } = require('../image-integrity');
    const db = new Database(':memory:');
    db.exec(
      "CREATE TABLE products (id TEXT, slug TEXT, primary_image TEXT DEFAULT '', gallery_images TEXT DEFAULT '[]', status TEXT, deleted_at TEXT)",
    );
    const ins = db.prepare('INSERT INTO products (id, slug, primary_image, gallery_images, status) VALUES (?,?,?,?,?)');
    for (let i = 0; i < 500; i += 1) ins.run(`p${i}`, `slug-${i}`, '', '[]', 'published');
    ins.run('real-1', 'real-1', '/images/products/a.jpg', '[]', 'published');
    ins.run('real-2', 'real-2', '', '["/images/products/b.jpg"]', 'published');
    ins.run('archived', 'archived', '/images/products/c.jpg', '[]', 'archived');

    const rows = db
      .prepare(
        `SELECT id FROM products WHERE status = 'published' AND deleted_at IS NULL AND ${HAS_IMAGE_DATA_SQL} ORDER BY id`,
      )
      .all() as { id: string }[];
    expect(rows.map((r) => r.id)).toEqual(['real-1', 'real-2']);
    db.close();
  });

  it('a pass over a mostly-empty catalogue still finds the illustrated rows', async () => {
    // The scan limit must also be large enough for the real catalogue: at
    // 57,636 products a 20,000-row cap meant later rows were never reachable.
    const source = fs.readFileSync(path.join(process.cwd(), 'src/lib/discovery/vector-index.ts'), 'utf8');
    const match = /function backfillScanLimit\(\): number \{\s*return Math\.max\(MAX_CANDIDATES, ([\d_]+)\);/.exec(source);
    expect(match).not.toBeNull();
    const limit = Number(String(match![1]).replace(/_/g, ''));
    expect(limit).toBeGreaterThan(57636);
  });
});
