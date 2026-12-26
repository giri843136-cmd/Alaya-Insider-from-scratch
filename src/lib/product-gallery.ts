/**
 * THE PRODUCT'S IMAGES — one list, one limit (owner, 2026-11-30).
 *
 * "some products as 4 images but its showing only 2 images please fix it buddy.
 *  keep maximum images per product is 6"
 *
 * THE DEFECT. The importer split `gallery_images` on the pipe character only.
 * A spreadsheet cell that lists three Drive links one per LINE — or separates
 * them with a comma or a semicolon, which is just as natural to type — arrived
 * as ONE string. The row imported, and the page showed the primary image plus
 * that single blurry "path" and nothing else: 4 images in the file, 2 in the
 * rail.
 *
 * THE RULE. An image cell is a LIST of image addresses, and the shape of the
 * separator is the spreadsheet's business, not ours. Split on a pipe, comma,
 * semicolon, tab, newline or plain space — none of those can occur unescaped
 * inside a URL or a site path — drop empties, de-duplicate in order, and keep
 * at most six for the product (the primary image counts as one).
 *
 * The same expansion runs when the page READS a row, so products imported
 * before this fix show every image they stored without being re-imported.
 */

import { imageMatchesSlug, mpIdFromUrl } from './mp-id';

/** Owner ruling: a product shows at most six images, the primary included. */
export const MAX_PRODUCT_IMAGES = 6;

/** How many gallery entries a product may carry next to its primary image. */
export const MAX_GALLERY_IMAGES = MAX_PRODUCT_IMAGES - 1;

/**
 * Split one cell into image addresses. Only separators are honoured; the
 * addresses themselves are never rewritten, trimmed of their query string, or
 * reordered.
 */
export function splitImageCell(value: unknown): string[] {
  if (typeof value !== 'string') return [];
  const text = value.replace(/\u00a0/g, ' ');
  if (!text.trim()) return [];
  return text
    .split(/[|,;]+|\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Flatten a stored `gallery_images` value — an array, a JSON string, an array
 * whose members each hold several addresses, or a double-encoded string — into
 * the ordered list of addresses it actually names.
 */
export function expandImageList(raw: unknown): string[] {
  let value: unknown = raw;
  // Defensive: fresh rows are arrays, imported ones are JSON strings, and a
  // few older rows are double-encoded (a JSON string of a JSON string).
  for (let i = 0; i < 2 && typeof value === 'string'; i++) {
    const text = (value as string).trim();
    if (!text) return [];
    try {
      value = JSON.parse(text);
    } catch {
      // Not JSON — a bare, separator-joined string. Let the splitter read it.
      return splitImageCell(text);
    }
  }
  const parts = Array.isArray(value) ? value : [value];
  const out: string[] = [];
  for (const part of parts) out.push(...splitImageCell(part));
  return out;
}

/** De-duplicate, keeping first occurrence order. */
export function uniqueImages(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (!item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

/**
 * The images a product page shows: its own photograph first, then the gallery,
 * never a duplicate, never more than six.
 */
export function productGalleryImages(
  primaryImage: unknown,
  galleryImages: unknown,
  slug: unknown = '',
  accept: (url:string)=>boolean = ()=>true,
): string[] {
  const primary = typeof primaryImage === 'string' ? primaryImage.trim() : '';
  const gallery = expandImageList(galleryImages);
  // Never show another product's photograph: an image whose MP id
  // disagrees with the slug's MP id is dropped (see mp-id.ts). A slug
  // with no MP id, or an image without one, cannot be proven wrong.
  const slugText = typeof slug === 'string' ? slug : '';
  const keep = (image: string) => !mpIdFromUrl(image) || imageMatchesSlug(image, slugText);
  return uniqueImages([primary, ...gallery]).filter(image=>keep(image)&&accept(image)).slice(0, MAX_PRODUCT_IMAGES);
}

/**
 * The gallery addresses a row will store — every address the cell names, in
 * order, de-duplicated, at most five so the product never exceeds six. A cell
 * that repeats the primary image keeps that repetition: nothing the row wrote
 * is dropped, and the page de-duplicates when it renders.
 *
 * WHAT THE PRIMARY COSTS (fixed 2026-12-11). This took the first five entries of
 * the cell as-is, so when the cell's first entry WAS the primary — which is how
 * a normal product feed writes its gallery, primary first — one of the five
 * gallery slots was spent repeating a photograph already on the page, and the
 * row's LAST real view was silently dropped. A six-image listing stored five.
 *
 * So the primary is skipped before the cap is applied: the gallery holds five
 * views that are NOT the primary when the row offers them, and still falls back
 * to the primary-first order when nothing else is left (a one-image product
 * keeps its single address, which the page renders as the primary anyway).
 */
export function galleryForStorage(primaryImage: string, galleryCell: unknown): string[] {
  const all = uniqueImages(expandImageList(galleryCell));
  const primary = typeof primaryImage === 'string' ? primaryImage.trim() : '';
  if (!primary) return all.slice(0, MAX_GALLERY_IMAGES);

  const others = all.filter((image) => image !== primary);
  // Nothing but the primary: keep the row's own first address so the stored
  // gallery is never empty for a product that has a photograph.
  if (others.length === 0) return all.slice(0, MAX_GALLERY_IMAGES);
  return others.slice(0, MAX_GALLERY_IMAGES);
}
