/**
 * Image cutout — remove a near-white background from a product photo so the
 * garment/accessory can be pasted onto the illustrated model without a white
 * box.
 *
 * This is deliberately conservative:
 *  - only LOCAL images under this site's public directory are read. No external
 *    URL is ever fetched here — a supplier CDN link stays on the node that
 *    hosts it (an allow-listed link, never a proxy);
 *  - only bright backgrounds are removed. A coloured/tinted photo is served
 *    byte-for-byte as the original, which is honest rather than a fake
 *    transparency;
 *  - a small in-process cache keeps chatty lookouts cheap.
 *
 * Served through /api/looks/cutout and referenced only by the image model.
 * The same sanitation and containment rules the uploads route uses.
 */
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const MAX_SOURCE_BYTES = 8 * 1024 * 1024;
const MAX_OUTPUT_SIDE = 640;

const cache = new Map<string, { until: number; buffer: Buffer }>();
const CACHE_TTL_MS = 30 * 60 * 1000;
const CACHE_MAX = 120;

function withinPublic(image: string): string | null {
  if (typeof image !== 'string') return null;
  const img = image.trim();
  // Local paths only. Absolute (http/https), protocol-relative and resembling
  // paths/traversal are refused before the filesystem is touched.
  if (!img || /^(?:[\w-]+:|\/\/)/i.test(img)) return null;
  if (!img.startsWith('/') || img.includes('..') || img.includes('\\') || img.includes('%')) return null;
  const rel = img.replace(/^\//, '');
  const root = path.resolve(process.cwd(), 'public');
  const resolved = path.resolve(root, rel);
  if (!resolved.startsWith(root + path.sep)) return null;
  return resolved;
}

function safeFile(image: string): string | null {
  const resolved = withinPublic(image);
  if (!resolved) return null;
  try {
    const root = fs.realpathSync(path.join(process.cwd(), 'public'));
    const real = fs.realpathSync(resolved);
    if (!real.startsWith(root + path.sep)) return null;
    const stat = fs.statSync(real);
    if (!stat.isFile() || stat.size > MAX_SOURCE_BYTES || stat.size < 64) return null;
    return real;
  } catch {
    return null;
  }
}

/**
 * Edge flood-fill over near-white pixels, transparent from the edges inward.
 * Interior white stays white — only the bright background around the edges goes.
 */
export function floodCutOut(info: { width: number; height: number }, data: Buffer): Buffer {
  const { width: w, height: h } = info;
  const out = Buffer.from(data);
  const visited = new Uint8Array(w * h);
  const stack: number[] = [];
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + (w - 1));
  const nearWhite = (i: number) =>
    out[i * 4 + 3] > 8 &&
    out[i * 4] > 232 &&
    out[i * 4 + 1] > 231 &&
    out[i * 4 + 2] > 224;
  while (stack.length) {
    const i = stack.pop()!;
    if (visited[i]) continue;
    visited[i] = 1;
    if (!nearWhite(i)) continue;
    out[i * 4 + 3] = 0;
    const y = Math.floor(i / w);
    const x = i % w;
    if (x > 0) stack.push(i - 1);
    if (x < w - 1) stack.push(i + 1);
    if (y > 0) stack.push(i - w);
    if (y < h - 1) stack.push(i + w);
  }
  return out;
}

/** Transparent-background cutout of one local image, or null when it must not be served. */
export async function processCutout(imagePath: string): Promise<{ buffer: Buffer; mime: string } | null> {
  const real = safeFile(imagePath);
  if (!real) return null;

  const cached = cache.get(imagePath);
  if (cached && cached.until > Date.now()) {
    return { buffer: cached.buffer, mime: 'image/webp' };
  }

  try {
    const meta = await sharp(real, { limitInputPixels: 64_000_000 })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const { width: w, height: h, channels } = meta.info;
    if (channels !== 4 || !w || !h) return null;
    const out = floodCutOut(meta.info, meta.data);
    const buffer = await sharp(out, { raw: { width: w, height: h, channels: 4 } })
      .resize(MAX_OUTPUT_SIDE, MAX_OUTPUT_SIDE, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 90, alphaQuality: 92 })
      .toBuffer();
    cache.set(imagePath, { until: Date.now() + CACHE_TTL_MS, buffer });
    if (cache.size > CACHE_MAX) {
      const keep = Math.floor(CACHE_MAX / 2);
      const keys = [...cache.keys()].slice(0, cache.size - keep);
      for (const k of keys) cache.delete(k);
    }
    return { buffer, mime: 'image/webp' };
  } catch {
    return null;
  }
}

/** Serve the original file bytes — the safe fallback for any failure. */
export function originalImage(imagePath: string): { buffer: Buffer; mime: string } | null {
  const real = safeFile(imagePath);
  if (!real) return null;
  try {
    const buffer = fs.readFileSync(real);
    const ext = path.extname(real).toLowerCase();
    const mime =
      { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif' }[ext] || null;
    if (!mime) return null;
    return { buffer, mime };
  } catch {
    return null;
  }
}

/** In-memory hit counters for diagnostics and tests. */
export function _cacheSize(): number {
  return cache.size;
}
