import Database from 'better-sqlite3';
import { fitting } from '../fitting';
import { catalogueHealth } from '../catalogue-health';
import { analyticsId, editorialCanonical, measurementId } from '../storefront-settings';
import { getProductsPageData, getFilterFacets } from '../products-page-data';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
const db = new Database(':memory:');
jest.mock('@/lib/db', () => ({ __esModule: true, default: () => db }));

beforeAll(() => {
  db.exec(`CREATE TABLE site_settings(key TEXT PRIMARY KEY,value TEXT);
    CREATE TABLE categories(id TEXT PRIMARY KEY,name TEXT,slug TEXT,parent_id TEXT, sort_order INTEGER);
    INSERT INTO categories VALUES ('a','Fashion','fashion',NULL,1),('b','Clothing','clothes','a',2),('c','Dresses','dresses','b',3),('d','Garden','garden',NULL,4);
    CREATE TABLE brands(id TEXT PRIMARY KEY,slug TEXT,name TEXT);
    CREATE TABLE products(id TEXT PRIMARY KEY,name TEXT,slug TEXT,category_id TEXT,subcategory_id TEXT,
      status TEXT,deleted_at TEXT,created_at INTEGER,published_at TEXT,brand_id TEXT,primary_image TEXT,availability TEXT,
      india_active INTEGER,global_active INTEGER,india_affiliate_url TEXT,global_affiliate_url TEXT,us_affiliate_url TEXT,
      additional_retailers TEXT,current_price REAL,rating REAL,currency TEXT DEFAULT 'INR',global_market_scope TEXT DEFAULT 'worldwide');
    CREATE TABLE product_market_sync(product_id TEXT,last_result TEXT,checked_at TEXT);
    CREATE TABLE catalogue_revision(singleton INTEGER,revision INTEGER);
    INSERT INTO catalogue_revision VALUES(1,1);`);
  for (let i=0;i<9;i++) {
    db.prepare('INSERT INTO products(id,name,slug,category_id,subcategory_id,status,deleted_at,created_at) VALUES (?,?,?,?,?,?,?,?)')
      .run(String(i),'Women Blue Linen Midi Dress','dress-'+i,'b','c',i===7?'draft':'published',i===8?'deleted':null,i);
  }
});
afterAll(()=>db.close());

test('rank, total, last page, no match, category and draft filtering agree',async()=>{
  const q = {refinements:{colour:'Blue',material:'Linen',audience:'Women'},limit:3,category:'fashion'};
  const result = await getProductsPageData({...q,page:2});
  expect(result.products.map(p=>p.slug)).toEqual(['dress-3','dress-2','dress-1']);
  expect(result.total).toBe(7);
  expect((await getProductsPageData({...q,page:300})).products.map(p=>p.slug)).toEqual(['dress-0']);
  expect((await getProductsPageData({...q,category:'garden'})).products).toEqual([]);
  expect((await getProductsPageData({refinements:{audience:'Men'}})).total).toBe(0);
});

test('coverage includes empty rooms, counts drafts separately and does not double count children',()=>{
  expect(catalogueHealth(db).coverage).toEqual([
    {name:'Garden',slug:'garden',live:0,drafts:0,example:null},
    {name:'Fashion',slug:'fashion',live:7,drafts:1,example:'7'}
  ]);
});

test('a catalogue revision invalidates the cached controls',()=>{
  const current=getFilterFacets('IN');
  expect(current.hasPrice).toBe(false);
  expect(getFilterFacets('IN')).toBe(current);
  db.exec("UPDATE products SET current_price=2 WHERE id='3'; UPDATE catalogue_revision SET revision=revision+1");
  expect(getFilterFacets('IN').hasPrice).toBe(true);
});

