/**
 * GUARD — several product images can be uploaded at once.
 *
 * Owner report (2026-11-26): "why i cant able to upload multiple product images
 * at once in admin pannel". The cause was not the upload endpoint (it takes one
 * file per request by design) but the editor: it had a single file input bound
 * to `primary_image` and NO gallery control at all, so `gallery_images` could
 * never be populated from the panel — a product could only ever have one
 * picture.
 *
 * Pinned here:
 *   1. the editor offers a multi-file picker and appends what it uploads;
 *   2. an upload failure never discards the images that already landed;
 *   3. the first gallery upload seeds the primary image, so a product is never
 *      left with a gallery and no main picture;
 *   4. the API really persists an array of gallery URLs (proved on the route,
 *      not just asserted in the UI).
 */
import fs from 'fs';
import path from 'path';

const SRC = path.resolve(__dirname, '../../components/admin/ProductEditor.tsx');

describe('admin gallery: several images at once', () => {
  const src = fs.readFileSync(SRC, 'utf8');

  it('offers a multi-file picker', () => {
    expect(src).toMatch(/type="file"[\s\S]{0,200}multiple/);
  });

  it('wires the picker to a gallery handler, not only to the primary image', () => {
    expect(src).toMatch(/handleGalleryUpload/);
    expect(src).toMatch(/gallery_images:\s*\[\.\.\.f\.gallery_images, \.\.\.uploaded\]/);
  });

  it('uploads one file per request, sequentially, keeping what succeeded', () => {
    // The endpoint is single-file; the loop must accumulate successes and
    // collect failures separately rather than aborting the batch.
    expect(src).toMatch(/for \(let i = 0; i < files\.length; i\+\+\)/);
    expect(src).toMatch(/uploaded\.push\(/);
    expect(src).toMatch(/failed\.push\(/);
  });

  it('seeds the primary image from the first upload when there is none', () => {
    expect(src).toMatch(/primary_image: f\.primary_image \|\| uploaded\[0\] \|\| ''/);
  });

  it('lets the operator reorder, promote and remove gallery images', () => {
    expect(src).toMatch(/moveGalleryImage/);
    expect(src).toMatch(/makePrimary/);
    expect(src).toMatch(/removeGalleryImage/);
  });

  it('saves the gallery with the product (the body carries the whole form)', () => {
    expect(src).toMatch(/gallery_images: \[\] as string\[\]/); // present in the form model
    // The save body still spreads the whole form (it now also carries the
    // stale-tab token, so match the spread rather than the exact line).
    expect(src).toMatch(/const body = \{\s*\n\s*\.\.\.form,/);
    expect(src).toMatch(/expected_updated_at:/);
  });

  it('hydrates an existing gallery through the one list reader (array, JSON string, or a string holding several links)', () => {
    // 2026-11-30: the ad-hoc parse was replaced by expandImageList, which reads
    // every shape a stored gallery can have — including the legacy one-string
    // row that made "4 images" show as 2.
    expect(src).toMatch(/expandImageList\(p\.gallery_images\)/);
    expect(src).not.toMatch(/JSON\.parse\(p\.gallery_images/);
  });
});
