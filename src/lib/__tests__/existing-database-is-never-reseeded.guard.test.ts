/**
 * GUARD — an existing database is never auto-seeded over.
 *
 * Owner brief, 2026-11-27 §8: "An empty or temporarily unavailable database
 * never triggers uncontrolled catalogue reimport." and "Existing administrator
 * data is never overwritten by default catalogue records."
 *
 * The build-time catalogue exists so a brand-new install has something to show.
 * It must fire on a FIRST install and never again: a database file that was
 * already on disk belongs to the administrator, and an empty products table
 * inside it is either their decision (they deleted everything) or a fault for a
 * human — not a licence to import 21 rows.
 *
 * `ensureDbReady()` decides this by asking, BEFORE it opens the database,
 * whether the file already existed, and passing the answer down. `SEED_CATALOGUE=1`
 * remains the explicit operator override.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-existing-db-'));
const tmpDb = path.join(workDir, 'alaya.db');
process.env.DATABASE_PATH = tmpDb;

jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

let db: any;
let seedShippedCatalogue: any;

beforeAll(async () => {
  process.env.NODE_ENV = 'production';
  const schema = await import('@/lib/schema');
  schema.initializeDatabase();
  db = (await import('@/lib/db')).default();
  ({ seedShippedCatalogue } = await import('@/lib/seed-catalogue'));
});

afterAll(() => {
  try {
    db?.close?.();
  } catch {
    /* already closed */
  }
  try {
    fs.rmSync(workDir, { recursive: true, force: true });
  } catch {
    /* not there */
  }
});

function emptyCatalogueAndMarkers() {
  db.prepare('DELETE FROM products').run();
  db.prepare("DELETE FROM site_settings WHERE key IN ('shipped_catalogue_seeded','demo_seed_completed')").run();
}

describe('seeding is a first-install act, not a recurring repair', () => {
  it('a database that already existed is left alone, even with an empty catalogue', () => {
    emptyCatalogueAndMarkers();
    const report = seedShippedCatalogue(db, { dbFileExisted: true });
    expect(report.seeded).toBe(false);
    expect(report.reason).toBe('existing-database');
    expect(db.prepare('SELECT COUNT(*) AS n FROM products').get().n).toBe(0);
  });

  it('a genuinely new installation still gets its catalogue', () => {
    const report = seedShippedCatalogue(db, { dbFileExisted: false });
    expect(report.seeded).toBe(true);
    expect(report.counts.products).toBeGreaterThan(0);
  });

  it('an operator can still ask for a load explicitly (SEED_CATALOGUE=1)', () => {
    emptyCatalogueAndMarkers();
    process.env.SEED_CATALOGUE = '1';
    try {
      const report = seedShippedCatalogue(db, { dbFileExisted: true });
      expect(report.seeded).toBe(true);
    } finally {
      delete process.env.SEED_CATALOGUE;
    }
  });

  it('repeated starts never duplicate products', () => {
    const before = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
    seedShippedCatalogue(db, { dbFileExisted: false });
    seedShippedCatalogue(db, { dbFileExisted: false });
    const after = db.prepare('SELECT COUNT(*) AS n FROM products').get().n;
    expect(after).toBe(before);
    expect(db.prepare('SELECT slug, COUNT(*) n FROM products GROUP BY slug HAVING n > 1').all()).toEqual([]);
  });

  it('development and test boots never seed (fixtures stay out of production paths)', () => {
    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    try {
      emptyCatalogueAndMarkers();
      const report = seedShippedCatalogue(db, { dbFileExisted: false });
      expect(report.seeded).toBe(false);
      expect(report.reason).toBe('not-production');
    } finally {
      process.env.NODE_ENV = env;
    }
  });
});
