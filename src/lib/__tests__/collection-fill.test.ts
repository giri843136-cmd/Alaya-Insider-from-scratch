/**
 * GUARD — filling a collection must never make a live rail worse.
 *
 * The properties that matter, each one a mistake this code could easily make:
 *   1. a rule-driven collection ends up EXACTLY equal to the selection — stale
 *      members from a previous rule run are removed, not accumulated;
 *   2. an empty selection LEAVES THE EXISTING MEMBERS ALONE, so a mistyped rule
 *      cannot blank a live collection;
 *   3. a hand-stocked collection (no rule) is never touched at all;
 *   4. the run records when it happened and how many it kept, so "empty because
 *      the rule found nothing" is distinguishable from "never run" — the exact
 *      ambiguity behind the "0 products" bug;
 *   5. only ids that exist in `products` can ever be inserted.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import Database from 'better-sqlite3';

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'collection-fill-'));
const dbPath = path.join(tmpRoot, 'alaya.db');

jest.mock('@/lib/db', () => ({
  __esModule: true,
  default: () => require('better-sqlite3')(process.env.TEST_FILL_DB as string),
}));

const { fillCollection, fillAllCollections } = require('@/lib/collection-fill');

function seedDb() {
  const db = new Database(dbPath);
  db.exec(`
    CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, parent_id TEXT, slug TEXT);
    CREATE TABLE brands (id TEXT PRIMARY KEY, name TEXT, slug TEXT);
    CREATE TABLE products (
      id TEXT PRIMARY KEY, name TEXT, slug TEXT, brand_id TEXT, category_id TEXT,
      status TEXT, deleted_at TEXT, current_price REAL, price REAL
    );
    CREATE TABLE collections (
      id TEXT PRIMARY KEY, name TEXT, slug TEXT, is_active INTEGER DEFAULT 1,
      sort_order INTEGER DEFAULT 0, rule_json TEXT DEFAULT '', last_filled_at TEXT,
      last_filled_count INTEGER DEFAULT 0, updated_at TEXT
    );
    CREATE TABLE collection_products (
      collection_id TEXT, product_id TEXT, sort_order INTEGER DEFAULT 0,
      PRIMARY KEY (collection_id, product_id)
    );
  `);
  db.prepare('INSERT INTO categories VALUES (?,?,?,?)').run('c-home', 'Home, Furniture & Kitchen', null, 'home');
  db.prepare('INSERT INTO categories VALUES (?,?,?,?)').run('c-kitchen', 'The Kitchen Table', 'c-home', 'kitchen');
  db.prepare('INSERT INTO categories VALUES (?,?,?,?)').run('c-mug', 'Dinnerware & Drinkware', 'c-kitchen', 'mugs');
  db.prepare('INSERT INTO brands VALUES (?,?,?)').run('b1', 'Le Creuset', 'le-creuset');

  const p = db.prepare('INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?)');
  p.run('real-1', 'Stoneware Mug', 'stoneware-mug', 'b1', 'c-mug', 'published', null, 6400, 6400);
  p.run('real-2', 'Serving Bowl', 'serving-bowl', 'b1', 'c-mug', 'published', null, 9000, 9000);
  p.run('cheap', 'Plastic Mug', 'plastic-mug', 'b1', 'c-mug', 'published', null, 199, 199);
  p.run('draft', 'Draft Bowl', 'draft-bowl', 'b1', 'c-mug', 'draft', null, 9000, 9000);

  db.prepare('INSERT INTO collections (id,name,slug,is_active,rule_json) VALUES (?,?,?,?,?)').run(
    'col-quiet', 'Quiet Luxury', 'quiet-luxury', 1, '',
  );
  db.prepare('INSERT INTO collections (id,name,slug,is_active,rule_json) VALUES (?,?,?,?,?)').run(
    'col-hand', 'Editor Picks', 'editor-picks', 1, '',
  );
  // A stale member on the rule-driven collection, and a manual member on the
  // hand-stocked one.
  db.prepare('INSERT INTO collection_products VALUES (?,?,?)').run('col-quiet', 'cheap', 0);
  db.prepare('INSERT INTO collection_products VALUES (?,?,?)').run('col-hand', 'cheap', 0);
  db.close();
}

beforeEach(() => {
  fs.rmSync(dbPath, { force: true });
  process.env.TEST_FILL_DB = dbPath;
  seedDb();
});

afterAll(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

const members = (collectionId: string) => {
  const db = new Database(dbPath, { readonly: true });
  const rows = db.prepare('SELECT product_id FROM collection_products WHERE collection_id = ? ORDER BY sort_order').all(collectionId) as { product_id: string }[];
  db.close();
  return rows.map((r) => r.product_id);
};

describe('filling a rule-driven collection', () => {
  it('replaces membership with exactly what the rule selects', () => {
    const report = fillCollection('quiet-luxury');
    expect(report.outcome).toBe('filled');
    // "cheap" was a stale member (below the price floor) and is gone.
    expect(members('col-quiet')).not.toContain('cheap');
    expect(members('col-quiet').sort()).toEqual(['real-1', 'real-2']);
    // The draft never joins, however well it would fit.
    expect(members('col-quiet')).not.toContain('draft');
  });

  it('records when it ran and how many it kept', () => {
    fillCollection('quiet-luxury');
    const db = new Database(dbPath, { readonly: true });
    const row = db.prepare('SELECT last_filled_at, last_filled_count, rule_json FROM collections WHERE id = ?').get('col-quiet') as any;
    db.close();
    expect(row.last_filled_at).toBeTruthy();
    expect(row.last_filled_count).toBe(2);
    // The rule is persisted, so the panel edits the same definition later runs use.
    expect(JSON.parse(row.rule_json).minPrice).toBe(5000);
  });

  it('leaves the members alone when the rule selects nothing', () => {
    const db = new Database(dbPath);
    // A rule that cannot match anything in this catalogue.
    db.prepare("UPDATE collections SET rule_json = ? WHERE id = 'col-quiet'").run(
      JSON.stringify({ categoryNamesAnyOf: ['yachts'] }),
    );
    db.close();

    const before = members('col-quiet');
    const report = fillCollection('quiet-luxury');
    expect(report.outcome).toBe('empty-selection');
    expect(members('col-quiet')).toEqual(before);
  });

  it('never touches a hand-stocked collection', () => {
    const report = fillAllCollections().find((r) => r.slug === 'editor-picks');
    expect(report?.outcome).toBe('no-rule');
    expect(members('col-hand')).toEqual(['cheap']);
  });

  it('reports a bad stored rule instead of guessing', () => {
    const db = new Database(dbPath);
    db.prepare("UPDATE collections SET rule_json = '{not json' WHERE id = 'col-quiet'").run();
    db.close();
    const report = fillCollection('quiet-luxury');
    expect(report.outcome).toBe('error');
    expect(report.note).toContain('not valid JSON');
  });

  it('reports an unknown slug instead of creating a collection', () => {
    const report = fillCollection('does-not-exist');
    expect(report.outcome).toBe('error');
    const db = new Database(dbPath, { readonly: true });
    const n = (db.prepare("SELECT COUNT(*) c FROM collections WHERE slug = 'does-not-exist'").get() as any).c;
    db.close();
    expect(n).toBe(0);
  });

  it('only ever inserts ids that exist in products', () => {
    fillCollection('quiet-luxury');
    const db = new Database(dbPath, { readonly: true });
    const orphans = db
      .prepare(
        `SELECT cp.product_id FROM collection_products cp
          LEFT JOIN products p ON p.id = cp.product_id WHERE p.id IS NULL`,
      )
      .all() as { product_id: string }[];
    db.close();
    expect(orphans).toEqual([]);
  });
});
