/**
 * ART SLOTS — shared fixtures for the department-art guard suites.
 *
 * Live in `testing/` (not `src/lib/__tests__/`) because jest's testMatch
 * collects every `.ts` under `__tests__`; a helper there would be treated as a
 * suite with no tests and fail the run. `~/testing/*` is already mapped.
 *
 * WHAT CHANGED AND WHY THESE EXIST. Six guard suites pinned the department art
 * as it was delivered in the first package: flat files in
 * `public/images/categories/<file>`, and every one of them in the `image`
 * column at 2400x800 for banners. All three of those facts are now false:
 *
 *   1. the owner's art moved into department folders
 *      (`public/images/categories/beauty/aly00103-…webp`);
 *   2. the slot law (owner ruling 2026-11-23) puts banners in `banner_image`
 *      and never in `image`;
 *   3. the department banners were re-delivered at 4800x1600.
 *
 * The pass was right each time; the pins were describing a tree that had been
 * reorganised. These helpers find the file where it actually is and name the
 * column it actually belongs in, so a future re-upload changes one file instead
 * of six suites.
 */
import fs from 'fs';
import path from 'path';

export type Art = { id: string; file: string; sha256: string };

const ART_ROOT = path.join('public', 'images', 'categories');

/** Every webp under the art tree, keyed by basename. */
function index(): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.webp') && !out.has(e.name)) out.set(e.name, p);
    }
  };
  if (fs.existsSync(ART_ROOT)) walk(ART_ROOT);
  return out;
}

let cache: Map<string, string> | null = null;
/** Absolute path of a delivered file, wherever the owner's folder tree put it. */
export function artPath(file: string): string | null {
  cache ??= index();
  return cache.get(file) ?? null;
}

/** Site-relative URL of a delivered file, or null when it is not on disk. */
export function artUrl(file: string): string | null {
  const p = artPath(file);
  if (!p) return null;
  // `public/...` is the build root, not a URL: the site serves it at `/...`.
  return '/' + p.split(path.sep).slice(1).join('/');
}

export const isBanner = (file: string) => /-department-banner\.webp$|-banner-phone\.webp$|-banner\.webp$/.test(file);

/** `aly00029-gaming-play-category-card.webp` → `gaming-play`. */
export const slugOf = (file: string) =>
  file
    .replace(/^aly\d{5}-/, '')
    .replace(/-department-banner\.webp$|-banner-phone\.webp$|-banner\.webp$|-category-card\.webp$|-subcategory-thumb\.webp$/, '');

/**
 * The delivered dimensions for a slot.
 *
 * DEPARTMENT BANNERS WERE 4800x1600 AND ARE NOW 1920x640 (2026-12-11).
 *
 * The 4800px originals were 1.2-1.6 MB each across 889 files — 233 MB of the
 * repository, which is why hPanel's clone of it timed out after 14 minutes and
 * every deploy failed. Nothing rendered them at 4800: the hero band is
 * `sizes="100vw"` and Next's `deviceSizes` top out at 1920, so the widest
 * derivative any visitor ever received was 1920px. Re-encoding at 1920 (same
 * 3:1 ratio, quality 82, effort 6) took the art tree to 66 MB with no layout
 * change; the delivered-bytes registry was re-pinned with
 * `scripts/repin-art-manifests.mjs`, which is the supported way to record new
 * owner bytes.
 *
 * The two early fashion banners are 1600x533 and are named explicitly rather
 * than widening the rule.
 */
export function expectedDims(file: string): [number, number] {
  if (isBanner(file)) {
    return /^aly000(89|97)-/.test(file) ? [1600, 533] : [1920, 640];
  }
  return /-category-card\.webp$/.test(file) ? [1200, 900] : [800, 800];
}

/** WebP header dimensions, for a buffer. */
export function webpDims(buf: Buffer): { w: number; h: number } {
  const fmt = buf.subarray(12, 16).toString('ascii');
  if (fmt === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
  if (fmt === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  const b = buf.readUInt32LE(21);
  return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 };
}

/**
 * The column an entry belongs in, per the owner's slot law: a 3:1 banner is
 * banner art and can never occupy the 4:3 tile column.
 */
export const slotColumn = (file: string): 'banner_image' | 'image' => (isBanner(file) ? 'banner_image' : 'image');
