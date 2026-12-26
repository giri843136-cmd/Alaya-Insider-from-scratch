/**
 * "jeans pant" through the REAL route — the audit defect.
 *
 * Exact pass needs the literal substring "jeans pant", which no product is
 * named; the fuzzy fallback requires every content word to match, which no
 * jeans product contains. The fix is the synonym collapse: "jeans pant" is
 * one garment typed twice, so the search runs "jeans".
 *
 * Pins: jeans products come back, night-pants / kurtas / sarees do NOT.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';

jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

function freshDb() {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-sync-search-')), 'alaya.db');
  process.env.DATABASE_PATH = file;
  process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
  process.env.NODE_ENV = 'test';
  process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';
  jest.resetModules();
  require('@/lib/db-path').resetDbLocationCache?.();
  const getDb = require('@/lib/db').default;
  const db = getDb();
  require('@/lib/schema').initializeDatabase();
  db.prepare("INSERT OR IGNORE INTO brands (id,name,slug) VALUES ('br-levi','Levi''s','levis'),('br-puma','Puma','puma'),('br-pepe','Pepe Jeans','pepe-jeans')").run();
  db.prepare("INSERT OR IGNORE INTO categories (id,name,slug) VALUES ('cat-jeans','Mens Jeans','men-jeans'),('cat-night','Nightwear','nightwear'),('cat-kurta','Kurta','kurta'),('cat-saree','Saree','saree'),('cat-fans','Fans & Air Coolers','fans-air-coolers')").run();
  const ins = db.prepare(
    `INSERT INTO products (id,name,slug,brand_id,category_id,status,deleted_at,primary_image) VALUES (?,?,?,?,?,'published',NULL,NULL)`,
  );
  const rows = [
    ['p-denim-jeans', "Levi's Blue Men's Denim Jeans", 'br-levi', 'cat-jeans'],
    ['p-black-jeans', "Levi's Black Skinny Fit Jeans", 'br-levi', 'cat-jeans'],
    ['p-grey-jeans', "Puma Grey Relaxed Fit Men's Jeans", 'br-puma', 'cat-jeans'],
    ['p-pepe-shirt', 'Pepe Jeans Black Cotton Polo Shirt', 'br-pepe', 'cat-kurta'],
    ['p-pepe-pants', 'Pepe Jeans Black Denim Jeans', 'br-pepe', 'cat-jeans'],
    ['p-night', 'Winter Warm Night Pant', null, 'cat-night'],
    ['p-kurta', 'Cotton Kurta With Pants', null, 'cat-kurta'],
    ['p-saree', 'Silk Saree With Blouse', null, 'cat-saree'],
  ];
  for (const [id, name, brand, cat] of rows as any) ins.run(id, name, id, brand, cat);
  db.prepare("UPDATE products SET short_description = 'Wear with black jeans' WHERE id = 'p-kurta'").run();
  return { db };
}

async function search(q: string) {
  const { GET } = require('@/app/api/search/route');
  const request = new NextRequest(`http://localhost/api/search?q=${encodeURIComponent(q)}`);
  const response = await GET(request);
  return (await response.json()) as { products: { name: string }[]; categories: { name: string }[]; fuzzy: boolean };
}

describe('jeans pant — the audit query', () => {
  it('returns jeans, never night-pants, kurtas or sarees', async () => {
    freshDb();
    const body = await search('jeans pant');
    const names = body.products.map((p) => p.name);
    expect(names.some((n) => /jeans/i.test(n))).toBe(true);
    expect(names.every((n) => /jeans/i.test(n))).toBe(true);
    expect(names.some((n) => /night/i.test(n))).toBe(false);
    expect(names.some((n) => /kurta/i.test(n))).toBe(false);
    expect(names.some((n) => /saree/i.test(n))).toBe(false);
    expect(names.some((n) => /shirt/i.test(n))).toBe(false);
  });

  it('preserves colour, refuses brand-only and description-only matches on both surfaces', async () => {
    freshDb();
    const body = await search('black jeans pants');
    expect(body.fuzzy).toBe(false);
    expect(body.products.map((p) => p.name).sort()).toEqual([
      "Levi's Black Skinny Fit Jeans", 'Pepe Jeans Black Denim Jeans',
    ]);
    expect(body.categories.some((c) => /fans/i.test(c.name))).toBe(false);
    const { getProductsPageData } = require('@/lib/products-page-data');
    const page = await getProductsPageData({ search: 'black jeans pants' });
    expect(page.products.map((p: {name:string}) => p.name).sort()).toEqual(body.products.map((p) => p.name).sort());
  });

  it('keeps an explicit brand request, but not when the shopper asks for brand trousers', async () => {
    freshDb();
    const brand = await search('Pepe Jeans');
    expect(brand.products.map((p) => p.name)).toContain('Pepe Jeans Black Cotton Polo Shirt');
    const trousers = await search('Pepe Jeans pants');
    expect(trousers.products.map((p) => p.name)).toEqual(['Pepe Jeans Black Denim Jeans']);
  });

  it('still finds night pants for a lone "pant" (the honest lone word)', async () => {
    freshDb();
    const body = await search('pant');
    const names = body.products.map((p) => p.name);
    expect(names.some((n) => /night/i.test(n))).toBe(true);
  });

  it('a mixed-family query is left exactly as typed', async () => {
    freshDb();
    const body = await search('league jeans');
    // "league" collides with no product; "jeans" matches jeans products — the
    // engine must not invent an answer: nothing at all.
    expect(body.products.some((p) => /jeans/i.test(p.name))).toBe(false);
  });
});
