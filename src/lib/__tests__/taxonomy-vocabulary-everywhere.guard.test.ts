/**
 * ONE VOCABULARY, EVERY SCREEN (owner, 2026-12-01).
 *
 * After the product editor was fixed he asked for "the same in everywhere like
 * CSV". This is the sweep: every admin surface that names a taxonomy level says
 * Department → Category → Subcategory, in that order, and no surface labels a
 * department "Category" or a category "Subcategory" any more.
 */
import fs from 'fs';
import path from 'path';

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
const code = (rel: string) =>
  read(rel)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

describe('the CSV sheet', () => {
  const importer = read('src/lib/product-import.ts');

  test('the column order is department, category, subcategory', () => {
    const row = importer.slice(importer.indexOf('export const IMPORT_COLUMNS'), importer.indexOf('] as const;', importer.indexOf('export const IMPORT_COLUMNS')));
    const order = [...row.matchAll(/'(department|category|subcategory)'/g)].map((m) => m[1]);
    expect(order).toEqual(['department', 'category', 'subcategory']);
  });

  test('the header doc spells the three levels out for whoever writes a sheet', () => {
    expect(importer).toContain('department       EXISTING level-1 department name');
    expect(importer).toContain('category*        EXISTING level-2 category name');
  });

  test('the placement resolver is level-aware and delegates the old shape untouched', () => {
    const apply = code('src/lib/import-apply.ts');
    expect(apply).toContain('export function resolveTaxonomyPlacement');
    expect(apply).toMatch(/if \(!department\) return resolveCategoryPlacement\(db, categoryCell, subcategoryCell\);/);
    // the apply path asks for all three cells, not two
    expect(apply).toContain('resolveTaxonomyPlacement(db, row.department, row.category, row.subcategory)');
  });
});

describe('the import screen', () => {
  const page = read('src/app/admin/import/page.tsx');

  test('it tells the owner which three columns place a product', () => {
    expect(page).toContain('department → category → subcategory');
    expect(page).toContain('the same three levels as the product editor');
  });

  test('the default-category control says which level it fills', () => {
    expect(page).toContain('level 2');
  });
});

describe('the products list', () => {
  const page = read('src/app/admin/products/page.tsx');
  const route = code('src/app/api/admin/products/route.ts');

  test('the column is Department / Category, and shows both', () => {
    expect(page).toContain('Department / Category');
    expect(page).toContain('p.taxonomy.department');
    expect(page).toContain('p.taxonomy.category');
    expect(page).toContain('data-testid="admin-product-row-placement"');
  });

  test('the API reads the levels with the same helper the editor uses', () => {
    expect(route).toContain("from '@/lib/admin-product-taxonomy'");
    expect(route).toContain('splitTaxonomy(p.category_id, p.subcategory_id, taxonomyNodes)');
    expect(route).toContain('department: nameOf(triple.department)');
  });

  test('the raw column is no longer printed under the word "Category"', () => {
    expect(page).not.toContain("{p.category_name || '—'}");
  });
});

describe('the three surfaces agree on the words', () => {
  test('editor, sheet and list all say Department, Category, Subcategory', () => {
    const editor = read('src/components/admin/ProductEditor.tsx');
    for (const source of [editor, read('src/app/admin/import/page.tsx'), read('src/app/admin/products/page.tsx')]) {
      expect(source.toLowerCase()).toContain('department');
      expect(source.toLowerCase()).toContain('category');
    }
    expect(editor).toContain('id="product-department"');
    expect(editor).toContain('id="product-category"');
    expect(editor).toContain('id="product-subcategory"');
  });

  test('Art Studio already numbers the depths the same way', () => {
    const art = read('src/app/admin/art/page.tsx');
    expect(art).toContain("0: 'Department'");
    expect(art).toContain("1: 'Category'");
    expect(art).toContain("2: 'Subcategory'");
  });
});
