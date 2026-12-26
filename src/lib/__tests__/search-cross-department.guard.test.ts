/**
 * Cross-department regressions from production search, 2026-12-26.
 *
 * Product evidence must not come from a styling mention or a loosely similar
 * spelling. The same set must reach /api/search and /products after filtering.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-product-types-'));
process.env.DATABASE_PATH = path.join(tmpDir, 'alaya.db');
process.env.NODE_ENV = 'test';
process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({ v4: () => 'u-' + Math.random().toString(36).slice(2) }));

import getDb from '@/lib/db';
import { initializeDatabase } from '@/lib/schema';
import { getProductsPageData } from '@/lib/products-page-data';

const rows: [string, string, string | null, string][] = [
  ['laptop','Lenovo IdeaPad Slim 5','guard-laptop',''],
  ['backpack','Harissons Large Laptop Backpack','guard-bags',''],
  ['bag','Swiss Military Blue Ghost Small Laptop Bag','guard-bags',''],
  ['sleeve','Kara Black Solid Medium Laptop Sleeve','guard-bags',''],
  ['mixer','Wonderchef Select Mixer Grinder 750W with 4 Jar',null,''],
  ['mixer2','Borosil 400W Nutrifresh Mixer Grinder',null,''],
  ['milkpan','Judge by Prestige Silver Stainless Steel Cookware MilkPan',null,'Use alongside a mixer grinder'],
  ['cabinet','Nilkamal Engineered Wood Storage Cabinet',null,'Kitchen mixed ginger'],
  ['football','Nivia Storm Football Size 5',null,''],
  ['sweatshirt','Styli Football Themed Front Graphic Sweatshirt',null,''],
  ['jersey','Puma Football Jersey',null,''],
  ['shoes','Puma Black & White Football Shoes',null,''],
  ['boots','Puma King White Football Boots',null,''],
  ['slides','LUNA BLU Embellished Slides',null,'Football balm'],
  ['fryer','Inalsa Black Double Basket Air Fryer 2800W',null,''],
  ['liner','Silicone Air Fryer Liner',null,''],
  ['sneaker','Nike Air Max Sneaker',null,'Air free accessorize'],
  ['sony','Sony WH-1000XM5 Wireless Headphones',null,''],
  ['sunscreen','Aqualogica Radiance+ Dewy Sunscreen SPF 50',null,''],
];
describe('public product search honours cross-department intent', () => {
  beforeAll(() => {
    initializeDatabase();
    const db = getDb();
    db.prepare('INSERT INTO categories (id,name,slug) VALUES (?,?,?)').run('guard-laptop','Laptops & Notebooks','guard-laptop-fixture');
    db.prepare('INSERT INTO categories (id,name,slug) VALUES (?,?,?)').run('guard-bags','Work & Laptop Travel Bags','guard-bags-fixture');
    const insert = db.prepare("INSERT INTO products (id,name,slug,category_id,short_description,status) VALUES (?,?,?,?,?,'published')");
    db.transaction(() => {
      for (let i = 0; i < 1_200; i++) insert.run('filler-' + i, 'Filler Item ' + i, 'filler-' + i, null, '');
      for (const [id,name,category,description] of rows) insert.run(id, name, 'fixture-' + id, category, description);
    })();
  });
  afterAll(() => {
    fs.rmSync(tmpDir, {recursive:true, force:true});
    delete process.env.DATABASE_PATH;
  });

  const cases: [string, string[]][] = [
    ['laptop',['laptop']],
    ['laptop bag',['bag']],
    ['laptop charger',[]],
    ['mixer grinder',['mixer','mixer2']],
    ['kitchen mixer grinder',['mixer','mixer2']],
    ['football ball',['football']],
    ['football',['football']],
    ['Puma football boots',['boots','shoes']],
    ['air fryer',['fryer']],
    ['air fryer accessories',[]],
    ['air fryer liner',['liner']],
    // Controls: successful existing paths stay successful.
    ['Sony WH-1000XM5',['sony']],
    ['wireless headphones',['sony']],
    ['sunscreen SPF 50',['sunscreen']],
  ];

  it.each(cases)('%s returns only the intended products on both surfaces', async (query, expected) => {
    const want = expected.map((id) => 'fixture-' + id).sort();
    const {GET} = require('@/app/api/search/route');
    const response = await GET(new NextRequest('http://localhost/api/search?q=' + encodeURIComponent(query)));
    expect(response.status).toBe(200);
    const body = await response.json() as { products: {slug:string}[]; fuzzy: boolean; categories: {name:string}[]; suggestion: string | null };
    expect(body.products.map((p) => p.slug).sort()).toEqual(want);
    expect(body.fuzzy).toBe(false);
    if (query === 'laptop') expect(body.categories.some((c) => c.name === 'Work & Laptop Travel Bags')).toBe(false);
    if (query === 'air fryer accessories') expect(body.suggestion).toBeNull();
    const page = await getProductsPageData({search:query});
    expect(page.products.map((p) => p.slug).sort()).toEqual(want);
  }, 120_000);
});
