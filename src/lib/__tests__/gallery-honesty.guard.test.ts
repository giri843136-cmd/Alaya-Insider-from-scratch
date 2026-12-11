import fs from 'node:fs';
import path from 'node:path';

/**
 * THE GALLERY BUTTON MUST NOT CLAIM MORE THAN IT DID.
 *
 * Owner, 2026-12-11: "what about images it wont looks good right". The feed
 * carries ONE photo per product, and this button only knows how to read the
 * ChicMe storefront. For a Tata CLiQ catalogue it found nothing, reported
 * "0 waiting", and the panel said "every product has a gallery" — while 56,769
 * products had a single photo. The owner would have shipped believing the
 * gallery work was done.
 *
 * These tests pin the honesty, not the feature: the button may not claim a
 * complete gallery while rows it cannot serve are still single-photo.
 */

const ROOT = path.resolve(__dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

describe('gallery completeness is reported honestly', () => {
  it('counts the rows this source cannot fill, separately from the queue', () => {
    const src = read('src/lib/gallery-intake.ts');
    expect(src).toMatch(/export function countUnsupportedGallery/);
    // It must exclude the supplier it CAN read, or the number double-counts.
    expect(src).toMatch(/NOT LIKE '%chicme\.com%'/);
  });

  it('serves that number to the panel', () => {
    const route = read('src/app/api/admin/products/gallery-intake/route.ts');
    expect(route).toMatch(/countUnsupportedGallery/);
    expect(route).toMatch(/unsupported/);
  });

  it('does not say "every product has a gallery" while others remain', () => {
    const ui = read('src/components/admin/GalleryIntakeButton.tsx');
    // The unconditional sentence is the bug. Match the RENDERED string (quoted),
    // not the phrase: a comment explaining the old lie must not trip this test,
    // and the branch that shows it must first ask whether other rows remain.
    const claimAt = ui.indexOf("'every product has a gallery'");
    expect(claimAt).toBeGreaterThan(-1);
    const guardAt = ui.indexOf('unsupported && unsupported.total > 0');
    expect(guardAt).toBeGreaterThan(-1);
    expect(guardAt).toBeLessThan(claimAt);
  });

  it('treats "gallery of only the primary" as NO gallery', () => {
    // The subtle one. galleryForStorage stores a one-photo product as
    // ["/images/x.jpg"], not []. A NULL/''/'[]' test therefore counts zero rows
    // needing a gallery for a catalogue where EVERY row has one photo — the
    // panel says "done" over 56,769 single-photo pages. Verified against a real
    // database: 5 Tata CLiQ imports were invisible until this predicate changed.
    const src = read('src/lib/gallery-intake.ts');
    expect(src).toMatch(/NEEDS_GALLERY_SQL/);
    // It must compare the stripped cell to the primary, not merely look for [].
    expect(src).toMatch(/REPLACE\(REPLACE\(gallery_images, '\[', ''\), '\]', ''\)\) = '"' \|\| TRIM\(COALESCE\(primary_image/);
    // And every queue/ count must use it, or the numbers disagree again.
    const direct = src.match(/gallery_images IS NULL OR TRIM\(gallery_images\)/g) || [];
    // One definition is allowed (inside the constant); none elsewhere.
    expect(direct.length).toBeLessThanOrEqual(1);
  });

  it('names which supplier the unresolved rows belong to', () => {
    const ui = read('src/components/admin/GalleryIntakeButton.tsx');
    expect(ui).toMatch(/bySupplier/);
    expect(ui).toMatch(/this button fills ChicMe only/);
  });
});
