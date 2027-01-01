/**
 * /api/compare/products — the endpoint behind the shopper's own comparison.
 *
 * Owner, 2026-11-30: comparing must be "completely user choice". The tray in the
 * browser holds slugs; this endpoint turns them into columns. It is exercised
 * here against a real in-memory database, because three of its promises are
 * behaviours, not shapes:
 *   • it answers for ANY published product (no curated list anywhere),
 *   • it keeps the order the shopper chose,
 *   • a draft, a soft-deleted row or an unknown slug simply does not appear —
 *     and no commercial field (price, rating, tracking, affiliate URL) is in the
 *     answer.
 */
import Database from 'better-sqlite3';
import { NextRequest } from 'next/server';

process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('@/lib/rate-limit', () => ({
  rateLimit: () => ({ allowed: true }),
  getClientIP: () => '127.0.0.1',
}));

const db = new Database(':memory:');
jest.mock('@/lib/db', () => ({ __esModule: true, default: () => db }));


const { GET } = require('../../app/api/compare/products/route') as { GET: (req: NextRequest) => Promise<Response> };

let insert: any;

beforeAll(() => {
  db.exec(`
    CREATE TABLE brands (id TEXT PRIMARY KEY, name TEXT, slug TEXT);
    CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT, slug TEXT);
    CREATE TABLE products (global_market_scope TEXT DEFAULT 'worldwide',
      id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT UNIQUE, status TEXT, deleted_at TEXT,
      primary_image TEXT, gallery_images TEXT, image_alt TEXT, short_description TEXT, why_we_recommend TEXT,
      best_for TEXT, pros TEXT, cons TEXT, specifications TEXT, current_price REAL, rating REAL,
      amazon_url TEXT, global_affiliate_url TEXT, brand_id TEXT, category_id TEXT, subcategory_id TEXT
    );
  `);
  insert = db.prepare(`
    INSERT INTO products (id, name, slug, status, deleted_at, primary_image, best_for, pros, cons,
                          specifications, current_price, rating, amazon_url, global_affiliate_url, brand_id, category_id)
    VALUES (@id, @name, @slug, @status, @deleted, @image, @bestFor, @pros, @cons,
            @specs, 42.5, 4.8, 'https://amazon.in/dp/SECRET', 'https://amazon.com/dp/SECRET', @brand, @category)
  `);
  db.prepare("INSERT INTO brands VALUES ('b1','Alaya Test','alaya-test')").run();
  db.prepare("INSERT INTO categories VALUES ('c1','Baby & Nursery','baby-nursery')").run();

  insert.run({
    id: 'p1', name: 'Crib A', slug: 'crib-a', status: 'published', deleted: null,
    image: '/img/a.webp', bestFor: 'Small rooms', pros: '["Folds flat","Light"]', cons: '["Two-hand fold"]',
    specs: '{"Weight":"9 kg","Material":"Oak"}', brand: 'b1', category: 'c1',
  });
  insert.run({
    id: 'p2', name: 'Crib B', slug: 'crib-b', status: 'published', deleted: null,
    image: '/img/b.webp', bestFor: 'Long use', pros: '["Grows with the child"]', cons: '["Heavy"]',
    specs: '{"Weight":"14 kg","Material":"Pine","Mattress":"Included"}', brand: 'b1', category: 'c1',
  });
  insert.run({
    id: 'p3', name: 'Draft Crib', slug: 'draft-crib', status: 'draft', deleted: null,
    image: '', bestFor: '', pros: '[]', cons: '[]', specs: '{}', brand: 'b1', category: 'c1',
  });
  insert.run({
    id: 'p4', name: 'Deleted Crib', slug: 'deleted-crib', status: 'published', deleted: '2026-11-01',
    image: '', bestFor: '', pros: '[]', cons: '[]', specs: '{}', brand: 'b1', category: 'c1',
  });
});

const call = async (query: string) => {
  const res = await GET(new NextRequest(`http://localhost/api/compare/products${query}`));
  return { status: res.status, body: await res.json() };
};

describe('/api/compare/products', () => {
  test('any published product answers, in the order the shopper chose', async () => {
    const { status, body } = await call('?slugs=crib-b,crib-a');
    expect(status).toBe(200);
    expect(body.products.map((p: any) => p.slug)).toEqual(['crib-b', 'crib-a']);
  });

  test('customer comparison never displays an adjacent marketplace product photo', async () => {
    const wrong='https://img.tatacliq.com/MP7654321_photo.jpg';
    const right='https://img.tatacliq.com/MP1234567_photo.jpg';
    db.prepare('UPDATE products SET slug=?, primary_image=?, gallery_images=? WHERE id=?')
      .run('crib-mp1234567',wrong,JSON.stringify([right]),'p1');
    try {
      expect((await call('?slugs=crib-mp1234567')).body.products[0].image).toBe(right);
      db.prepare("UPDATE products SET gallery_images='[]' WHERE id='p1'").run();
      expect((await call('?slugs=crib-mp1234567')).body.products[0].image).toBe('');
    } finally {
      db.prepare("UPDATE products SET slug='crib-a',primary_image='/img/a.webp',gallery_images=NULL WHERE id='p1'").run();
    }
  });

  test('drafts, soft-deleted rows and unknown slugs never become columns', async () => {
    const { body } = await call('?slugs=crib-a,draft-crib,deleted-crib,no-such-product');
    expect(body.products.map((p: any) => p.slug)).toEqual(['crib-a']);
  });

  test('the answer carries the editorial copy the table prints', async () => {
    const { body } = await call('?slugs=crib-b');
    const row = body.products[0];
    expect(row.name).toBe('Crib B');
    expect(row.brand).toBe('Alaya Test');
    expect(row.category).toBe('Baby & Nursery');
    expect(row.best_for).toBe('Long use');
    expect(row.pros).toEqual(['Grows with the child']);
    expect(row.cons).toEqual(['Heavy']);
    expect(row.specs).toEqual({ Weight: '14 kg', Material: 'Pine', Mattress: 'Included' });
  });

  test('no commercial field leaves the server', async () => {
    const { body } = await call('?slugs=crib-a');
    const row = body.products[0];
    for (const forbidden of [
      'current_price', 'rating', 'amazon_url', 'global_affiliate_url',
      'affiliate_url', 'tracking_id', 'review_count', 'sku',
    ]) {
      expect(row).not.toHaveProperty(forbidden);
    }
    expect(JSON.stringify(body)).not.toContain('SECRET');
  });

  test('an empty or malformed request is an empty answer, never an error', async () => {
    expect((await call('')).body.products).toEqual([]);
    expect((await call('?slugs=,,,')).body.products).toEqual([]);
    expect((await call('?slugs=%3Cscript%3E')).body.products).toEqual([]);
  });

  test('the list is capped at the tray limit, however it was asked for', async () => {
    const many = Array.from({ length: 9 }, (_, i) => `crib-${i}`).join(',');
    const { body } = await call(`?slugs=${many}`);
    expect(body.products.length).toBeLessThanOrEqual(4);
  });
});

test('the full catalogue slug length works through the four-column comparison endpoint', async () => {
  const slugs = [120, 121, 198, 220].map(n => 'x'.repeat(n));
  for (const slug of slugs) {
    db.prepare("INSERT INTO products (id, slug, name, status) VALUES (?, ?, 'Long name', 'published')").run(slug, slug);
  }
  const result = await call('?slugs=' + ['x'.repeat(221), ...slugs].join(','));
  expect(result.body.products.map((row: { slug: string }) => row.slug)).toEqual(slugs);
});
