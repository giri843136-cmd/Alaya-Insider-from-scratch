import Database from 'better-sqlite3';
import { NextRequest } from 'next/server';
const holder: {db?: Database.Database} = {};
jest.mock('@/lib/init', () => ({ensureDbReady: () => {}}));
jest.mock('@/lib/db', () => ({__esModule: true, default: () => holder.db}));
jest.mock('@/lib/rate-limit', () => ({rateLimit: () => ({allowed: true}), getClientIP: () => 'test'}));
import { GET } from '@/app/api/products/recommendations/route';
beforeEach(() => {
  holder.db = new Database(':memory:');
  holder.db.exec(`CREATE TABLE brands(id TEXT PRIMARY KEY,name TEXT); CREATE TABLE categories(id TEXT PRIMARY KEY,name TEXT);
  CREATE TABLE products(id TEXT PRIMARY KEY,slug TEXT,name TEXT,primary_image TEXT,brand_id TEXT,category_id TEXT,status TEXT,deleted_at TEXT,is_editors_pick INTEGER,created_at TEXT,current_price INTEGER);
  INSERT INTO categories VALUES('c','Category'),('d','Other');
  INSERT INTO products VALUES('1','viewed','Viewed','',NULL,'c','published',NULL,0,'2026-01-01',999),('2','related','Related','',NULL,'c','published',NULL,1,'2026-01-02',888),('3','draft','Draft','',NULL,'c','draft',NULL,1,'2026-01-02',777),('4','other','Other','',NULL,'d','published',NULL,1,'2026-01-02',666);`);
});
afterEach(() => holder.db?.close());
it('returns only live related catalogue data and omits prices', async () => {
  const res = await GET(new NextRequest('http://localhost/api/products/recommendations?slugs=viewed'));
  const {products} = await res.json();
  expect(products.map((item: any) => item.slug)).toEqual(['related']);
  expect(products[0]).not.toHaveProperty('current_price');
  expect(res.headers.get('cache-control')).toContain('no-store');
});
it('accepts a real-world long slug', async () => {
  const slug = 'long-product-name-'.repeat(8);
  holder.db!.prepare('UPDATE products SET slug = ? WHERE id = ?').run(slug, '1');
  const res = await GET(new NextRequest(`http://localhost/api/products/recommendations?slugs=${slug}`));
  expect((await res.json()).products.map((item: any) => item.slug)).toEqual(['related']);
});
