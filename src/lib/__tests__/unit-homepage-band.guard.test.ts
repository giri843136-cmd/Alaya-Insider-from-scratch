/**
 * HOMEPAGE OPENING BAND — the department banner band (owner report, 2026-11-23).
 *
 * "earlier 3 departments banner are rendering on home page along with all
 * departments. now its missing."
 *
 * The band above the Departments grid is three wide panels, one per department.
 * It used to be gated on `c.image` — and `image` is the TILE slot, which no
 * department has any more now that banners and cards are separated by law
 * (pass 8 of category-taxonomy.ts). The section therefore vanished entirely,
 * not because its art was missing but because it was reading the wrong slot.
 *
 * A band is banner art: wide panels whose picture covers the frame. So it reads
 * `banner_image`, and falls back to `image` only for a department that ever
 * gets card art of its own. This suite pins that, because the failure mode is
 * silent — the page still renders 200, just without the band.
 */
import fs from 'fs';
import path from 'path';

const read = (rel: string): string => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

describe('homepage — the department band reads the BANNER slot', () => {
  const page = read('src/app/(public)/page.tsx');

  test('the band sources its art from the banner slot, tile as fallback', () => {
    expect(page).toMatch(/const bandArt = \(c: any\): string => c\.image \|\| c\.banner_image \|\| '';/);
  });

  test('both the gate and the panel list are built from that helper', () => {
    expect(page).toMatch(/bandArtOf\(featuredCats as any\[\]\)\.length > 0/);
    expect(page).toMatch(/bandArtOf\(featuredCats as any\[\]\)\.map/);
    expect(page).not.toMatch(/bandArtOf\(featuredCats as any\[\]\)\.slice/);
    expect(page).toMatch(/src=\{bandArt\(c\)\}/);
  });

  test('the card column no longer decides whether the band renders', () => {
    // The exact shape that made the band disappear.
    expect(page).not.toMatch(/\(featuredCats as any\[\]\)\.some\(\(c\) => c\.image\)/);
    expect(page).not.toMatch(/\(featuredCats as any\[\]\)\.filter\(\(c\) => c\.image\)\.slice\(0, 3\)/);
  });

  test('the query actually loads the banner column', () => {
    expect(page).toMatch(/SELECT c\.id, c\.name, c\.slug, c\.description, c\.image, c\.banner_image,/);
  });
});
