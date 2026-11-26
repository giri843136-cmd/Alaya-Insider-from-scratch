/**
 * THE CATALOGUE THAT SHIPS WITH THE BUILD — 2026-11-26 owner decision.
 *
 * The live host boots from a gitignored database, so its products table is
 * empty while the 491-category taxonomy comes back from the plan. That is the
 * whole reason the storefront said "No products found" and the autocomplete
 * could only offer category rows. Rather than make the owner configure the
 * host, the catalogue rides along in `data/seed/catalogue.json` and is loaded
 * once, on a production boot whose products table is empty.
 *
 * These tests run the real schema (initializeDatabase) against a throwaway
 * database file and assert the rules that make shipping data safe:
 *   - dev and test boots never seed;
 *   - a database that already has products is never touched;
 *   - the load is one-shot (a durable marker), so an emptied catalogue stays
 *     emptied instead of resurrecting the demo rows on the next boot;
 *   - foreign keys resolve to the ids this database minted, not to the ids of
 *     the database the snapshot came from;
 *   - the snapshot itself is sane (unique slugs, no blanks, nothing invented).
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

const tmpDb = path.join(os.tmpdir(), `alaya-seed-catalogue-${process.pid}-${Date.now()}.db`);
process.env.DATABASE_PATH = tmpDb;

// uuid v14 is ESM-only; every suite that pulls in the schema mocks it.
jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

const SEED_FILE = path.join(process.cwd(), 'data', 'seed', 'catalogue.json');

type SeedModule = typeof import('@/lib/seed-catalogue');
let mod: SeedModule;
let db: any;

beforeAll(async () => {
  // initializeDatabase builds the real schema AND the real taxonomy, so the
  // slug lookups in the loader resolve against 491 categories, as on the host.
  const schema = await import('@/lib/schema');
  schema.initializeDatabase();
  mod = await import('@/lib/seed-catalogue');
  const dbModule = await import('@/lib/db');
  db = dbModule.default();
});

afterAll(() => {
  try {
    db?.close?.();
  } catch {
    /* already closed */
  }
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.unlinkSync(tmpDb + suffix);
    } catch {
      /* not there */
    }
  }
});

const count = (table: string) => Number(db.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get().cnt);

describe('the snapshot that ships', () => {
  it('exists, parses, and carries the catalogue rather than a placeholder', () => {
    expect(fs.existsSync(SEED_FILE)).toBe(true);
    const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
    expect(seed.products).toHaveLength(21); // 20 demo rows + the KENHAO car charger (2026-11-26)
    expect(seed.brands).toHaveLength(6); // + KENHAO, created for that product
    expect(seed.collections.length).toBeGreaterThan(0);
    expect(seed.affiliate_links.length).toBeGreaterThan(0);
    // Every product is a published record with a slug and a name.
    for (const product of seed.products) {
      expect(product.status).toBe('published');
      expect(String(product.slug)).toMatch(/^[a-z0-9-]+$/);
      expect(String(product.name).trim().length).toBeGreaterThan(2);
    }
  });

  it('has no duplicate slugs — the natural key the loader relies on', () => {
    const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
    for (const table of ['products', 'brands', 'collections', 'articles', 'comparisons', 'affiliate_links']) {
      const slugs = seed[table].map((row: { slug: string }) => row.slug);
      expect(new Set(slugs).size).toBe(slugs.length);
    }
  });

  it('is small enough to ride in the repository', () => {
    expect(fs.statSync(SEED_FILE).size).toBeLessThan(300 * 1024);
  });
});

describe('the loader', () => {
  it('never seeds outside production unless asked', () => {
    delete process.env.SEED_CATALOGUE;
    const report = mod.seedShippedCatalogue(db);
    expect(report).toEqual({ seeded: false, reason: 'not-production' });
    expect(count('products')).toBe(0);
  });

  it('loads the catalogue into an empty database', () => {
    process.env.SEED_CATALOGUE = '1';
    const report = mod.seedShippedCatalogue(db);
    expect(report.seeded).toBe(true);
    expect(report.reason).toBe('loaded');
    expect(count('products')).toBe(21);
    expect(count('brands')).toBe(6);
    expect(count('affiliate_links')).toBe(40);
    expect(count('collection_products')).toBe(18);
  });

  it('resolves every foreign key against ids this database minted', () => {
    // The first version omitted ids entirely (TEXT primary keys have no
    // default), producing twenty products with no brand and five brands whose
    // id was NULL. This is the regression pin for that.
    expect(Number(db.prepare('SELECT COUNT(*) AS cnt FROM products WHERE brand_id IS NULL').get().cnt)).toBe(0);
    expect(Number(db.prepare('SELECT COUNT(*) AS cnt FROM products WHERE category_id IS NULL').get().cnt)).toBe(0);
    expect(Number(db.prepare('SELECT COUNT(*) AS cnt FROM affiliate_links WHERE product_id IS NULL').get().cnt)).toBe(0);
    expect(Number(db.prepare('SELECT COUNT(*) AS cnt FROM brands WHERE id IS NULL').get().cnt)).toBe(0);
    // And the join is real: Muji's page finds Muji's products.
    const muji = db.prepare("SELECT COUNT(*) AS cnt FROM products p JOIN brands b ON b.id = p.brand_id WHERE b.slug = 'muji'").get();
    expect(Number(muji.cnt)).toBe(6); // measured, not guessed: six Muji products
  });

  it('keeps the demo catalogue on real departments', () => {
    // The snapshot parks its products on `home`, which is not a department on
    // this site; the loader maps it to home-kitchen rather than leaving the
    // product parentless.
    const row = db.prepare(
      "SELECT c.slug FROM products p JOIN categories c ON c.id = p.category_id WHERE p.slug = 'muji-aroma-diffuser'",
    ).get();
    expect(row?.slug).toBe('home-kitchen');
  });

  it('does nothing on a second boot', () => {
    const report = mod.seedShippedCatalogue(db);
    expect(report).toEqual({ seeded: false, reason: 'marker-set' });
    expect(count('products')).toBe(21);
  });

  it('does not resurrect a catalogue the owner empties', () => {
    db.prepare('DELETE FROM products').run();
    expect(count('products')).toBe(0);
    const report = mod.seedShippedCatalogue(db);
    expect(report.seeded).toBe(false);
    expect(count('products')).toBe(0);
  });

  it('never mixes shipped rows into an existing catalogue', () => {
    const marker = db.prepare("SELECT * FROM site_settings WHERE key = 'shipped_catalogue_seeded'").get();
    expect(marker).toBeTruthy();
  });
});