test('only exact Tata SKU destinations fall back to the local canonical, and the preference is reversible',()=>{
  const slug='white-dress-mp000000032724369';
  const source='https://www.tatacliq.com/example/p-mp000000032724369?cid=campaign';
  expect(editorialCanonical(slug,source)).toBe('');
  expect(editorialCanonical(slug+'1',source)).toBe(source);
  expect(editorialCanonical(slug,'https://alayainsider.com/product/other')).toBe('https://alayainsider.com/product/other');
  db.exec("INSERT INTO site_settings VALUES ('retailer_canonicals','preserve')");
  expect(editorialCanonical(slug,source)).toBe(source);
});

test('the saved analytics ID wins only with a safe measurement ID',()=>{
  for (const input of ["G-1234567890');",'<script>','G-XXXXXXXXXX','UA-1234','G-']) expect(measurementId(input)).toBe('');
  db.exec("INSERT INTO site_settings VALUES ('analytics_id',' g-123abc4567 ')");
  expect(analyticsId()).toBe('G-123ABC4567');
});

test('fit references preserve rough colour and silhouette without cross-selling unrelated products',()=>{
  expect(fitting('White Floral Maxi Dress')).toEqual({male:false,fabric:2,midi:false,garment:'dress'});
  expect(fitting('Women Navy Midi Dress')).toEqual({male:false,fabric:3,midi:true,garment:'dress'});
  expect(fitting("Men’s Green Shirt")).toEqual({male:true,fabric:11,midi:false,garment:'shirt'});
  expect(fitting('Men T-Shirt')).toEqual({male:true,fabric:2,midi:false,garment:'tee'});
  expect(fitting('Women Shirt')).toEqual({male:false,fabric:2,midi:false,garment:'shirt'});
  expect(fitting('Black and White Dress')).toEqual({male:false,fabric:14,midi:false,garment:'dress'});
  for (const name of ['Toddler Girls Dress','Dress Shoes','Cotton dress material','Silk scarf']) expect(fitting(name)).toBeNull();
});

test('known US and IN catalogue totals and currency sorts remain separate; unknown scope is labeled',async()=>{
 db.prepare(`INSERT INTO products(id,name,slug,category_id,subcategory_id,status,created_at,global_market_scope,currency,current_price)
 VALUES('us-only','US-only Example Dress','us-only','b','c','published',100,'us_only','USD',20)`).run();
 try{
  const india=await getProductsPageData({country:'IN',category:'fashion',limit:20});
  const us=await getProductsPageData({country:'US',category:'fashion',limit:20});
  const de=await getProductsPageData({country:'DE',category:'fashion',limit:20});
  const unknown=await getProductsPageData({country:null,category:'fashion',limit:20});
  expect(india.products.some(p=>p.slug==='us-only')).toBe(false);
  expect(de.total).toBe(india.total);
  expect(us.total).toBe(india.total+1);
  expect(unknown.products.find(p=>p.slug==='us-only')?.global_market_scope).toBe('us_only');
  const usSorted=await getProductsPageData({country:'US',category:'fashion',sort:'price_asc'});
  expect(usSorted.products.map(p=>p.slug)).toEqual(['us-only']);
  const inSorted=await getProductsPageData({country:'IN',category:'fashion',sort:'price_asc'});
  expect(inSorted.products.some(p=>p.slug==='us-only')).toBe(false);
 }finally{db.prepare("DELETE FROM products WHERE id='us-only'").run();}
});

