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
  ['mouse-shirt','Mouse Grey Polo T-Shirt',null,''],
  ['mouse','Logitech Wireless Mouse',null,''],
  ['brush','Scalp Massage Shampoo Brush Green',null,''],
  ['smart','Timex Unisex Smart Watch',null,''],
  ['timex','Timex Unisex Smartwatch',null,''],
  ['analog','Timex Analog Watch',null,''],
  ['formal','Blue Linen Regular Fit Shirt',null,''],
  ['tee','Blue Cotton T-Shirt',null,''],
  ['mobile','Apple iPhone 15 128GB',null,''],
  ['android','Pixel 9 Smartphone',null,''],
  ['case','Leather Case for iPhone 15',null,''],
  ['wallet','Cross Black iPhone Small Leather Mag Safe Wallet for iPhone',null,''],
  ['camera-bag','Guess Noelle Camera Cross Body Bag',null,''],
  ['satchel','Harmony Satchel',null,'Fits a smartphone and AirPods'],
  ['curtain','Grey Door Curtain',null,'Wash in washing machine'],
  ['platter','Tabletop Serving Platter',null,''],
  ['gold','PC Jeweller Satvik Gold Pendant',null,''],
  ['sony','Sony WH-1000XM5 Wireless Headphones',null,''],
  ['camera-lens','Canon Camera Lens',null,''],
  ['fridge','LG Double Door Refrigerator',null,''],
  ['fridge-container','HAZEL Refrigerator Safe Kitchen Storage Containers',null,''],
  ['sofa','Febonic Maba Grey 2 Seater Sofa',null,''],
  ['sofa-cover','Urban Space Sage Green 1 Seater Quilted Sofa Cover',null,''],
  ['dog-food','Pedigree Adult Dog Food Chicken',null,''],
  ['dog-food-bowl','Dog Food Bowl',null,''],
  ['dog-shirt','HOP Kids Girls Red Dog Embroidered Cotton Top',null,'Food print'],
  ['hammer','Stanley Steel Claw Hammer',null,''],
  ['hammered','Prabha Stainless Steel Silver Hammered Finish Kadhai',null,''],
  ['hammer-shoe','Reebok Men HAMMER STREET Black Casual Sneakers',null,''],
  ['book','Fabindia Multicolor Smaran Writing Book',null,''],
  ['book-look-palette','Revlon ColorStay Look Book Eye Shadow Palettes Dreamer - 3.4 gm',null,''],
  ['book-pendant','Gold Open Book Diamond Pendant',null,''],
  ['book-sheet','Klotthe Double Book Fold Fitted Sheet',null,''],
  ['book-tee',"Bewakoof Women's Black Cats Coffee and Books Graphic Printed Slim Fit T-Shirt",null,''],
  ['notebook','A5 Ruled Notebook',null,''],
  ['notebook-bag','TOMMY HILFIGER Black Backpack',null,'Fits any notebook'],
  ['guitar','Yamaha Acoustic Guitar',null,''],
  ['guitar-strings','Acoustic Guitar Strings',null,''],
  ['vacuum','Dyson Cordless Vacuum Cleaner',null,''],
  ['vacuum-filter','Vacuum Cleaner Replacement Filter',null,''],
  ['metadata-only','Decorative Pouch',null,'A thermostat fits inside'],

  ['sunscreen','Aqualogica Radiance+ Dewy Sunscreen SPF 50',null,''],
  ['face-wash','Oceglow Intense Hydration Face Wash',null,''],
  ['facewash','The Man Company Vitamin C Facewash',null,''],
  ['facewash-dress',"Simplee Women's Velvet Maxi Dress",null,''],
  ['facewash-kurta','MEERA FAB Women Cotton Anarkali Kurta',null,''],
  ['facewash-dispenser','Face Wash Dispenser',null,''],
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
  it('offers outfit entry only for eligible fashion results and preserves sold-out warnings', async () => {
    const db = getDb();
    const {GET} = require('@/app/api/search/route');
    const root = db.prepare("SELECT id FROM categories WHERE slug='fashion'").get() as {id:string};
    const insert = db.prepare(`INSERT INTO products
      (id,slug,name,status,primary_image,category_id,india_active,india_affiliate_url,availability)
      VALUES (?, ?, ?, 'published','/images/dress.webp',?,1,?,?)`);
    const cases = [
      ['eligible', 'Women', root.id, 'https://example.com/item', ''],
      ['sold', 'Women', root.id, 'https://example.com/item', 'out_of_stock'],
      ['child', 'Girls', root.id, 'https://example.com/item', ''],
      ['other', 'Women', 'guard-bags', 'https://example.com/item', ''],
      ['missing', 'Women', root.id, '', ''],
    ];
    try {
      for (const [slug, audience, category, url, availability] of cases) {
        insert.run('style-test-'+slug, 'style-test-'+slug, 'Aureliana '+audience+' Blue Dress', category, url, availability);
      }
      const response = await GET(new NextRequest('http://localhost/api/search?q=Aureliana', { headers: {'x-real-ip':'192.0.2.98'} }));
      const { products } = await response.json() as {products: {slug:string;styleable?:boolean;availability:string}[]};
      expect(products).toHaveLength(cases.length);
      expect(products.filter(p => p.styleable).map(p => p.slug)).toEqual(['style-test-eligible']);
      expect(products.find(p => p.slug === 'style-test-sold')?.availability).toBe('out_of_stock');
      for (const product of products) expect(product).not.toHaveProperty('india_affiliate_url');
    } finally {
      db.prepare("DELETE FROM products WHERE id LIKE 'style-test-%'").run();
    }
  });

  afterAll(() => {
    fs.rmSync(tmpDir, {recursive:true, force:true});
    delete process.env.DATABASE_PATH;
  });

  it('uses matching photos before pagination and preserves an explicit newest sort', async () => {
    const db = getDb();
    const ids = ['000000012345678','000000012345679'];
    const insert = db.prepare("INSERT INTO products (id,name,slug,primary_image,status,created_at,published_at) VALUES (?,?,?,?, 'published',?,?)");
    try {
      for (const id of ids) {
        const date = id.endsWith('8') ? '2025-01-01' : '2026-01-01';
        insert.run(id, 'Sample Notebook', 'sample-mp' + id,
          'https://img.tatacliq.com/images/i2/MP000000012345678_123.jpeg', date, date);
      }
      const {GET} = require('@/app/api/search/route');
      const response = await GET(new NextRequest('http://localhost/api/search?q=sample%20notebook&limit=1'));
      const best = (await response.json()).products[0];
      expect(best.slug).toBe('sample-mp000000012345678');
      const query = {search: 'sample notebook', limit: 1};
      expect((await getProductsPageData(query)).products[0].slug).toBe(best.slug);
      expect((await getProductsPageData({...query, page:2})).products[0].slug).toBe('sample-mp000000012345679');
      expect((await getProductsPageData({...query, sort:'newest'})).products[0].slug).toBe('sample-mp000000012345679');
    } finally {
      // Keep these photo-order fixtures isolated from the notebook relevance
      // cases below; this database is disposable and local to the test.
      db.prepare('DELETE FROM products WHERE id IN (?,?)').run(...ids);
    }
  });

  it('face-wash brand search cannot broaden to dresses, kurtas or dispensers', async () => {
    const {GET} = require('@/app/api/search/route');
    // A distinct simulated client keeps this regression from consuming the
    // 60-request quota of the existing search cases in this disposable DB.
    const client = { headers: { 'x-real-ip': '192.0.2.1' } };
    const query = 'Simple face wash';
    const wrong = ['fixture-facewash-dress','fixture-facewash-kurta','fixture-facewash-dispenser'];
    const response = await GET(new NextRequest('http://localhost/api/search?q=' + encodeURIComponent(query), client));
    expect(response.status).toBe(200);
    const body = await response.json() as { products: {slug:string}[] };
    const page = await getProductsPageData({search:query});
    for (const products of [body.products,page.products]) {
      for (const slug of wrong) expect(products.map(p=>p.slug)).not.toContain(slug);
    }
    const db = getDb();
    const catalogue = loadSearchCatalog(db as never);
    const extra = searchPublishedProducts(db as never, query, 40, departmentResolver(catalogue.categories), false);
    const suggested = buildSuggestions({...catalogue,products:mergeProducts(extra,catalogue.products)},query);
    for (const slug of wrong) expect(suggested.suggestions.filter(x=>x.type==='product').map(x=>x.href)).not.toContain('/product/'+slug);
    // A real matching brand and product remain discoverable.
    const exactQuery = 'Oceglow face wash';
    const exact = await GET(new NextRequest('http://localhost/api/search?q=' + encodeURIComponent(exactQuery), client));
    expect(exact.status).toBe(200);
    expect((await exact.json()).products.map((p:{slug:string})=>p.slug)).toEqual(['fixture-face-wash']);
    expect((await getProductsPageData({search:exactQuery})).products.map(p=>p.slug)).toEqual(['fixture-face-wash']);
  },120_000);

  it('blocks measured drill, vacuum, bottle and cleanser lookalikes without losing real items', async () => {
    const db = getDb();
    const fixtures: [string, string][] = [
      ['power-shoe',"Power by Bata Men's Grey Floater Sandals"],
      ['power-pack','10000mAh Power Bank with built in cable'],
      ['power-case','Power Bank Travel Case'],
      ['power-pack-compact','Pocket Powerbank 5000mAh'],
      ['drill-tool','Bosch Cordless Drill 18V'],
      ['drill-bit','Bosch Masonry Drill Bit Set'],
      ['drill-jersey','Puma Future Archive T7 Drill Collar Jersey'],
      ['drill-shoe',"Reebok Liquijet Edgehill Drill M Men's Black Running Shoes"],
      ['car-vacuum','Portable Car Vacuum Cleaner'],
      ['vacuum-teapot','Borosil Stainless Steel 1000ml Teapot with Handle Double Wall Vacuum Insulated Thermosteel Carafe'],
      ['bottle','Cello Grey Stainless Steel Puro Water Bottle (650 ml)'],
      ['bottle-cover','Swayam Turquoise Cotton 20 Litre Water Dispenser Bottle Covers - Set of 1'],
      ['water-bottle-lid','Goodhomes Clear Glass Water Bottle with Lid (1000 ml)'],
      ['vacuum-bottle','Vacuum Insulated Water Bottle'],
      ['cleanser-device','Vega VHFC-02 3-In-1 Facial Cleanser with Sonic Vibration Technique (Green)'],
    ];
    const insert = db.prepare("INSERT INTO products(id,name,slug,status) VALUES (?,?,?,'published')");
    for (const [id,name] of fixtures) insert.run(id,name,'measured-'+id);
    const {GET} = require('@/app/api/search/route');
    const suggest = require('@/app/api/search/suggest/route').GET;
    const client = { headers: { 'x-real-ip': '192.0.2.3' } };
    // The existing test set has no drill, car vacuum or bottle products.
    const cases: [string, string[], string[]][] = [
      ['power bank',['power-pack','power-pack-compact'],['power-case','power-shoe']],
      ['powerbank',['power-pack','power-pack-compact'],['power-case','power-shoe']],
      ['power bank case',['power-case'],['power-pack','power-shoe']],
      ['drill',['drill-tool'],['drill-jersey','drill-shoe','drill-bit']],
      ['drill bit',['drill-bit'],['drill-jersey','drill-tool']],
      ['car vacuum',['car-vacuum'],['vacuum-teapot','vacuum-bottle']],
      ['water bottle',['bottle','water-bottle-lid','vacuum-bottle'],['bottle-cover']],
      ['vacuum insulated water bottle',['vacuum-bottle'],['vacuum-teapot','car-vacuum']],
      ['water bottle cover',['bottle-cover'],['bottle','water-bottle-lid']],
      ['face wash',[],['cleanser-device']],
    ];
    try {
      for (const [query,positive,negative] of cases) {
        const path = '?q='+encodeURIComponent(query);
        const response = await GET(new NextRequest('http://localhost/api/search'+path,client));
        const suggestions = await suggest(new NextRequest('http://localhost/api/search/suggest'+path,client));
        expect(response.status).toBe(200);
        expect(suggestions.status).toBe(200);
        const body = await response.json() as { products:{slug:string}[] };
        const grid = await getProductsPageData({search:query});
        const suggested = await suggestions.json() as {suggestions:{type:string;href:string}[]};
        const catalog = loadSearchCatalog(db as never);
        const extra = searchPublishedProducts(db as never, query, 40, departmentResolver(catalog.categories), false);
        const local = buildSuggestions({...catalog, products:mergeProducts(extra,catalog.products)}, query);
        for (const slugs of [
          body.products.map(p=>p.slug), grid.products.map(p=>p.slug),
          suggested.suggestions.filter(x=>x.type==='product').map(x=>x.href.replace('/product/','')),
          local.suggestions.filter(x=>x.type==='product').map(x=>x.href.replace('/product/','')),
        ]) {
          for (const id of negative) expect(slugs).not.toContain('measured-'+id);
          for (const id of positive) expect(slugs).toContain('measured-'+id);
        }
      }
    } finally {
      for (const [id] of fixtures) db.prepare('DELETE FROM products WHERE id=?').run(id);
    }
  },120_000);

  it('keeps GA4 visitor intents on the right shelves and corrects the observed bangle spelling', async () => {
    const db=getDb();
    const fixtures:[string,string][]=[
      ['demand-pant','W White Slim Fit Pants'],
      ['demand-trousers','Van Heusen Black Formal Trousers'],
      ['demand-kurta','Nayam by Lakshita Purple Kurta With Pants'],
      ['demand-belt','Kara Brown Leather Waist Belt for Men'],
      ['demand-robe','Klotthe Embellished Pink 210 GSM Cotton Bath Robe with Belt'],
      ['demand-bangle','NVR Silver-Plated Multicolor American Diamond Studded Bangles Set of 2'],
      ['demand-bangle-single','Jaypore Multicolor Arpana Acrylic Bangle'],
      ['demand-box','Wooden Bangle Box'],
    ];
    const put=db.prepare("INSERT INTO products(id,name,slug,status) VALUES (?,?,?,'published')");
    for(const [id,name] of fixtures)put.run(id,name,id);
    const {GET}=require('@/app/api/search/route');
    const suggest=require('@/app/api/search/suggest/route').GET;
    const client={headers:{'x-real-ip':'192.0.2.7'}};
    try{
      const queries:[string,string[],string[]][]=[
        ['pants',['demand-pant','demand-trousers'],['demand-kurta']],
        ['kurta with pants',['demand-kurta'],['demand-pant','demand-trousers']],
        ['belt',['demand-belt'],['demand-robe']],
        ['bangels',['demand-bangle','demand-bangle-single'],['demand-box']],
        ['bangles',['demand-bangle','demand-bangle-single'],['demand-box']],
      ];
      for(const [query,yes,no] of queries){
        const path='?q='+encodeURIComponent(query);
        const response=await GET(new NextRequest('http://localhost/api/search'+path,client));
        const suggestions=await suggest(new NextRequest('http://localhost/api/search/suggest'+path,client));
        expect(response.status).toBe(200);expect(suggestions.status).toBe(200);
        const body=await response.json(),grid=await getProductsPageData({search:query}),auto=await suggestions.json();
        if(query==='bangels'){expect(body.suggestion).toBe('bangles');expect(body.fuzzy).toBe(true);expect(grid.suggestion).toBe('bangles');}
        for(const list of [body.products.map((p:{slug:string})=>p.slug),grid.products.map(p=>p.slug),auto.suggestions.filter((p:{type:string})=>p.type==='product').map((p:{href:string})=>p.href.replace('/product/',''))]){
          for(const id of yes)expect(list).toContain(id);
          for(const id of no)expect(list).not.toContain(id);
        }
      }
    }finally{for(const [id] of fixtures)db.prepare('DELETE FROM products WHERE id=?').run(id)}
  },120_000);

  const cases: [string, string[]][] = [
    ['shirt',['formal']], ['t shirt',['tee','mouse-shirt','book-tee']], ['t-shirt',['tee','mouse-shirt','book-tee']], ['iphone 16 case',[]],
    ['smart watch',['smart','timex']], ['smartwatch',['smart','timex']],
    ['shampoo',[]], ['mouse',['mouse']],
    ['__',[]], ['%%',[]], ['phone',['mobile','android']], ['smartphone',['mobile','android']],
    ['iPhone 15',['mobile']], ['iPhone 16',[]], ['iPhone case',['case']], ['case for iPhone',['case']],
    ['airpods',[]], ['camera',[]], ['camera bag',['camera-bag']],
    ['washing machine',[]], ['tablet',[]], ['tv',[]],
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
    ['camera lens',['camera-lens']], ['lens for camera',['camera-lens']],
    ['refrigerator',['fridge']], ['refrigerator container',['fridge-container']],
    ['sofa',['sofa']], ['sofa cover',['sofa-cover']],
    ['dog food',['dog-food']], ['dog food bowl',['dog-food-bowl']],
    ['hammer',['hammer']], ['book',['book']], ['look book eye shadow palettes',['book-look-palette']], ['book t shirt',['book-tee']], ['notebook',['notebook']],
    ['guitar',['guitar']], ['guitar strings',['guitar-strings']],
    ['vacuum cleaner',['vacuum']], ['vacuum cleaner filter',['vacuum-filter']],
    ['thermostat',[]],
    // Controls: successful existing paths stay successful.
    ['Sony WH-1000XM5',['sony']],
    ['wireless headphones',['sony']],
    ['sunscreen SPF 50',['sunscreen']],
  ];

  // The relevance matrix covers independent visitor intents, not a single
  // client hammering a route. Give each local fixture a unique documentation
  // IPv6 address to exercise the real persistent limiter without consuming
  // one shared 60-request bucket. Rate-limit behavior has dedicated tests.
  let relevanceClientSequence = 0;
  function relevanceRequest(query: string): NextRequest {
    const clientIp = '2001:db8::' + (++relevanceClientSequence).toString(16);
    return new NextRequest('http://localhost/api/search?q=' + encodeURIComponent(query), {
      headers: { 'x-real-ip': clientIp },
    });
  }

  it.each(cases)('%s returns only the intended products on both surfaces', async (query, expected) => {
    const want = expected.map((id) => 'fixture-' + id).sort();
    const {GET} = require('@/app/api/search/route');
    const response = await GET(relevanceRequest(query));
    expect(response.status).toBe(200);
    const body = await response.json() as { products: {slug:string}[]; fuzzy: boolean; categories: {name:string}[]; suggestion: string | null };
    expect(body.products.map((p) => p.slug).sort()).toEqual(want);
    expect(body.fuzzy).toBe(false);
    if (query === 'laptop') expect(body.categories.some((c) => c.name === 'Work & Laptop Travel Bags')).toBe(false);
    if (query === 'air fryer accessories') expect(body.suggestion).toBeNull();
    const page = await getProductsPageData({search:query});
    expect(page.products.map((p) => p.slug).sort()).toEqual(want);
  }, 120_000);


  it.each([['soffa','fixture-sofa'],['headphnes','fixture-sony']])(
    'a missing or repeated letter in %s cannot broaden to an unrelated class', async (query,expected) => {
      const {GET} = require('@/app/api/search/route');
      const response=await GET(relevanceRequest(query));
      expect(response.status).toBe(200);
      const body=await response.json() as {products:{slug:string}[];fuzzy:boolean};
      expect(body.products.map(p=>p.slug)).toEqual([expected]);
      expect(body.fuzzy).toBe(true);
      const page=await getProductsPageData({search:query});
      expect(page.products.map(p=>p.slug)).toEqual([expected]);
    },
  );

  it.each([
    ['smartwatch', ['smart','timex']],
    ['book',['book']], ['look book eye shadow palettes',['book-look-palette']],
    ['sofa',['sofa']], ['dog food',['dog-food']], ['refrigerator',['fridge']],
    ['camera lens',['camera-lens']], ['vacuum cleaner',['vacuum']],
    ['t-shirt', ['tee','mouse-shirt','book-tee']],
    ['phone', ['android','mobile']],
    ['laptop', ['laptop','laptop-title']],
    ['football ball', ['football','football-title','soccer-ball','football-category']],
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
