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
  CREATE TABLE products(global_market_scope TEXT DEFAULT 'worldwide',id TEXT PRIMARY KEY,slug TEXT,name TEXT,primary_image TEXT,brand_id TEXT,category_id TEXT,status TEXT,deleted_at TEXT,is_editors_pick INTEGER,created_at TEXT,current_price INTEGER);
  INSERT INTO categories VALUES('c','Category'),('d','Other');
  INSERT INTO products(id,slug,name,primary_image,brand_id,category_id,status,deleted_at,is_editors_pick,created_at,current_price) VALUES('1','viewed','Viewed','',NULL,'c','published',NULL,0,'2026-01-01',999),('2','related','Related','',NULL,'c','published',NULL,1,'2026-01-02',888),('3','draft','Draft','',NULL,'c','draft',NULL,1,'2026-01-02',777),('4','other','Other','',NULL,'d','published',NULL,1,'2026-01-02',666);
  ALTER TABLE products ADD COLUMN gallery_images TEXT;
  ALTER TABLE products ADD COLUMN availability TEXT;
  ALTER TABLE products ADD COLUMN subcategory_id TEXT;`);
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

it('uses matching gallery evidence and excludes sold-out recommendations', async () => {
  const correct='https://img.tatacliq.com/MP1234567_photo.jpg';
  const wrong='https://img.tatacliq.com/MP7654321_photo.jpg';
  holder.db!.prepare('UPDATE products SET slug=?, primary_image=?, gallery_images=? WHERE id=?')
    .run('related-mp1234567',wrong,JSON.stringify([correct]),'2');
  const req=()=>GET(new NextRequest('http://localhost/api/products/recommendations?slugs=viewed'));
  const data=await (await req()).json();
  expect(data.products[0].primary_image).toBe(correct);
  expect(data.products[0]).not.toHaveProperty('gallery_images');
  holder.db!.prepare("UPDATE products SET availability='out_of_stock' WHERE id='2'").run();
  expect((await (await req()).json()).products).toEqual([]);
});

it('suggests running shoes for the same audience, not sandals or mens shoes',async()=>{
  const db=holder.db!;
  db.prepare("UPDATE products SET name='Women Running Shoes' WHERE id='1'").run();
  db.prepare("UPDATE products SET name='Women Running Shoes Blue' WHERE id='2'").run();
  const add=db.prepare("INSERT INTO products(id,slug,name,primary_image,category_id,status,is_editors_pick) VALUES(?,?,?,?,?,'published',1)");
  add.run('5','sandals','Women Sandals','/img/sandals.jpg','c');
  add.run('6','mens','Men Running Shoes','/img/men.jpg','c');
  add.run('7','generic','Unisex Running Shoes','/img/unisex.jpg','c');
  add.run('8','training','Women Training Shoes','/img/training.jpg','c');
  const res=await GET(new NextRequest('http://localhost/api/products/recommendations?slugs=viewed'));
  const names=(await res.json()).products.map((p:any)=>p.slug);
  expect(names.sort()).toEqual(['generic','related']);
});
