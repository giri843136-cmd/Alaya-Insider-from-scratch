/**
 * `?limit=` IS THE CALLER'S NUMBER (2026-12-09 audit).
 *
 * Measured on production: `/api/search?q=ceramic%20vase&limit=3` returned SIX
 * products. The parameter was parsed nowhere — the exact pass hardcoded
 * `LIMIT 8` and the fuzzy merge hardcoded `slice(0, 8)` — so every caller that
 * asked for a specific number silently got eight, and the two passes could add
 * up to more than eight anyway.
 *
 * This drives the real handler against a real SQLite database, because the
 * defect lived in the SQL and in the merge, not in a helper that could be
 * unit-tested in isolation.
 */
import Database from 'better-sqlite3';
import { NextRequest } from 'next/server';

process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('@/lib/revalidate', () => ({ invalidateContent: () => {} }));
jest.mock('@/lib/amazon-price', () => ({
  enrichProductsWithLivePrice: async (rows: unknown[]) => rows,
}));
jest.mock('@/lib/search-logging', () => ({ recordSearchLog: () => {} }));

const db = new Database(':memory:');
jest.mock('@/lib/db', () => ({ __esModule: true, default: () => db }));


const { GET } = require('../../app/api/search/route') as {
  GET: (req: NextRequest) => Promise<Response>;
};


beforeAll(() => {
  db.exec(`
    CREATE TABLE brands (id INTEGER PRIMARY KEY, name TEXT, slug TEXT);
    CREATE TABLE products (
      id INTEGER PRIMARY KEY, name TEXT, slug TEXT, primary_image TEXT, gallery_images TEXT, image_alt TEXT,
      short_description TEXT, seo_title TEXT, seo_description TEXT, cta_text TEXT,
      published_at TEXT, is_featured INTEGER, is_trending INTEGER, is_editors_pick INTEGER,
      global_affiliate_url TEXT, india_affiliate_url TEXT, us_affiliate_url TEXT,
      affiliate_url TEXT, brand_id INTEGER, category_id INTEGER, subcategory_id INTEGER, tags TEXT, status TEXT, deleted_at TEXT, availability TEXT,global_market_scope TEXT DEFAULT 'worldwide'
    );
    CREATE TABLE articles (
      id INTEGER PRIMARY KEY, title TEXT, slug TEXT, excerpt TEXT, featured_image TEXT,
      updated_at TEXT, test_method TEXT, test_period TEXT, reviewer_name TEXT,
      reviewer_date TEXT, verdict TEXT, content TEXT, status TEXT, deleted_at TEXT,published_at TEXT
    );
    CREATE TABLE categories (id INTEGER PRIMARY KEY, name TEXT, slug TEXT, parent_id INTEGER);
    CREATE TABLE collections (name TEXT,slug TEXT,is_active INTEGER,sort_order INTEGER);
    CREATE TABLE comparisons (title TEXT,slug TEXT,status TEXT);
  `);
  db.prepare('INSERT INTO brands (id, name) VALUES (1, ?)').run('Tayhaa');
  const insert = db.prepare(
    `INSERT INTO products (id, name, slug, brand_id, tags, short_description, status)
     VALUES (?, ?, ?, 1, '', '', 'published')`,
  );
  // 30 vases: more than any limit under test, so the query itself must cut.
  for (let i = 1; i <= 30; i++) insert.run(i, `White Ceramic Vase ${i}`, `vase-${i}`);
});

const call = (qs: string) => GET(new NextRequest(`https://x.test/api/search?${qs}`));

describe('api/search: ?limit', () => {
  it('returns exactly the number asked for, not the hardcoded eight', async () => {
    const body = await (await call('q=vase&limit=3')).json();
    expect(body.products).toHaveLength(3);
  });

  it('honours a limit between the old hardcoded values', async () => {
    const body = await (await call('q=vase&limit=12')).json();
    expect(body.products).toHaveLength(12);
  });

  it('defaults to the full sanctioned shelf (24) when no limit is given', async () => {
    const body = await (await call('q=vase')).json();
    expect(body.products).toHaveLength(24);
  });

  it('clamps an absurd limit instead of asking for the catalogue', async () => {
    const body = await (await call('q=vase&limit=100000')).json();
    expect(body.products.length).toBeLessThanOrEqual(24);
  });

  it('ignores a nonsense limit rather than returning nothing', async () => {
    for (const bad of ['abc', '-5', '0', '']) {
      const body = await (await call(`q=vase&limit=${bad}`)).json();
      expect(`${bad}:${body.products.length}`).toBe(`${bad}:24`);
    }
  });
});

