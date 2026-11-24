/**
 * TYPO-TOLERANT /products — the fallback in the real query path, not the matcher.
 *
 * unit-fuzzy-search.test.ts pins the algorithm. This pins the behaviour a
 * visitor sees: a misspelt query that matches nothing exactly must still find
 * the product, must say it is a close match, and must NOT loosen the exact
 * path (a wrong result for a right query is worse than no result).
 */
const tmpDbPath = require('os').tmpdir() + `/alaya-fuzzy-products-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.DATABASE_PATH = tmpDbPath;
process.env.NODE_ENV = 'test';
process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}` }));

import getDb from '@/lib/db';
import { initializeDatabase } from '@/lib/schema';
import { getProductsPageData } from '@/lib/products-page-data';

beforeAll(() => {
  initializeDatabase();
  const db = getDb();
  const ins = db.prepare(
    `INSERT INTO products (id, name, slug, status, short_description, tags)
     VALUES (?, ?, ?, 'published', ?, ?)`
  );
  ins.run('p-diff', 'Muji Aroma Diffuser', 'muji-aroma-diffuser', 'Ultrasonic diffuser with warm light', '["diffuser","home"]');
  ins.run('p-wash', 'Aesop Resurrection Hand Wash', 'aesop-hand-wash', 'Gentle hand wash', '["hand wash","beauty"]');
});

describe('/products text search', () => {
  it('finds the product behind a misspelling and flags it as a close match', async () => {
    const data = await getProductsPageData({ search: 'muji difusor' });
    expect(data.products.map((p: any) => p.slug)).toEqual(['muji-aroma-diffuser']);
    expect(data.fuzzy).toBe(true);
    expect((data.suggestion || '').toLowerCase()).toContain('diffuser');
  });

  it('leaves an exact match unflagged (the sentence never appears over a real hit)', async () => {
    const data = await getProductsPageData({ search: 'aroma diffuser' });
    expect(data.products.length).toBeGreaterThan(0);
    expect(data.fuzzy).toBe(false);
  });

  it('does not invent a match for an unrelated query', async () => {
    const data = await getProductsPageData({ search: 'tractor tyre' });
    expect(data.products).toEqual([]);
    expect(data.fuzzy).toBe(false);
  });

  it('keeps structural filters applied on the fuzzy pass', async () => {
    // No such brand → the fallback must not leak products from other brands.
    const data = await getProductsPageData({ search: 'muji difusor', brand: 'aesop' });
    expect(data.products).toEqual([]);
  });
});
