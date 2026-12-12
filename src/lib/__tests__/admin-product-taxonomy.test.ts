/**
 * DEPARTMENT → CATEGORY → SUBCATEGORY (owner, 2026-12-01).
 *
 * "in admin pannel i cant see the word department instead its showing as
 * Category and showing all departments names. instead of Category its showing as
 * Subcategory and showing all category names and i cant see orginal Subcategory"
 *
 * The editor's two dropdowns were one level low and the third level was missing.
 * Fixing the labels alone would have relabelled 52 products' stored pairs into
 * the wrong levels, so the reading/writing rules are pinned here first, on
 * fixtures shaped exactly like the rows in the catalogue.
 */
import fs from 'fs';
import path from 'path';

import {
  childrenOf,
  composeTaxonomy,
  departments,
  splitTaxonomy,
  EMPTY_TRIPLE,
  PARKED_SLUG,
  type TaxonomyNode,
} from '@/lib/admin-product-taxonomy';

const nodes: TaxonomyNode[] = [
  // departments (level 1)
  { id: 'elec', name: 'Electronics & Computing', parent_id: null, slug: 'electronics' },
  { id: 'fashion', name: 'Fashion & Apparel', parent_id: null, slug: 'fashion' },
  // storage, not a department
  { id: 'anchor', name: 'Legacy Storage (Parked)', parent_id: null, slug: PARKED_SLUG },
  // categories (level 2)
  { id: 'audio', name: 'Audio', parent_id: 'anchor', slug: 'audio' }, // parked legacy category
  { id: 'womens', name: "Women's Wardrobe", parent_id: 'fashion', slug: 'women-s-wardrobe' },
  { id: 'home', name: 'Home', parent_id: 'anchor', slug: 'home' },
  // subcategories (level 3)
  { id: 'headphones', name: 'Headphones & Earbuds', parent_id: 'audio', slug: 'headphones-earbuds' },
  { id: 'dresses', name: 'Dresses', parent_id: 'womens', slug: 'dresses' },
];

describe('the dropdowns list the level they are labelled with', () => {
  test('departments are the level-1 rows, and storage is never offered as one', () => {
    expect(departments(nodes).map((n) => n.name)).toEqual(['Electronics & Computing', 'Fashion & Apparel']);
    expect(departments(nodes).some((n) => n.id === 'anchor')).toBe(false);
  });

  test('categories are the children of the chosen department', () => {
    expect(childrenOf(nodes, 'fashion').map((n) => n.name)).toEqual(["Women's Wardrobe"]);
    expect(childrenOf(nodes, 'elec')).toEqual([]);
    expect(childrenOf(nodes, '')).toEqual([]);
  });

  test('subcategories are the children of the chosen category', () => {
    expect(childrenOf(nodes, 'womens').map((n) => n.name)).toEqual(['Dresses']);
    expect(childrenOf(nodes, 'dresses')).toEqual([]);
  });
});

describe('reading a stored pair back into the three dropdowns', () => {
  test('the legacy pair (department + category) lands one level down — not shifted', () => {
    // how every product in the catalogue is stored today
    expect(splitTaxonomy('elec', 'audio', nodes)).toEqual({
      department: 'elec',
      category: 'audio',
      subcategory: '',
    });
  });

  test('a legacy pair whose category was parked still reads as department + category', () => {
    // le-creuset-style row: department is itself parked, category hangs off it
    expect(splitTaxonomy('home', 'audio', nodes)).toEqual({ department: 'home', category: 'audio', subcategory: '' });
  });

  test('the present shape reads as the three levels it stores', () => {
    expect(splitTaxonomy('womens', 'dresses', nodes)).toEqual({
      department: 'fashion',
      category: 'womens',
      subcategory: 'dresses',
    });
  });

  test('a subcategory that does not hang under the category is not invented into it', () => {
    expect(splitTaxonomy('womens', 'headphones', nodes)).toEqual({
      department: 'fashion',
      category: 'womens',
      subcategory: '',
    });
  });

  test('a single level lands in its own dropdown, wherever it sits', () => {
    expect(splitTaxonomy('fashion', '', nodes)).toEqual({ department: 'fashion', category: '', subcategory: '' });
    expect(splitTaxonomy('womens', '', nodes)).toEqual({ department: 'fashion', category: 'womens', subcategory: '' });
    expect(splitTaxonomy('dresses', '', nodes)).toEqual({ department: 'fashion', category: 'womens', subcategory: 'dresses' });
  });

  test('nothing stored is three empty dropdowns, not a guess', () => {
    expect(splitTaxonomy('', '', nodes)).toEqual(EMPTY_TRIPLE);
    expect(splitTaxonomy(null, null, nodes)).toEqual(EMPTY_TRIPLE);
  });
});

