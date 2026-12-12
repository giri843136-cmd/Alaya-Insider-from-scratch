import fs from 'fs';
import path from 'path';
import { ensureMediaStorage, resolveMediaStorage } from './media-storage';

/**
 * Does every image the catalogue references actually exist on THIS deployment?
 *
 * Owner report (2026-11-26): "in workspace images are opening but when i try to
 * open in other devices images are not opening." The catalogue is rendered from
 * a database that travels (seed snapshot, imports), while the FILES travel with
 * the build. A product can therefore reference `/images/…/foo.jpg` on a host
 * that never received it: the page renders, the <img> 404s, and the only
 * evidence is a broken picture on a customer's phone.
 *
 * This walks the references and answers with facts, so the panel can say
 * "3 products point at files that are not here" instead of nobody noticing.
 *
 * Two location families exist and both are checked:
 *   /images/…      → static asset in public/ (ships with the build)
 *   /api/uploads/… → runtime media in uploads/images (gitignored, uploaded per host)
 * Absolute URLs and data URIs are not ours to verify — skipped, never guessed.
 */

export interface MissingImage {
  slug: string;
  path: string;
  kind: 'static' | 'upload';
}

export interface ImageIntegrityReport {
  checked: number;
  productsWithImages: number;
  missing: MissingImage[];
  ok: boolean;
  /**
   * HOW MANY IMAGES EACH PRODUCT ACTUALLY HOLDS (owner, 2026-11-30: "images are
   * stored in media but its not appearing in product details"). A file can be on
   * disk and still be attached to nobody — the two facts are different questions
   * and the panel could only answer the first. These two numbers answer the
   * second: how many products hold more than one image, and the most any one
   * holds. A catalogue where every product holds one image is a DATA problem,
   * not a file problem, and it must not look like a healthy one.
   */
  withMultipleImages: number;
  maxImagesOnOneProduct: number;
}

function classify(ref: string): { kind: 'static' | 'upload'; rel: string } | null {
  const value = (ref || '').trim();
  if (!value.startsWith('/')) return null; // absolute URL / protocol-relative / data URI
  if (value.startsWith('/images/')) return { kind: 'static', rel: value.slice(1) };
  if (value.startsWith('/api/uploads/')) return { kind: 'upload', rel: value.slice('/api/uploads/'.length) };
  return null;
}

/** Resolve a reference against the deployment's real directories. */
function exists(ref: string, root: string): boolean | null {
  const c = classify(ref);
  if (!c) return null;
  try {
    // Static assets are served out of public/ — `/images/x.jpg` is
    // public/images/x.jpg on disk. (Getting this wrong makes every healthy
    // image look broken, which is exactly the false alarm this check must not
    // produce.)
    if (c.kind === 'static') return fs.existsSync(path.join(root, 'public', c.rel));
    // Same containment rule the serving route uses: a bare filename only.
    if (path.basename(c.rel) !== c.rel) return false;
    let uploadDir = path.join(root, 'uploads', 'images');
    if (root === process.cwd()) {
      try { uploadDir = ensureMediaStorage().dir; }
      catch { uploadDir = resolveMediaStorage().dir; }
    }
    return fs.existsSync(path.join(uploadDir, c.rel));
  } catch {
    return false;
  }
}

/**
 * SQL predicate: "this row really carries image data".
 *
 * `products.primary_image` is declared `TEXT DEFAULT ''` and `gallery_images`
 * `TEXT DEFAULT '[]'` (src/lib/schema.ts), so an imported product with no
 * photograph stores EMPTY TEXT, never NULL. A `IS NOT NULL` test is therefore
 * true for every row in the catalogue and selects nothing: on the production
 * catalogue it reports 57,636 products with image data when 2 have a picture,
 * and the "audit your images" screen samples that set, mostly empty rows, and
 * reports health having checked almost no real images.
 *
 * Keep this in one place so the panel, the full audit and the indexer cannot
 * drift apart again.
 */
export const HAS_IMAGE_DATA_SQL =
  "(COALESCE(primary_image, '') <> '' OR (COALESCE(gallery_images, '') <> '' AND COALESCE(gallery_images, '') <> '[]'))";

/**
 * SQL predicate: "the photograph is a file WE HOLD", not a URL on someone else's
 * server.
 *
 * The difference is the whole of photo search. `readProductImage()` reads bytes from
 * this machine — nothing else — so a product whose `primary_image` is a supplier URL
 * can never produce an image vector, however convincingly it renders on the site.
 *
 * The panel used `HAS_IMAGE_DATA_SQL` for this ceiling, so it reported
 * "56,954 of 56,954 have a photograph" in the same breath as "On this server: 0"
 * and a photo bar of 185. Every number was individually sourced and the sentence
 * they made was false: it told the owner photo search was ready when the set it can
 * actually cover was empty.
 *
 * Keep it beside its sibling so the two can never be confused again.
 */
export const HAS_LOCAL_IMAGE_SQL =
  "(primary_image LIKE '/api/uploads/%' OR primary_image LIKE '/images/%' OR primary_image LIKE 'public/%')";

export function checkImageIntegrity(
  rows: Array<{ slug: string; primary_image?: string | null; gallery_images?: string | unknown }>,
  root: string = process.cwd(),
): ImageIntegrityReport {
  const missing: MissingImage[] = [];
  let checked = 0;
  let productsWithImages = 0;
  let withMultipleImages = 0;
  let maxImagesOnOneProduct = 0;

  for (const row of rows) {
    const refs: string[] = [];
    if (row.primary_image) refs.push(String(row.primary_image));

    let gallery: any = row.gallery_images;
    if (typeof gallery === 'string' && gallery.trim()) {
      try {
        gallery = JSON.parse(gallery);
      } catch {
        gallery = null; // a malformed gallery is a data problem, not an image problem
      }
    }
    if (Array.isArray(gallery)) {
      for (const g of gallery) if (typeof g === 'string' && g.trim()) refs.push(g);
    }

    const ours = refs.filter((r) => classify(r) !== null);
    if (ours.length) productsWithImages += 1;
    if (ours.length > 1) withMultipleImages += 1;
    if (ours.length > maxImagesOnOneProduct) maxImagesOnOneProduct = ours.length;

    for (const ref of ours) {
      checked += 1;
      if (exists(ref, root) === false) {
        const c = classify(ref)!;
        missing.push({ slug: row.slug, path: ref, kind: c.kind });
      }
    }
  }

  return { checked, productsWithImages, missing, ok: missing.length === 0, withMultipleImages, maxImagesOnOneProduct };
}
