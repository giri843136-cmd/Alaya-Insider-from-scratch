/**
 * GUARD — the catalogue that ships with the build must actually ship.
 *
 * Live failure, 2026-11-26. A host answered:
 *
 *   { "products": 0, "brands": 0, "categories": 452, "productImageFiles": 110 }
 *
 * Every page rendered, nothing appeared. The deploy carried `.next`, `public`
 * and `node_modules` — but not `data/`: `data/alaya.db` is gitignored, and
 * `data/seed/catalogue.json`, although tracked, simply was not in the artifact.
 * So the boot loader looked for the seed file, did not find it, and returned
 * `reason: 'no-seed-file'` into the void. Categories came back because that
 * taxonomy is compiled into `src/`, not read from disk.
 *
 * The rule this suite pins: a build with NO `data/` directory on disk still
 * seeds the catalogue, because the same tracked JSON is imported statically and
 * inlined into the server bundle by webpack.
 */
import fs from 'fs';
import path from 'path';
import os from 'os';
import Database from 'better-sqlite3';

// `uuid` ships ESM that this jest transform does not parse; the loader only
// needs *some* id generator.
jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

const ROOT = path.resolve(__dirname, '../../..');

describe('shipped catalogue survives a deploy without data/', () => {
  it('the seed file is still the single tracked source of truth', () => {
    const file = path.join(ROOT, 'data/seed/catalogue.json');
    expect(fs.existsSync(file)).toBe(true);
    const seed = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(Array.isArray(seed.products)).toBe(true);
    expect(seed.products.length).toBeGreaterThan(0);
    expect(Array.isArray(seed.brands)).toBe(true);
  });

  it('seed-catalogue imports it statically (so it is in the bundle, not a path)', () => {
    const src = fs.readFileSync(path.join(ROOT, 'src/lib/seed-catalogue.ts'), 'utf8');
    expect(src).toMatch(/import bundledCatalogueSeed from '\.\.\/\.\.\/data\/seed\/catalogue\.json'/);
    // and the disk read is now a first attempt, not the only one
    expect(src).toMatch(/if \(isUsableSeed\(parsed\)\)/);
    expect(src).toMatch(/if \(isUsableSeed\(bundled\)\)/);
  });

  describe('loadCatalogueSeed', () => {
    const cwd = process.cwd();
    let tmp: string;

    beforeEach(() => {
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'no-data-'));
      process.chdir(tmp); // a deploy root with no data/ at all
      jest.resetModules();
    });

    afterEach(() => {
      process.chdir(cwd);
      fs.rmSync(tmp, { recursive: true, force: true });
    });

    it('falls back to the bundled copy when data/seed/catalogue.json is absent', () => {
      const { loadCatalogueSeed, seedFileOnDisk, bundledSeedAvailable } = require('@/lib/seed-catalogue');
      expect(seedFileOnDisk()).toBe(false);
      expect(bundledSeedAvailable()).toBe(true);
      const seed = loadCatalogueSeed();
      expect(seed).not.toBeNull();
      expect(seed!.products.length).toBeGreaterThan(0);
    });

    it('prefers the file on disk when an operator has put one there', () => {
      fs.mkdirSync(path.join(tmp, 'data', 'seed'), { recursive: true });
      const handmade = {
        version: 1,
        brands: [],
        products: [{ slug: 'operator-owned', name: 'Operator Owned' }],
        collections: [],
        collection_products: [],
        articles: [],
        comparisons: [],
        affiliate_links: [],
      };
      fs.writeFileSync(path.join(tmp, 'data', 'seed', 'catalogue.json'), JSON.stringify(handmade));
      const { loadCatalogueSeed, seedFileOnDisk } = require('@/lib/seed-catalogue');
      expect(seedFileOnDisk()).toBe(true);
      const seed = loadCatalogueSeed();
      expect(seed!.products).toHaveLength(1);
      expect(seed!.products[0]).toMatchObject({ slug: 'operator-owned' });
    });
  });

  it('an empty database with no data/ on disk still ends up with products', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'empty-db-'));
    const cwd = process.cwd();
    const prev = { ...process.env };
    process.chdir(tmp);
    process.env.NODE_ENV = 'production';
    process.env.DATABASE_PATH = path.join(tmp, 'fresh.db');
    jest.resetModules();
    try {
      const { initializeDatabase } = require('@/lib/schema');
      initializeDatabase();
      const { seedShippedCatalogue, lastSeedReport } = require('@/lib/seed-catalogue');
      const db = new Database(process.env.DATABASE_PATH);
      const report = seedShippedCatalogue(db);
      expect(report.seeded).toBe(true);
      expect(report.reason).toBe('loaded');
      const count = Number((db.prepare('SELECT COUNT(*) AS c FROM products').get() as any).c);
      expect(count).toBeGreaterThan(0);
      expect(lastSeedReport()).toMatchObject({ seeded: true });
      db.close();
    } finally {
      process.chdir(cwd);
      process.env = prev;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('never touches a database that already has products', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'has-db-'));
    const cwd = process.cwd();
    const prev = { ...process.env };
    process.chdir(tmp);
    process.env.NODE_ENV = 'production';
    process.env.DATABASE_PATH = path.join(tmp, 'full.db');
    jest.resetModules();
    try {
      const { initializeDatabase } = require('@/lib/schema');
      initializeDatabase();
      const db = new Database(process.env.DATABASE_PATH);
      db.prepare(
        `INSERT INTO products (id, name, slug, current_price, status) VALUES ('keep-me','Operator Product','operator-product',1,'published')`,
      ).run();
      const { seedShippedCatalogue } = require('@/lib/seed-catalogue');
      const report = seedShippedCatalogue(db);
      expect(report.seeded).toBe(false);
      expect(report.reason).toBe('catalogue-present');
      const rows = db.prepare('SELECT slug FROM products').all() as any[];
      expect(rows).toHaveLength(1);
      expect(rows[0].slug).toBe('operator-product');
      db.close();
    } finally {
      process.chdir(cwd);
      process.env = prev;
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