describe('writing the three dropdowns back into the two columns', () => {
  test('an untouched legacy row keeps its exact pair — editing cannot re-home it', () => {
    const original = { category_id: 'elec', subcategory_id: 'audio' };
    const triple = splitTaxonomy(original.category_id, original.subcategory_id, nodes);
    expect(composeTaxonomy(triple, nodes, original)).toEqual(original);
  });

  test('a chosen subcategory is stored as the subcategory, under its category', () => {
    const triple = { department: 'fashion', category: 'womens', subcategory: 'dresses' };
    expect(composeTaxonomy(triple, nodes, { category_id: '', subcategory_id: '' })).toEqual({
      category_id: 'womens',
      subcategory_id: 'dresses',
    });
  });

  test('a category with no subcategory leaves the leaf column empty', () => {
    const triple = { department: 'fashion', category: 'womens', subcategory: '' };
    // an untouched legacy pair is preserved verbatim (see the test above), so the
    // normalisation is checked from an empty starting point
    expect(composeTaxonomy(triple, nodes, { category_id: '', subcategory_id: '' })).toEqual({
      category_id: 'womens',
      subcategory_id: '',
    });
  });

  test('removing a subcategory from a present-shape row clears the leaf column', () => {
    const triple = { department: 'fashion', category: 'womens', subcategory: '' };
    expect(composeTaxonomy(triple, nodes, { category_id: 'womens', subcategory_id: 'dresses' })).toEqual({
      category_id: 'womens',
      subcategory_id: '',
    });
  });

  test('a department on its own still lands in the category column, as it always has', () => {
    const triple = { department: 'elec', category: '', subcategory: '' };
    expect(composeTaxonomy(triple, nodes, { category_id: '', subcategory_id: '' })).toEqual({
      category_id: 'elec',
      subcategory_id: '',
    });
  });

  test('clearing every dropdown clears both columns', () => {
    expect(composeTaxonomy(EMPTY_TRIPLE, nodes, { category_id: 'elec', subcategory_id: 'audio' })).toEqual({
      category_id: '',
      subcategory_id: '',
    });
  });
});

/**
 * THE REGRESSION THAT MATTERS: every product already in the catalogue must read
 * and write back unchanged. This walks the real database when it is present
 * (the same file the render suites use) and re-composes each row.
 */
describe('the catalogue survives the round trip', () => {
  const dbPath = path.join(process.cwd(), 'data', 'alaya.db');
  const runnable = fs.existsSync(dbPath);
  const d = runnable ? test : test.skip;

  d('every stored product pair reads back into the same pair', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const Database = require('better-sqlite3');
    const db = new Database(dbPath, { readonly: true });
    try {
      const rows = db
        .prepare('SELECT slug, category_id, subcategory_id FROM products WHERE deleted_at IS NULL')
        .all() as { slug: string; category_id: string | null; subcategory_id: string | null }[];
      const all = db.prepare('SELECT id, name, parent_id, slug FROM categories').all() as TaxonomyNode[];
      expect(rows.length).toBeGreaterThan(0);

      for (const row of rows) {
        const triple = splitTaxonomy(row.category_id, row.subcategory_id, all);
        const back = composeTaxonomy(triple, all, {
          category_id: row.category_id,
          subcategory_id: row.subcategory_id,
        });
        expect([row.slug, back.category_id, back.subcategory_id]).toEqual([
          row.slug,
          row.category_id || '',
          row.subcategory_id || '',
        ]);
      }
    } finally {
      db.close();
    }
  });
});