test('real search route uses detected US vs India and other countries, not the US storefront default',async()=>{
 db.prepare("UPDATE products SET global_market_scope='us_only' WHERE slug='vase-1'").run();
 try{
  const search=async (country:string)=>GET(new NextRequest('https://x.test/api/search?q=vase&limit=24',{headers:{'x-test-geo':country}})).then(r=>r.json());
  expect((await search('IN')).products.some((p:{slug:string})=>p.slug==='vase-1')).toBe(false);
  expect((await search('DE')).products.some((p:{slug:string})=>p.slug==='vase-1')).toBe(false);
  const result=await search('US');
  expect(result.products.find((p:{slug:string})=>p.slug==='vase-1')?.global_market_scope).toBe('us_only');
 }finally{db.prepare("UPDATE products SET global_market_scope='worldwide' WHERE slug='vase-1'").run();}
});

test('real search route keeps polo type separate from brand and exact authored category membership',async()=>{
 db.exec(`INSERT INTO brands(id,name,slug) VALUES(2,'U.S. Polo Assn.','us-polo-assn'),(3,'Acme','acme');
 INSERT INTO categories VALUES(101,'Collectibles, Art & Handmade','collectibles-art-handmade',NULL),
 (102,'Handmade & Artisan Objects','handmade-artisan-objects',101),(103,'Handcrafted Home Accents','handcrafted-home-accents',102),(104,'Other','other',101);
 INSERT INTO products(id,name,slug,brand_id,category_id,subcategory_id,status) VALUES
 (101,'U.S. Polo Assn. Denim Co Men''s Graphic Brand Printed Slim T-Shirt','round-neck-brand',2,104,NULL,'published'),
 (102,'Acme Men Polo T-Shirt','actual-polo',3,104,NULL,'published'),
 (103,'Hand carved candle holder','actual-authored-leaf',3,102,103,'published'),
 (104,'Handcrafted Home Accents unrelated title','wrong-authored-leaf',3,104,NULL,'published')`);
 const polo=await(await call('q=men+polo+t-shirt')).json();
 expect(polo.products.map((p:{slug:string})=>p.slug)).toEqual(['actual-polo']);
 const brand=await(await call('q=U.S.+Polo+Assn.')).json();
 expect(brand.products.some((p:{slug:string})=>p.slug==='round-neck-brand')).toBe(true);
 const category=await(await call('q=handcrafted+home+accents')).json();
 expect(category.products.map((p:{slug:string})=>p.slug)).toEqual(['actual-authored-leaf']);
 expect(category.fuzzy).toBe(false);
 const outside=await(await call('q=handcrafted+home+accents&dept=other')).json();
 expect(outside.products).toEqual([]);expect(outside.categories).toEqual([]);
});

test('real search route finds exact source chinos by explicit adult gender and color',async()=>{
 db.exec(`INSERT INTO brands(id,name,slug) VALUES(4,'R&B','r-b'),(5,'Thomas Scott','thomas-scott'),(6,'Navy','navy');
 INSERT INTO categories VALUES(201,'Fashion & Apparel','fashion',NULL),(202,'Men''s Wardrobe','men-s-wardrobe',201),(203,'Denim, Trousers & Shorts','denim-trousers-shorts',202),(204,'Women''s Wardrobe','women-s-wardrobe',201),(205,'Denim, Trousers & Skirts','denim-trousers-skirts',204);
 INSERT INTO products(id,name,slug,brand_id,category_id,subcategory_id,status) VALUES
 (201,'R&B Navy Blue Cotton Regular Fit Chinos','rb-navy-chinos',4,202,203,'published'),
 (202,'Thomas Scott Men Navy Chinos','thomas-navy-chinos',5,202,203,'published'),
 (203,'Acme Women Navy Chinos','women-navy-chinos',3,204,205,'published'),
 (204,'Acme Women Navy Chinos','wrong-gender-chinos',3,202,203,'published'),
 (205,'Navy Beige Chinos','navy-brand-beige',6,202,203,'published'),
 (206,'Acme Men Navy Jeans','wrong-product-jeans',3,202,203,'published')`);
 for(const q of ['men+chinos','men%27s+chinos','men+chino+trousers']){
  const body=await(await call('q='+q)).json();
  expect(body.products.map((p:{slug:string})=>p.slug)).toEqual(expect.arrayContaining(['rb-navy-chinos','thomas-navy-chinos']));
  expect(body.products.some((p:{slug:string})=>['women-navy-chinos','wrong-gender-chinos','wrong-product-jeans'].includes(p.slug))).toBe(false);
  expect(body.fuzzy).toBe(false);
 }
 const navy=await(await call('q=navy+chinos')).json();
 expect(navy.products.map((p:{slug:string})=>p.slug)).toEqual(expect.arrayContaining(['rb-navy-chinos','thomas-navy-chinos']));
 expect(navy.products.some((p:{slug:string})=>p.slug==='navy-brand-beige')).toBe(false);
});

