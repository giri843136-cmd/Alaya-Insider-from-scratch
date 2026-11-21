/**
 * ADMIN CATEGORY PROJECTION — write/read symmetry (owner bug 2026-11-21).
 *
 * The owner's report was "I can't adjust images in Art Studio". Reproduced
 * live against a real build:
 *
 *   PUT /api/admin/categories/<id>  {…, banner_image: "/api/uploads/x.png"}
 *     -> 200 {"success":true}          (bytes on disk, column written —
 *                                       verified directly in data/alaya.db)
 *   GET /api/admin/categories?flat=true&admin=true
 *     -> the category WITHOUT banner_image
 *
 * The row was correct; the admin PROJECTION was not. `CATEGORY_ADMIN_FIELDS`
 * is an allow-list and never listed the banner slots, so every reload of Art
 * Studio built a draft with no banner, painted an empty slot, and invited the
 * owner to upload the same picture again. A column a handler writes and the
 * panel reads must survive the projection.
 *
 * These pins are source-level on purpose: they fail the moment someone adds a
 * banner-slot column to the UPDATE without adding it to the projection (the
 * exact shape of the original defect), and they cannot be satisfied by a
 * runtime that happens to be fine in one environment.
 */
import fs from 'fs';
import path from 'path';

const readSrc = (rel: string): string => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

const LIST_ROUTE = 'src/app/api/categories/route.ts';
const ID_ROUTE = 'src/app/api/categories/[id]/route.ts';
const SCHEMA = 'src/lib/schema.ts';

/** The banner/art columns Art Studio owns, as named in the SQL. */
const ART_COLUMNS = ['banner_image', 'banner_image_mobile', 'banner_focus'];

function adminProjection(): string {
  const src = readSrc(LIST_ROUTE);
  const start = src.indexOf('const CATEGORY_ADMIN_FIELDS = [');
  expect(start).toBeGreaterThan(-1);
  const end = src.indexOf('];', start);
  expect(end).toBeGreaterThan(start);
  return src.slice(start, end);
}

describe('ADMIN CATEGORY PROJECTION — Art Studio can read back what it wrote', () => {
  test('the schema really has the art columns (guards against a rename)', () => {
    const schema = readSrc(SCHEMA);
    for (const col of ART_COLUMNS) {
      expect(schema).toContain(col);
    }
  });

  test('the PUT handler writes every art column', () => {
    const src = readSrc(ID_ROUTE);
    for (const col of ART_COLUMNS) {
      expect(src).toContain(col);
    }
  });

  test.each(ART_COLUMNS)('the admin projection exposes %s', (col) => {
    expect(adminProjection()).toContain(`'${col}'`);
  });

  test('show_in_nav round-trips too (the category editor toggles it)', () => {
    expect(adminProjection()).toContain("'show_in_nav'");
  });

  test('every art column the ID handler writes is in the projection — the symmetry rule', () => {
    const updateBlock = readSrc(ID_ROUTE);
    const projection = adminProjection();
    const written = ART_COLUMNS.filter((c) => updateBlock.includes(c));
    expect(written.length).toBe(ART_COLUMNS.length);
    for (const col of written) expect(projection).toContain(`'${col}'`);
  });

  test('the PUBLIC projection still carries none of them', () => {
    const src = readSrc(LIST_ROUTE);
    const start = src.indexOf('const CATEGORY_PUBLIC_FIELDS = [');
    const end = src.indexOf('];', start);
    const publicFields = src.slice(start, end);
    for (const col of ART_COLUMNS) expect(publicFields).not.toContain(col);
  });
});
