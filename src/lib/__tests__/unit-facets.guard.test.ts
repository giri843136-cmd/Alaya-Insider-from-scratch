/**
 * FACETS ARE FILTERS, NOT A TAXONOMY BROWSER — guard.
 *
 * THE DEFECT THIS PINS (found while emptying the demo catalogue, 2026-11-19):
 * `/products` offered sixteen departments and five brands over an EMPTY grid,
 * including "Legacy Storage (Parked)" — the AS-1 parking anchor, a row that
 * holds no products and whose route 404s. Every one of those controls can only
 * ever answer "No products found".
 *
 * THE CONTRACT: a facet appears only when at least one LIVE (published, not
 * soft-deleted) product carries it.
 *
 * THE DELIBERATE NON-RULE: the filter is NOT filtered by route. Legacy
 * categories are parked — /category/* 404s — but some of them still hold live
 * products, and those products appear in the grid. Dropping their facet would
 * hide the only way to filter to products a visitor can see, so a parked
 * category that holds products IS offered. The parking anchor itself is not
 * special-cased; it disappears for the ordinary reason (nothing points at it).
 */
jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

import Database from 'better-sqlite3';

const tmpDbPath = require('os').tmpdir() + `/alaya-facets-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.DATABASE_PATH = tmpDbPath;
process.env.NODE_ENV = 'test';

// Minimal shape of the three tables getFilterFacets reads. Deliberately not the
// full schema: this guard is about the WHERE clause, and fixtures it owns can
// never drift because a seed changed.
function buildDb() {
  const db = new Database(tmpDbPath);
  db.exec(`
    CREATE TABLE categories (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL,
      parent_id TEXT, sort_order INTEGER DEFAULT 0
    );
    CREATE TABLE brands (id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL);
    CREATE TABLE products (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, category_id TEXT, brand_id TEXT,
      status TEXT DEFAULT 'draft', deleted_at TEXT,
      current_price REAL, rating REAL
    );

    -- plan department holding a live product
    INSERT INTO categories VALUES ('c-home', 'Home', 'home-kitchen', NULL, 1);
    -- plan department with NO products at all
    INSERT INTO categories VALUES ('c-empty', 'Toys & Games', 'toys-games', NULL, 2);
    -- the parking anchor (no products) and a parked legacy row that DOES hold one
    INSERT INTO categories VALUES ('c-parked', 'Legacy Storage (Parked)', '__parked-legacy__', NULL, 16);
    INSERT INTO categories VALUES ('c-legacy', 'Home', 'home', 'c-parked', 1);

    INSERT INTO brands VALUES ('b-live', 'Live Brand', 'live-brand');
    INSERT INTO brands VALUES ('b-archived', 'Archived Brand', 'archived-brand');
    INSERT INTO brands VALUES ('b-unused', 'Unused Brand', 'unused-brand');

    INSERT INTO products VALUES ('p-live', 'Live Product', 'c-home', 'b-live', 'published', NULL, NULL, NULL);
    INSERT INTO products VALUES ('p-legacy', 'Legacy-filed Product', 'c-legacy', 'b-live', 'published', NULL, NULL, NULL);
    INSERT INTO products VALUES ('p-archived', 'Archived Product', 'c-home', 'b-archived', 'archived', datetime('now'), NULL, NULL);
    INSERT INTO products VALUES ('p-draft', 'Draft Product', 'c-empty', 'b-unused', 'draft', NULL, NULL, NULL);
  `);
  db.exec("ALTER TABLE products ADD COLUMN subcategory_id TEXT; ALTER TABLE products ADD COLUMN currency TEXT DEFAULT 'INR'; ALTER TABLE products ADD COLUMN global_market_scope TEXT DEFAULT 'worldwide'");
  db.close();
}

describe('getFilterFacets — no dead controls', () => {
  beforeAll(() => {
    buildDb();
  });

  it('offers only categories that hold a LIVE product', async () => {
    const { getFilterFacets } = await import('@/lib/products-page-data');
    const slugs = getFilterFacets('IN').categories.map((c: any) => c.slug);
    expect(slugs).toContain('home-kitchen');
    // No products at all → clicking it can only say "No products found".
    expect(slugs).not.toContain('toys-games');
    // Only a draft product → not offered.
    expect(slugs).not.toContain('empty-department');
  });

  it('does not offer the parking anchor as a department', async () => {
    const { getFilterFacets } = await import('@/lib/products-page-data');
    const slugs = getFilterFacets('IN').categories.map((c: any) => c.slug);
    expect(slugs).not.toContain('__parked-legacy__');
  });

  it('keeps a parked legacy category that still holds live products (filter mirrors the grid)', async () => {
    const { getFilterFacets } = await import('@/lib/products-page-data');
    const slugs = getFilterFacets('IN').categories.map((c: any) => c.slug);
    expect(slugs).toContain('home');
  });

  it('includes a live secondary category and its ancestors without surfacing an empty sibling', async () => {
    const db = new Database(tmpDbPath);
    db.exec(`
      INSERT INTO categories VALUES ('c-bed', 'Bedding', 'bedding', 'c-home', 1);
      INSERT INTO categories VALUES ('c-sheet', 'Sheets', 'sheets', 'c-bed', 1);
      UPDATE products SET subcategory_id = 'c-sheet' WHERE id = 'p-live';
    `);
    db.close();
    const { getFilterFacets } = await import('@/lib/products-page-data');
    const slugs = getFilterFacets('IN').categories.map((c: any) => c.slug);
    expect(slugs).toEqual(expect.arrayContaining(['sheets', 'bedding', 'home-kitchen']));
    expect(slugs).not.toContain('toys-games');
  });

  it('offers only brands carried by a LIVE product', async () => {
    const { getFilterFacets } = await import('@/lib/products-page-data');
    const slugs = getFilterFacets('IN').brands.map((b: any) => b.slug);
    expect(slugs).toEqual(['live-brand']);
    expect(slugs).not.toContain('archived-brand');
    expect(slugs).not.toContain('unused-brand');
  });

  it('an entirely emptied catalogue offers NO facets at all', async () => {
    const db = new Database(tmpDbPath);
    db.prepare(`UPDATE products SET deleted_at = datetime('now'), status = 'archived'`).run();
    db.close();

    const { getFilterFacets } = await import('@/lib/products-page-data');
    const facets = getFilterFacets('IN');
    expect(facets.categories).toEqual([]);
    expect(facets.brands).toEqual([]);
    // …and the price/rating probes stay honest at zero.
    expect(facets.hasPrice).toBe(false);
    expect(facets.hasRating).toBe(false);
  });
  it('does not switch on price/rating controls for rows that hold 0', async () => {
    // Both columns are declared `REAL DEFAULT 0`, so an imported row with no
    // price and no rating stores 0, never NULL. A probe that asks IS NOT NULL
    // reports every row as priced and rated, which turns on "Price: Low to
    // High"/"Highest Rated" and then sorts a thousand zero-price rows first.
    const db = new Database(tmpDbPath);
    db.prepare('DELETE FROM products').run();
    const insert = db.prepare(
      `INSERT INTO products (id, name, status, current_price, rating)
       VALUES (?,?,'published', ?, ?)`,
    );
    for (let i = 0; i < 50; i += 1) insert.run(`z${i}`, `Zero ${i}`, 0, 0);
    db.close();

    const { getFilterFacets } = await import('@/lib/products-page-data');
    let facets = getFilterFacets('IN');
    expect(facets.hasPrice).toBe(false);
    expect(facets.hasRating).toBe(false);

    // One genuinely priced, rated product is enough to offer the controls.
    const db2 = new Database(tmpDbPath);
    db2.prepare("UPDATE products SET current_price = 1499, rating = 4.5 WHERE id = 'z0'").run();
    db2.close();

    facets = getFilterFacets('IN');
    expect(facets.hasPrice).toBe(true);
    expect(facets.hasRating).toBe(true);
  });
});
