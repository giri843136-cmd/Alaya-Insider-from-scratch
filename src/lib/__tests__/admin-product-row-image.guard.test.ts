/**
 * GUARD — the admin Products list shows the product, not just its name
 * (owner, 2026-11-30).
 *
 * He scanned the list and could not tell one row from another: 52 products, all
 * of them a line of text. His request: "under products section add small banner
 * for product image in left side or the product name in only admin pannel", and
 * when asked which size: "render in attached screen shot size as it is same size
 * as in admin pannel department size" — i.e. exactly the tile the categories
 * list uses for a department, `w-12 h-10` (48 × 40, rounded).
 *
 * The row now renders that box beside the name, and the same box (dashed) when a
 * product has no image, so names never jump out of alignment.
 *
 * This guard is source-level because the list is a client component fed by an
 * authenticated fetch; the properties that must not regress are structural:
 *   · the size is the departments' size, not a second invention;
 *   · a row without a picture still reserves the same box;
 *   · the image is admin-only — the public product card is not touched.
 */
import fs from 'fs';
import path from 'path';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
const adminList = () => read('src/app/admin/products/page.tsx');
const adminCategories = () => read('src/app/admin/categories/page.tsx');

/** The Product cell of one row: between the checkbox cell and the brand cell. */
function productCell(): string {
  const src = adminList();
  const start = src.indexOf('{p.primary_image ? (');
  expect(start).toBeGreaterThan(-1);
  return src.slice(start, src.indexOf('</td>', start));
}

describe('admin Products list — product image on the left of the name', () => {
  it('uses the departments list size: w-12 h-10', () => {
    // the reference itself, so a future change to one surface is a decision, not a drift
    expect(adminCategories()).toContain("depth === 0 ? 'w-12 h-10'");
    expect(productCell()).toContain('w-12 h-10');
  });

  it('renders the stored image, lazy and decorative', () => {
    const cell = productCell();
    expect(cell).toContain('src={p.primary_image}');
    expect(cell).toContain('object-cover');
    expect(cell).toContain('loading="lazy"');
    expect(cell).toContain('alt=""'); // the name beside it already says what it is
  });

  it('a row without a picture keeps the same box, dashed, so names stay aligned', () => {
    const cell = productCell();
    expect(cell).toMatch(/border-dashed/);
    expect(cell).toContain('admin-product-row-no-image');
    // both branches are the same measured box
    const sizes = cell.match(/w-12 h-10/g) || [];
    expect(sizes.length).toBeGreaterThanOrEqual(2);
  });

  it('the name is still the link, and the UNVERIFIED provenance flag still shows', () => {
    const cell = productCell();
    expect(cell).toContain('/admin/products/${p.id}');
    expect(cell).toContain('IMG UNVERIFIED');
  });

  it('is admin-only: the public product card renders no admin thumbnail', () => {
    const pub = read('src/components/public/ProductCard.tsx');
    expect(pub).not.toContain('admin-product-row-image');
    expect(pub).not.toContain('admin-product-row-no-image');
  });
});
