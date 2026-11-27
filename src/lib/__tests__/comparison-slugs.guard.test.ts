/**
 * GUARD — a comparison must survive a rebuild.
 *
 * Owner: "go ahead" (2026-11-27), on the one reference that was still not
 * automatic. Every other reference in the shipped snapshot is a SLUG, because the
 * receiving database mints its own ids. Comparisons were the exception: they
 * carried `product_ids` — a JSON list from whichever database wrote the file. So
 * after any rebuild (a deploy that replaced the database, a purge-and-reseed, a
 * move to a new host) a comparison pointed at ids that did not exist: the page
 * rendered an empty table and the sitemap silently dropped it.
 *
 * Now they travel as `product_slugs`, in the author's order, and the loader mints
 * ids on arrival. Two pins: the snapshot never carries another database's ids,
 * and a round trip resolves to the right products — in the right column order.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import Database from 'better-sqlite3';

jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'comparison-slugs-'));
const root = process.cwd();

function openDb(name: string): Database.Database {
  const file = path.join(tmpRoot, `${name}.db`);
  process.env.DATABASE_PATH = file;
  jest.resetModules();
  const { initializeDatabase } = require('@/lib/schema');
  initializeDatabase();
  return new Database(file);
}

function addProduct(db: Database.Database, id: string, slug: string): void {
  db.prepare(
    `INSERT INTO products (id, name, slug, status, created_at, updated_at)
     VALUES (?, ?, ?, 'published', datetime('now'), datetime('now'))`,
  ).run(id, `Product ${slug}`, slug);
}

function addComparison(db: Database.Database, ids: string[]): void {
  db.prepare(
    `INSERT INTO comparisons (id, title, slug, description, product_ids, status)
     VALUES ('cmp-1', 'A vs B', 'a-vs-b', '', ?, 'published')`,
  ).run(JSON.stringify(ids));
}

afterAll(() => {
  process.chdir(root);
  delete process.env.SEED_CATALOGUE;
  fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe('comparisons travel as slugs, never as another database\'s ids', () => {
  it('writes product_slugs in the author\'s order and no product_ids at all', () => {
    const db = openDb('source');
    addProduct(db, 'id-alpha', 'alpha');
    addProduct(db, 'id-beta', 'beta');
    addProduct(db, 'id-gamma', 'gamma');
    // Deliberately NOT alphabetical: the order is a column order in the table.
    addComparison(db, ['id-beta', 'id-alpha', 'id-missing']);

    const { buildCatalogueSnapshot } = require('@/lib/catalogue-snapshot');
    const snapshot = buildCatalogueSnapshot(db);
    const comparison = snapshot.comparisons[0] as any;

    expect(comparison.product_slugs).toEqual(['beta', 'alpha']); // order kept, dead id dropped
    expect(comparison.product_ids).toBeUndefined(); // no foreign id space travels
    db.close();
  });

  it('resolves to the receiving database\'s own ids after a round trip', () => {
    const source = openDb('src2');
    addProduct(source, 'src-1', 'first-thing');
    addProduct(source, 'src-2', 'second-thing');
    addComparison(source, ['src-2', 'src-1']);

    const { buildCatalogueSnapshot } = require('@/lib/catalogue-snapshot');
    const snapshot = buildCatalogueSnapshot(source);
    source.close();

    // Ship it as the seed file a boot would read, in a deployment of its own.
    const site = path.join(tmpRoot, 'public_html');
    fs.mkdirSync(path.join(site, 'data', 'seed'), { recursive: true });
    fs.writeFileSync(path.join(site, 'data', 'seed', 'catalogue.json'), JSON.stringify(snapshot));

    const target = openDb('target');
    process.chdir(site);
    process.env.NODE_ENV = 'production';
    process.env.SEED_CATALOGUE = '1';
    jest.resetModules();
    const { seedShippedCatalogue } = require('@/lib/seed-catalogue');
    const report = seedShippedCatalogue(target);
    expect(report.seeded).toBe(true);

    // The ids in the target database are its own minted ones…
    const row = target.prepare('SELECT product_ids FROM comparisons WHERE slug = ?').get('a-vs-b') as any;
    const ids: string[] = JSON.parse(row.product_ids);
    expect(ids).toHaveLength(2);
    expect(ids).not.toContain('src-1');
    expect(ids).not.toContain('src-2');

    // …and they resolve to the same products, in the same column order.
    const slugs = ids.map(
      (id) => (target.prepare('SELECT slug FROM products WHERE id = ?').get(id) as any)?.slug,
    );
    expect(slugs).toEqual(['second-thing', 'first-thing']);

    process.chdir(root);
    target.close();
  });

  it('still accepts an older snapshot that carries ids', () => {
    const target = openDb('legacy');
    addProduct(target, 'keep-1', 'keep-one');

    const site = path.join(tmpRoot, 'legacy_site');
    fs.mkdirSync(path.join(site, 'data', 'seed'), { recursive: true });
    fs.writeFileSync(
      path.join(site, 'data', 'seed', 'catalogue.json'),
      JSON.stringify({
        version: 1,
        brands: [],
        // The loader stands down on an empty products list, so a legacy
        // snapshot needs at least the catalogue it describes.
        products: [{ name: 'Keep One', slug: 'keep-one', status: 'published' }],
        collections: [],
        collection_products: [],
        articles: [],
        comparisons: [
          { title: 'Old', slug: 'old', description: '', product_ids: JSON.stringify(['keep-1']), status: 'published' },
        ],
        affiliate_links: [],
      }),
    );
    // A database with rows present stands down (catalogue-present), so seed a
    // fresh one to prove the legacy shape is accepted rather than rewritten.
    const fresh = openDb('legacy-target');
    process.chdir(site);
    process.env.NODE_ENV = 'production';
    process.env.SEED_CATALOGUE = '1';
    jest.resetModules();
    const { seedShippedCatalogue } = require('@/lib/seed-catalogue');
    seedShippedCatalogue(fresh);

    const row = fresh.prepare('SELECT product_ids FROM comparisons WHERE slug = ?').get('old') as any;
    expect(JSON.parse(row.product_ids)).toEqual(['keep-1']); // untouched, not invented

    process.chdir(root);
    target.close();
    fresh.close();
  });
});