test('full product grid shares exact chino gender, navy and category scope predicates',async()=>{
 db.exec(`INSERT INTO categories VALUES('m','Men''s Wardrobe','men-s-wardrobe','a',5),('mb','Denim, Trousers & Shorts','denim-trousers-shorts','m',6),('w','Women''s Wardrobe','women-s-wardrobe','a',7),('wb','Denim, Trousers & Skirts','denim-trousers-skirts','w',8);
 INSERT INTO brands VALUES('rb','r-b','R&B'),('n','navy','Navy');
 INSERT INTO products(id,name,slug,category_id,subcategory_id,status,created_at,brand_id) VALUES
 ('rb-chino','R&B Navy Blue Cotton Regular Fit Chinos','rb-chino','m','mb','published',400,'rb'),
 ('women-chino','R&B Women Navy Chinos','women-chino','w','wb','published',401,'rb'),
 ('navy-beige','Navy Beige Chinos','navy-beige','m','mb','published',402,'n'),
 ('jeans','R&B Men Navy Jeans','navy-jeans','m','mb','published',403,'rb')`);
 const men=await getProductsPageData({search:"men's chinos",country:'IN',sort:'relevance'});
 expect(men.products.map(p=>p.slug)).toEqual(expect.arrayContaining(['rb-chino','navy-beige']));
 expect(men.products.some(p=>p.slug==='women-chino'||p.slug==='navy-jeans')).toBe(false);
 const navy=await getProductsPageData({search:'navy chinos',country:'IN',sort:'relevance'});
 expect(navy.products.map(p=>p.slug)).toEqual(expect.arrayContaining(['rb-chino','women-chino']));
 expect(navy.products.some(p=>p.slug==='navy-beige'||p.slug==='navy-jeans')).toBe(false);
});

test('full grid respects exact dining furniture and travel product classes, not broad category membership',async()=>{
 db.exec(`INSERT INTO categories VALUES('home','Home, Furniture & Kitchen','home-kitchen',NULL,10),('furniture','Furniture by Room','furniture-by-room','home',11),('dining','Dining & Kitchen Furniture','dining-kitchen-furniture','furniture',12),('travel','Luggage & Travel','travel',NULL,13),('bags','Travel Bags & Backpacks','travel-bags-backpacks','travel',14),('duffel','Duffel & Weekender Bags','duffel-weekender-bags','bags',15),('acc','Travel Accessories & Comfort','travel-accessories-comfort','travel',16),('docs','Travel Wallets & Document Holders','travel-wallets-document-holders','acc',17),('packing','Packing & Organisation','packing-organisation','travel',18),('toiletry','Toiletry & Cosmetic Travel Cases','toiletry-cosmetic-travel-cases','packing',19);
 INSERT INTO products(id,name,slug,category_id,subcategory_id,status,created_at) VALUES
 ('placemat','Bianca Luxury Woven PVC Placemat for Dining Table Chocolate','grid-placemat','furniture','dining','published',500),
 ('table','Durian Franceska Dining Table Set','grid-table','furniture','dining','published',501),
 ('duffel','Harissons Duffel Holdall Bag','grid-duffel','bags','duffel','published',502),
 ('duffle','Wildcraft Duffle Bag','grid-duffle','bags','duffel','published',503),
 ('strap','Replacement Strap for Duffle Bag','grid-strap','bags','duffel','published',504),
 ('wallet','Kara Black Casual Leather Passport Wallet','grid-passport-wallet','acc','docs','published',505),
 ('holder','Sassora Passport Holder','grid-passport-holder','acc','docs','published',506),
 ('generic-wallet','Generic Leather Wallet','grid-generic-wallet','acc','docs','published',507),
 ('pouch','Sassora Tan Solid Toiletry Pouch','grid-toiletry-pouch','packing','toiletry','published',508),
 ('bag','Carriall Toiletry Bag','grid-toiletry-bag','packing','toiletry','published',509),
 ('cosmetic','Cosmetic Pouch','grid-cosmetic-pouch','packing','toiletry','published',510)`);
 const cases:[string,string[],string[]][]=[
 ['dining table',['grid-table'],['grid-placemat']],
 ['duffel bag',['grid-duffel','grid-duffle'],['grid-strap']],
 ['duffle bag',['grid-duffel','grid-duffle'],['grid-strap']],
 ['passport holder',['grid-passport-wallet','grid-passport-holder'],['grid-generic-wallet']],
 ['toiletry bag',['grid-toiletry-pouch','grid-toiletry-bag'],['grid-cosmetic-pouch']],
 ];
 for(const [search,good,bad] of cases){
  const result=await getProductsPageData({search,country:'IN',sort:'relevance'});
  expect(result.products.map(p=>p.slug)).toEqual(expect.arrayContaining(good));
  expect(result.products.some(p=>bad.includes(p.slug))).toBe(false);
 }
});
