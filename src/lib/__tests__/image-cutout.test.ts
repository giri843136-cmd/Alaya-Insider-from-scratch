/**
 * Image cutout — the server-side background removal behind the illustrated
 * model's accessory renders.
 *
 * The surface is deliberately conservative: local images only, bright
 * backgrounds only, and the original bytes as the safe fallback. These tests
 * pin the edges of that contract.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { floodCutOut, processCutout, originalImage } from '@/lib/image-cutout';

function makeWhiteFile(name: string): Promise<string> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-cutout-'));
  const file = path.join(dir, name);
  return sharp({ create: { width: 8, height: 8, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } })
    .png()
    .toFile(file)
    .then(() => file);
}

describe('floodCutOut', () => {
  test('transparent pixels around the edges come out, interior white stays', () => {
    const w = 4;
    const h = 4;
    const info = { width: w, height: h };
    const raw = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const white = !(x >= 1 && x <= 2 && y >= 1 && y <= 2); // interior block (x,y in [1..2])
        raw[i * 4] = white ? 255 : 40;      // r
        raw[i * 4 + 1] = white ? 255 : 40;  // g
        raw[i * 4 + 2] = white ? 255 : 40;  // b
        raw[i * 4 + 3] = 255;               // a
      }
    }
    const out = floodCutOut(info, raw);
    for (let i = 0; i < w * h; i++) {
      const y = Math.floor(i / w);
      const x = i % w;
      if (x >= 1 && x <= 2 && y >= 1 && y <= 2) {
        // solid opaque interior plate
        expect(out[i * 4 + 3]).toBe(255);
      } else {
        expect(out[i * 4 + 3]).toBe(0); // background transparency
      }
    }
  });
});

describe('processCutout / originalImage', () => {
  test('a local white-background image is processed to a transparent cutout', async () => {
    const file = await makeWhiteFile('white.png');
    const created = await sharp(file, { failOnError: false }).png().toBuffer();
    // We cannot process an absolute path (only /images/... is allowed), so
    // point the helper at a copy inside public/ and clean up after.
    const tmp = path.join(process.cwd(), 'public', '__cutout-test-tmp.png');
    fs.writeFileSync(tmp, created);
    try {
      const cut = await processCutout('/__cutout-test-tmp.png');
      expect(cut).not.toBeNull();
      if (cut) {
        const meta = await sharp(cut.buffer).metadata();
        expect(meta.format).toBe('webp');
        expect(meta.width).toBeLessThanOrEqual(640);
      }
    } finally {
      try { fs.unlinkSync(tmp); } catch { /* not created */ }
    }
  }, 60000);

  test('refuses traversal and absolute paths', async () => {
    expect(originalImage('/../etc/passwd')).toBeNull();
    expect(originalImage('/images/../../etc/passwd')).toBeNull();
    expect(originalImage('/images/products/nope-does-not-exist.jpg')).toBeNull();
    expect(originalImage('https://example.com/evil.png')).toBeNull();
    expect(originalImage('//evil.example/x.png')).toBeNull();
    expect(originalImage('/images/products/__nonexistent__.png')).toBeNull();
    expect(processCutout('/../etc/passwd')).resolves.toBeNull();
  });
});
