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
import { loadSearchCatalog, searchPublishedProducts, mergeProducts, departmentResolver } from '@/lib/search-index';
import { buildSuggestions } from '@/lib/search-suggest';

const rows: [string, string, string | null, string][] = [
  ['laptop','Lenovo IdeaPad Slim 5','guard-laptop',''],
  ['laptop-title','Acer Aspire Laptop Intel Core i5',null,''],
  // Exact bad live results after the first deployment (Dec 26). A misplaced
  // narrow category must not override an explicit accessory title.
  ['tote-1','Fastrack Beige Pebble Play Large Laptop Tote','guard-bags',''],
  ['tote-2','Fastrack Mood Muse Tan Large Laptop Tote','guard-bags',''],
  ['tote-3','Caprese Cherry Lacquer Rain Large Laptop Tote','guard-bags',''],
  ['tote-4','Lavie Luxe Navy Blue Hailon 15 Inch Laptop Tote Handbag','guard-bags',''],
  ['desk','India Circus by Krsnaa Mehta Multi Teak Wood Printed Laptop Table Desk',null,''],
  ['tote-5','Lavie Signature Blue Ls Tarrytown 15 Inch Laptop Tote Handbag','guard-bags',''],
  ['tote-6',"Rossa l'Vita Eowyn Fern Green Solid Medium Laptop Tote Handbag",'guard-bags',''],
  ['handbag','Lavie Luxe White Quad 10 Inch Laptop Handbag','guard-laptop',''],
  ['backpack','Harissons Large Laptop Backpack','guard-bags',''],
  ['bag','Swiss Military Blue Ghost Small Laptop Bag','guard-bags',''],
  ['sleeve','Kara Black Solid Medium Laptop Sleeve','guard-bags',''],
  ['mixer','Wonderchef Select Mixer Grinder 750W with 4 Jar',null,''],
  ['mixer2','Borosil 400W Nutrifresh Mixer Grinder',null,''],
  ['milkpan','Judge by Prestige Silver Stainless Steel Cookware MilkPan',null,'Use alongside a mixer grinder'],
  ['cabinet','Nilkamal Engineered Wood Storage Cabinet',null,'Kitchen mixed ginger'],
  ['football','Nivia Storm Football Size 5',null,''],
  ['football-title','Adidas Training Football',null,''],
  ['soccer-ball','Puma Soccer Ball',null,''],
  ['football-category','Adidas UCL Club 2026','guard-ball',''],
  ['soccer-jacket',"Nike Academy Men's Soccer Synthetic-Fill Jacket",'guard-ball',''],
  ['football-towel','Puma Black Cotton Team Football Large Towel',null,''],
  ['sweatshirt','Styli Football Themed Front Graphic Sweatshirt',null,''],
  ['jersey','Puma Football Jersey',null,''],
  ['shoes','Puma Black & White Football Shoes',null,''],
  ['boots','Puma King White Football Boots',null,''],
  ['slides','LUNA BLU Embellished Slides',null,'Football balm'],
  ['fryer','Inalsa Black Double Basket Air Fryer 2800W',null,''],
  ['liner','Silicone Air Fryer Liner',null,''],
  ['sneaker','Nike Air Max Sneaker',null,'Air free accessorize'],
  ['sony','Sony WH-1000XM5 Wireless Headphones',null,''],
  ['phone','Samsung Galaxy A55 Smartphone',null,''],
  ['phone-bag','Deuter Unisex Black Phone Bag 0.7L',null,''],
  ['phone-case','Protective Smartphone Case',null,''],
  ['phone-mention','Carly Curve Lock Shoulder Bag',null,'Fits a smartphone'],
  ['camera','Canon EOS Digital Camera',null,''],
  ['camera-bag','Guess Stormy Blue Noelle Camera Cross Body Bag',null,''],
  ['camera-lens','Canon Camera Lens',null,''],
  ['dog-bowl','Dog Food Bowl',null,''],
  ['guitar-strings','Acoustic Guitar Strings',null,''],
  ['wash','Bosch 8kg Washing Machine',null,''],
  ['curtain','Swayam Red Polyester Door Curtain',null,'Washing machine safe'],
  ['fridge','LG Double Door Refrigerator',null,''],
  ['food-container','HAZEL Steel Airtight Kitchen Storage Containers',null,'Refrigerator safe'],
  ['sofa','Febonic Maba Grey Neem Wood 2 Seater Sofa',null,''],
  ['sofa-cover','Urban Space Sage Green 1 Seater Quilted Sofa Cover',null,''],
  ['dog-food','Pedigree Adult Dog Food Chicken',null,''],
  ['dog-shirt','HOP Kids Girls Red Dog Embroidered Cotton Top',null,'Food print'],
  ['hammer','Stanley Steel Claw Hammer',null,''],
  ['hammered','Prabha Stainless Steel Silver Hammered Finish Kadhai',null,''],
  ['hammer-shoe','Reebok Men HAMMER STREET Black Casual Sneakers',null,''],
  ['book','Fabindia Multicolor Smaran Writing Book',null,''],
  ['book-pendant','Gold Open Book Diamond Pendant',null,''],
  ['book-sheet','Klotthe Double Book Fold Fitted Sheet',null,''],
  ['notebook','A5 Ruled Notebook',null,''],
  ['notebook-bag','TOMMY HILFIGER Black Sliven Backpack',null,'Fits any notebook'],
  ['guitar','Yamaha Acoustic Guitar',null,''],
  ['guitar-case','Acoustic Guitar Case',null,''],
  ['vacuum','Dyson Cordless Vacuum Cleaner',null,''],
  ['vacuum-filter','Vacuum Cleaner Replacement Filter',null,''],
  ['metadata-only','Decorative Pouch',null,'A thermostat fits inside'],

  ['sunscreen','Aqualogica Radiance+ Dewy Sunscreen SPF 50',null,''],
];
describe('public product search honours cross-department intent', () => {
  beforeAll(() => {
    initializeDatabase();
    const db = getDb();
    db.prepare('INSERT INTO categories (id,name,slug) VALUES (?,?,?)').run('guard-laptop','Laptops & Notebooks','guard-laptop-fixture');
    db.prepare('INSERT INTO categories (id,name,slug) VALUES (?,?,?)').run('guard-bags','Work & Laptop Travel Bags','guard-bags-fixture');
    db.prepare('INSERT INTO categories (id,name,slug) VALUES (?,?,?)').run('guard-ball','Soccer Balls','guard-ball-fixture');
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
    ['laptop',['laptop','laptop-title']],
    ['laptop tote',['tote-1','tote-2','tote-3','tote-4','tote-5','tote-6']],
    ['laptop desk',['desk']],
    ['laptop bag',['bag']],
    ['laptop charger',[]],
    ['mixer grinder',['mixer','mixer2']],
    ['kitchen mixer grinder',['mixer','mixer2']],
    ['football ball',['football','football-title','soccer-ball','football-category']],
    ['football',['football','football-title','soccer-ball','football-category']],
    ['football towel',['football-towel']],
    ['soccer jacket',['soccer-jacket']],
    ['Puma football boots',['boots','shoes']],
    ['air fryer',['fryer']],
    ['air fryer accessories',[]],
    ['air fryer liner',['liner']],
    ['phone',['phone']],
    ['smartphone',['phone']],
    ['phone case',['phone-case']],
    ['camera',['camera']],
    ['camera bag',['camera-bag']],
    ['camera lens',['camera-lens']],
    ['dog food bowl',['dog-bowl']],
    ['guitar strings',['guitar-strings']],
    ['washing machine',['wash']],
    ['refrigerator',['fridge']],
    ['sofa',['sofa']],
    ['sofa cover',['sofa-cover']],
    ['dog food',['dog-food']],
    ['hammer',['hammer']],
    ['book',['book']],
    ['notebook',['notebook']],
    ['guitar',['guitar']],
    ['vacuum cleaner',['vacuum']],
    ['thermostat',[]],
    ['%_',[]],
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

  it.each([
    ['laptop', ['laptop','laptop-title']],
    ['football ball', ['football','football-title','soccer-ball','football-category']],
    ['phone',['phone']],
    ['washing machine',['wash']],
    ['camera',['camera']],
    ['dog food',['dog-food']],
    ['sofa',['sofa']],
  ] as [string, string[]][])('%s autocomplete and local suggestions refuse the live lookalikes', (query, expected) => {
    const db = getDb() as never;
    const catalogue = loadSearchCatalog(db);
    const extra = searchPublishedProducts(db, query, 40, departmentResolver(catalogue.categories), false);
    const want = expected.map((id) => 'fixture-' + id).sort();
    expect(extra.map((row) => row.slug).sort()).toEqual(want);
    const merged = {...catalogue, products: mergeProducts(extra, catalogue.products)};
    const result = buildSuggestions(merged, query);
    expect(result.suggestions.filter((row) => row.type === 'product').map((row) => row.href.replace('/product/','')).sort()).toEqual(want);
  });
});
