/**
 * THE SHEET SAYS DEPARTMENT → CATEGORY → SUBCATEGORY (owner, 2026-12-01).
 *
 * "buddy update the same in everywhere like CSV." The product editor now names
 * the three levels; the import sheet does too. This suite drives the resolver
 * against a real SQLite tree, in both directions:
 *   • with a `department` column, the row is placed DOWN the tree — the category
 *     must be that department's child, the subcategory that category's child;
 *   • without one, the file is the leaf-first shape it always was and imports
 *     exactly as before (that path is resolveCategoryPlacement, unchanged).
 */
import Database from 'better-sqlite3';

import { resolveCategoryPlacement, resolveTaxonomyPlacement } from '@/lib/import-apply';
import { IMPORT_COLUMNS, SAMPLE_CSV, parseImportCsv } from '@/lib/product-import';

const db = new Database(':memory:');

beforeAll(() => {
  db.exec(`
    CREATE TABLE categories (
      id TEXT PRIMARY KEY, name TEXT, slug TEXT, parent_id TEXT
    );
  `);
  const insert = db.prepare('INSERT INTO categories (id, name, slug, parent_id) VALUES (?, ?, ?, ?)');
  // departments
  insert.run('dept-fashion', 'Fashion & Apparel', 'fashion', null);
  insert.run('dept-home', 'Home, Furniture & Kitchen', 'home-furniture-kitchen', null);
  // categories (level 2)
  insert.run('cat-womens', "Women's Wardrobe", 'women-s-wardrobe', 'dept-fashion');
  insert.run('cat-kitchen', 'Kitchen & Dining', 'kitchen-dining', 'dept-home');
  // subcategories (level 3)
  insert.run('sub-dresses', 'Dresses', 'dresses', 'cat-womens');
  insert.run('sub-mugs', 'Mugs & Cups', 'mugs-cups', 'cat-kitchen');
});

describe('a sheet with a department column is placed down the tree', () => {
  test('all three levels resolve to their own nodes', () => {
    const placed = resolveTaxonomyPlacement(db, 'Fashion & Apparel', "Women's Wardrobe", 'Dresses');
    expect(placed).toEqual({ categoryId: 'cat-womens', subcategoryId: 'sub-dresses', warnings: [] });
  });

  test('a subcategory can be left empty — the category is enough', () => {
    expect(resolveTaxonomyPlacement(db, 'Home, Furniture & Kitchen', 'Kitchen & Dining', '')).toEqual({
      categoryId: 'cat-kitchen',
      subcategoryId: null,
      warnings: [],
    });
  });

  test('a category that is not under the named department is refused, naming both', () => {
    const placed = resolveTaxonomyPlacement(db, 'Fashion & Apparel', 'Kitchen & Dining', '');
    expect(placed.categoryId).toBeNull();
    expect(placed.error).toContain('"Kitchen & Dining" is not a category under "Fashion & Apparel"');
  });

  test('an unknown department is refused, not guessed', () => {
    const placed = resolveTaxonomyPlacement(db, 'Fashion & Fragrance', "Women's Wardrobe", '');
    expect(placed.categoryId).toBeNull();
    expect(placed.error).toContain('Unknown department "Fashion & Fragrance"');
  });

  test('a subcategory from another branch is dropped with a warning, and the row still imports', () => {
    const placed = resolveTaxonomyPlacement(db, 'Fashion & Apparel', "Women's Wardrobe", 'Mugs & Cups');
    expect(placed.categoryId).toBe('cat-womens');
    expect(placed.subcategoryId).toBeNull();
    expect(placed.warnings.join(' ')).toContain('is not under category "Women\'s Wardrobe"');
  });

  test('slugs are as good as names, as everywhere else in the importer', () => {
    expect(resolveTaxonomyPlacement(db, 'fashion', 'women-s-wardrobe', 'dresses')).toEqual({
      categoryId: 'cat-womens',
      subcategoryId: 'sub-dresses',
      warnings: [],
    });
  });
});

describe('a sheet without one keeps the old, leaf-first behaviour', () => {
  test('the two-column file resolves exactly as it did before this change', () => {
    // leaf first, branch second — the shape the owner's workbook uses
    const legacy = resolveCategoryPlacement(db, 'Dresses', "Women's Wardrobe");
    const viaTaxonomy = resolveTaxonomyPlacement(db, '', 'Dresses', "Women's Wardrobe");
    expect(viaTaxonomy).toEqual(legacy);
    expect(viaTaxonomy.categoryId).toBe('cat-womens');
    expect(viaTaxonomy.subcategoryId).toBe('sub-dresses');
  });

  test('an empty department cell is the same as no department column', () => {
    expect(resolveTaxonomyPlacement(db, '   ', 'Dresses', '')).toEqual(resolveCategoryPlacement(db, 'Dresses', ''));
  });
});

describe('the template and the parser carry the same three columns', () => {
  test('department sits immediately before category, the order a person reads', () => {
    const columns = IMPORT_COLUMNS as readonly string[];
    const department = columns.indexOf('department');
    expect(department).toBeGreaterThan(-1);
    expect(columns.indexOf('category')).toBe(department + 1);
    expect(columns.indexOf('subcategory')).toBe(department + 2);
  });

  test('the sample sheet has a department cell, so the column is visible before it is needed', () => {
    const [header, firstRow] = SAMPLE_CSV.trim().split('\n');
    const headers = header.split(',');
    const cells = firstRow.split(',');
    const at = headers.indexOf('department');
    expect(at).toBeGreaterThan(-1);
    expect(cells[at]).toMatch(/Sample Department/);
  });

  test('a row’s three cells reach the parser as three separate values', () => {
    const csv = [
      'name,department,category,subcategory',
      'Test Lamp,Fashion & Apparel,Women\'s Wardrobe,Dresses',
    ].join('\n');
    const result = parseImportCsv(csv);
    const row = result.rows?.[0] as any;
    expect(row?.department).toBe('Fashion & Apparel');
    expect(row?.category).toBe("Women's Wardrobe");
    expect(row?.subcategory).toBe('Dresses');
  });
});
