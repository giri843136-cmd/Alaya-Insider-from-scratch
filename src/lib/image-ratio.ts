import { openSync, readSync, closeSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * Server-side intrinsic-size probe for the local art under /public.
 *
 * WHY THIS EXISTS (owner report, 2026-11-21: "all images are cropped"): every
 * frame on the site pins its own aspect ratio and paints the photo with
 * `object-fit: cover`, so any art whose ratio differs from its frame loses
 * pixels — a 3:1 department banner in a 16:9 slot loses ~40% of its width, a
 * 4:3 product in a square tile loses its edges. The frames were guesses; the
 * art is the authority.
 *
 * This helper reads the first block of the file (header only — no decode, no
 * sharp, no network) and returns the true `{w, h}`. Components then set the
 * frame's `aspect-ratio` from the art itself, so `cover` has nothing to crop.
 * Results are memoised per process; a miss is cached as `null` so a broken
 * path costs one `stat`, not one per render.
 *
 * Supported: WebP (VP8 / VP8L / VP8X), JPEG (SOF0-15), PNG (IHDR), GIF, AVIF
 * (ispe box), SVG (viewBox / width-height). Anything else returns null and the
 * caller keeps its documented fallback ratio.
 */
export interface ImageRatio {
  w: number;
  h: number;
}

const cache = new Map<string, ImageRatio | null>();

const HEADER_BYTES = 64 * 1024;

function parse(buffer: Buffer): ImageRatio | null {
  // ── WebP ──────────────────────────────────────────────────────────────
  if (buffer.length > 30 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buffer.toString('ascii', 12, 16);
    if (chunk === 'VP8X') {
      return {
        w: 1 + buffer.readUIntLE(24, 3),
        h: 1 + buffer.readUIntLE(27, 3),
      };
    }
    if (chunk === 'VP8 ') {
      return {
        w: buffer.readUInt16LE(26) & 0x3fff,
        h: buffer.readUInt16LE(28) & 0x3fff,
      };
    }
    if (chunk === 'VP8L') {
      const bits = buffer.readUInt32LE(21);
      return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
    }
    return null;
  }

  // ── PNG ───────────────────────────────────────────────────────────────
  if (buffer.length > 24 && buffer.readUInt32BE(0) === 0x89504e47) {
    return { w: buffer.readUInt32BE(16), h: buffer.readUInt32BE(20) };
  }

  // ── GIF ───────────────────────────────────────────────────────────────
  if (buffer.length > 10 && buffer.toString('ascii', 0, 3) === 'GIF') {
    return { w: buffer.readUInt16LE(6), h: buffer.readUInt16LE(8) };
  }

  // ── JPEG ──────────────────────────────────────────────────────────────
  if (buffer.length > 4 && buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buffer[offset + 1];
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      const length = buffer.readUInt16BE(offset + 2);
      const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof) {
        return { w: buffer.readUInt16BE(offset + 7), h: buffer.readUInt16BE(offset + 5) };
      }
      if (length < 2) return null;
      offset += 2 + length;
    }
    return null;
  }

  // ── AVIF / HEIF (ispe box) ────────────────────────────────────────────
  const ispe = buffer.indexOf('ispe');
  if (ispe > 0 && ispe + 16 <= buffer.length) {
    return { w: buffer.readUInt32BE(ispe + 8), h: buffer.readUInt32BE(ispe + 12) };
  }

  // ── SVG ───────────────────────────────────────────────────────────────
  const head = buffer.toString('utf8', 0, Math.min(buffer.length, 2048));
  if (head.includes('<svg')) {
    const viewBox = head.match(/viewBox=["']([\d.\s-]+)["']/);
    if (viewBox) {
      const parts = viewBox[1].trim().split(/[\s,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) return { w: parts[2], h: parts[3] };
    }
    const w = head.match(/\swidth=["']([\d.]+)/);
    const h = head.match(/\sheight=["']([\d.]+)/);
    if (w && h) return { w: Number(w[1]), h: Number(h[1]) };
  }

  return null;
}

/** Intrinsic size of a public asset (`/images/...`) or null when unknown. */
export function imageRatio(src: string | null | undefined): ImageRatio | null {
  if (!src || typeof src !== 'string' || !src.startsWith('/')) return null;
  const key = src.split('?')[0];
  const hit = cache.get(key);
  if (hit !== undefined) return hit;

  let out: ImageRatio | null = null;
  try {
    const file = path.join(process.cwd(), 'public', key);
    const size = statSync(file).size;
    if (size > 0) {
      const length = Math.min(size, HEADER_BYTES);
      const buffer = Buffer.alloc(length);
      const fd = openSync(file, 'r');
      try {
        readSync(fd, buffer, 0, length, 0);
      } finally {
        closeSync(fd);
      }
      out = parse(buffer);
    }
  } catch {
    out = null;
  }
  cache.set(key, out);
  return out;
}

/**
 * The CSS `aspect-ratio` value for a frame that must show `src` whole.
 * Falls back to the caller's documented ratio when the file is unknown, so a
 * missing asset degrades to today's layout instead of collapsing the box.
 */
export function frameRatio(src: string | null | undefined, fallback: string): string {
  const ratio = imageRatio(src);
  if (!ratio || !ratio.w || !ratio.h) return fallback;
  return `${ratio.w} / ${ratio.h}`;
}
