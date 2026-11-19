/**
 * PRODUCTS PAGINATOR — the window and the clamp.
 *
 * The catalogue's page-size is 20 and the seeded demo DB has fewer rows than
 * that, so the numbered paginator is invisible in a dev browser. This suite
 * builds a 45-row catalogue in a temp DB and pins the behaviour that a
 * compile check cannot see:
 *
 *   1. page 1 / 2 are full 20-row pages, page 3 carries the remainder;
 *   2. `page=999` CLAMPS to the last real page (200 + 5 rows), never an empty
 *      grid under a "999 of 3" label;
 *   3. page 0 / NaN behave like page 1;
 *   4. limit is honoured and never exceeds 100.
 */
import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';

const tmpDbPath = os.tmpdir() + `/alaya-paginator-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({ v4: () => `pg-${Math.random().toString(36).slice(2)}` }));

describe('PRODUCTS PAGINATOR — windowed pages, clamped tail', () => {
  let db: Database.Database;
  let getProductsPageData: (q?: any) => Promise<any>;
  let total = 0;

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase();
    schema.seedRoles();
    schema.seedAdmin();
    schema.seedHomepageSections();
    schema.seedSettings();
    schema.seedPages();
    (await import('@/lib/seed-demo')).seedDemoData();

    db = new Database(tmpDbPath);
    const cols = (db.prepare('PRAGMA table_info(products)').all() as any[]).map((r) => r.name);
    const base = db.prepare("SELECT * FROM products WHERE status='published' AND deleted_at IS NULL LIMIT 1").get() as any;
    expect(base).toBeTruthy();
    const insert = db.prepare(
      `INSERT INTO products (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
    );
    for (let i = 0; i < 39; i++) {
      const row = { ...base, id: `pg-${i}`, slug: `pg-${i}`, name: `Paginator fixture ${i}` };
      insert.run(...cols.map((c) => row[c]));
    }
    ({ getProductsPageData } = await import('@/lib/products-page-data'));
    total = (await getProductsPageData({ page: 1, limit: 20 })).pagination.total;
  });

  afterAll(() => {
    try { db.close(); } catch {}
    try { fs.unlinkSync(tmpDbPath); } catch {}
  });

  test('the fixture is big enough to paginate at the real page size', () => {
    expect(total).toBeGreaterThan(40);
    expect(total).toBeGreaterThan(20);
  });

  test('pages 1 and 2 are full; the tail carries the remainder', async () => {
    const p1 = await getProductsPageData({ page: 1, limit: 20 });
    const p2 = await getProductsPageData({ page: 2, limit: 20 });
    const totalPages = p1.pagination.totalPages;
    const last = await getProductsPageData({ page: totalPages, limit: 20 });

    expect(totalPages).toBe(Math.ceil(total / 20));
    expect(p1.products.length).toBe(20);
    expect(p2.products.length).toBe(20);
    expect(last.products.length).toBe(total - (totalPages - 1) * 20);
    // no row appears on two pages:
    const ids = new Set([...p1.products, ...p2.products].map((p: any) => p.slug));
    expect(ids.size).toBe(40);
  });

  test('page=999 clamps to the last page — 200 with rows, not an empty grid', async () => {
    const p1 = await getProductsPageData({ page: 1, limit: 20 });
    const past = await getProductsPageData({ page: 999, limit: 20 });
    const last = await getProductsPageData({ page: p1.pagination.totalPages, limit: 20 });

    expect(past.pagination.page).toBe(p1.pagination.totalPages);
    expect(past.products.length).toBe(last.products.length);
    expect(past.products.length).toBeGreaterThan(0);
    expect(past.products.map((p: any) => p.slug)).toEqual(last.products.map((p: any) => p.slug));
  });

  test('page 0 / NaN behave like page 1; limit is capped at 100', async () => {
    const one = await getProductsPageData({ page: 1, limit: 20 });
    expect((await getProductsPageData({ page: 0, limit: 20 })).pagination.page).toBe(1);
    expect((await getProductsPageData({ page: Number.NaN as any, limit: 20 })).pagination.page).toBe(1);
    expect((await getProductsPageData({ page: 1, limit: 500 })).pagination.limit).toBe(100);
    expect((await getProductsPageData({ page: 1, limit: 100 })).products.length).toBe(Math.min(total, 100));
    expect(one.pagination.page).toBe(1);
  });
});