test('real search handles exact dining table, duffel spelling and passport/toiletry product aliases',async()=>{
 db.exec(`INSERT INTO categories VALUES(301,'Home, Furniture & Kitchen','home-kitchen',NULL),(302,'Furniture by Room','furniture-by-room',301),(303,'Dining & Kitchen Furniture','dining-kitchen-furniture',302),(304,'Luggage & Travel','travel',NULL),(305,'Travel Bags & Backpacks','travel-bags-backpacks',304),(306,'Duffel & Weekender Bags','duffel-weekender-bags',305),(307,'Travel Accessories & Comfort','travel-accessories-comfort',304),(308,'Travel Wallets & Document Holders','travel-wallets-document-holders',307),(309,'Packing & Organisation','packing-organisation',304),(310,'Toiletry & Cosmetic Travel Cases','toiletry-cosmetic-travel-cases',309);
 INSERT INTO products(id,name,slug,brand_id,category_id,subcategory_id,status) VALUES
 (301,'Bianca Luxury Woven PVC Placemat for Dining Table Chocolate','live-bianca-placemat',3,302,303,'published'),
 (302,'Durian Franceska Brown Beige Solid Wood 6 Seater Dining Table Set','live-durian-table',3,302,303,'published'),
 (303,'Harissons Turquoise Blue Large Duffel Holdall Bag','live-harissons-duffel',3,305,306,'published'),
 (304,'Wildcraft Black Solid Duffle Bag','live-wildcraft-duffle',3,305,306,'published'),
 (305,'Replacement Strap for Duffle Bag','live-duffle-strap',3,305,306,'published'),
 (306,'Kara Black Casual Leather Passport Wallet','live-kara-wallet',3,307,308,'published'),
 (307,'Sassora Black Printed Passport Holder','live-sassora-holder',3,307,308,'published'),
 (308,'Generic Leather Wallet','live-generic-wallet',3,307,308,'published'),
 (309,'Sassora Tan Solid Toiletry Pouch','live-sassora-pouch',3,309,310,'published'),
 (310,'Carriall Navy Blue Small Toiletry Bag','live-carriall-bag',3,309,310,'published'),
 (311,'Acme Cosmetic Pouch','live-cosmetic-only',3,309,310,'published')`);
 const cases:[string,string[],string[]][]=[
 ['dining+table',['live-durian-table'],['live-bianca-placemat']],
 ['duffel+bag',['live-harissons-duffel','live-wildcraft-duffle'],['live-duffle-strap']],
 ['duffle+bag',['live-harissons-duffel','live-wildcraft-duffle'],['live-duffle-strap']],
 ['passport+holder',['live-kara-wallet','live-sassora-holder'],['live-generic-wallet']],
 ['toiletry+bag',['live-sassora-pouch','live-carriall-bag'],['live-cosmetic-only']],
 ];
 for(const [q,good,bad] of cases){
  const response=await call('q='+q);expect(response.status).toBe(200);const body=await response.json();
  expect(body.products.map((p:{slug:string})=>p.slug)).toEqual(expect.arrayContaining(good));
  expect(body.products.some((p:{slug:string})=>bad.includes(p.slug))).toBe(false);expect(body.fuzzy).toBe(false);
 }
});
