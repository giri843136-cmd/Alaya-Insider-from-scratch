import Database from 'better-sqlite3';
import {catalogueGrowthWorklist,growthWorklistCsv} from '../catalogue-growth';
import {GET} from '@/app/api/admin/catalogue/growth-worklist/route';
import {parse} from 'csv-parse/sync';

let mockDb:Database.Database;
const mockUser={current:null as null|{permissions:Record<string,boolean>}};
jest.mock('@/lib/auth',()=>({getAuthUser:async()=>mockUser.current}));
jest.mock('@/lib/init',()=>({ensureDbReady:()=>{}}));
jest.mock('@/lib/db',()=>({__esModule:true,default:()=>mockDb}));
const now=Date.parse('2026-12-26T10:00:00Z');
beforeEach(()=>{
  mockUser.current=null;mockDb=new Database(':memory:');
  mockDb.exec(`
    CREATE TABLE categories(id TEXT PRIMARY KEY,slug TEXT,name TEXT,parent_id TEXT,sort_order INTEGER);
    INSERT INTO categories VALUES('f','fashion','Fashion',NULL,1),('f1','dresses','Dresses','f',2),('e','electronics','Electronics',NULL,3),('p','pets','Pets',NULL,4);
    CREATE TABLE brands(id TEXT PRIMARY KEY,name TEXT);INSERT INTO brands VALUES('b','Brand');
    CREATE TABLE affiliate_clicks(product_id TEXT,clicked_at TEXT);
    CREATE TABLE products(id TEXT PRIMARY KEY,slug TEXT,name TEXT,sku TEXT,category_id TEXT,subcategory_id TEXT,brand_id TEXT,
      primary_image TEXT,gallery_images TEXT,availability TEXT,price_updated_at TEXT,current_price REAL,currency TEXT,
      why_we_recommend TEXT,buying_advice TEXT,test_method TEXT,cons TEXT,seo_title TEXT,seo_description TEXT,
      india_active INTEGER,india_affiliate_url TEXT,global_active INTEGER,global_affiliate_url TEXT,us_affiliate_url TEXT,
      additional_retailers TEXT,click_count INTEGER,status TEXT,deleted_at TEXT);
  `);
});
afterEach(()=>mockDb.close());
const image=(id:string)=>'https://img.tatacliq.com/MP'+id+'_437Wx649H_01.jpeg';
const retailer='https://merchant.example/item?ref=affiliate-private';
function add(id:string,category:string,mp:string,photo:string,extra:Record<string,unknown>={}){
  const row={id,slug:id+(mp?'-mp'+mp:''),name:id,sku:mp?'MP'+mp:'',category_id:category,subcategory_id:'',brand_id:'b',
    primary_image:photo,gallery_images:'[]',availability:'in_stock',price_updated_at:'2026-12-26 09:00:00',current_price:100,currency:'INR',
    why_we_recommend:'Evidence-based observations about the construction and intended application of the product.',
    buying_advice:'Confirm suitability, dimensions and terms with the retailer before choosing.',
    test_method:'Desk research of original product specifications; no hands-on testing.',
    cons:JSON.stringify(['Confirm size and specification']),seo_title:'Specific product title',seo_description:'An accurate and useful description of the product specifications.',
    india_active:1,india_affiliate_url:retailer,global_active:0,global_affiliate_url:'',us_affiliate_url:'',additional_retailers:'[]',
    click_count:0,status:'published',deleted_at:null,...extra};
  const keys=Object.keys(row);mockDb.prepare('INSERT INTO products ('+keys.join(',')+') VALUES ('+keys.map(()=>'?').join(',')+')').run(...Object.values(row));
}
test('balanced review queue privileges actual recent clicks but preserves evidence labels and catalogue',()=>{
  add('f-click','f1','100001',image('100001'),{why_we_recommend:''});
  add('f-good','f1','100002',image('100002'));
  add('f-missing','f1','100003',image('900001'));
  add('e-local','e','','/api/uploads/local.jpg',{price_updated_at:'2026-12-20 09:00:00'});
  add('e-cross','e','100004',image('900009'),{test_method:''});
  add('other-evidence','f1','999999',image('100004'),{status:'published',india_affiliate_url:''});
  add('stock','e','100005',image('100005'),{availability:'out_of_stock'});
  add('bad-link','e','100006',image('100006'),{india_affiliate_url:'javascript:alert(1)'});
  add('draft','f1','100007',image('100007'),{status:'draft'});
  add('deleted','e','100008',image('100008'),{deleted_at:'2026-12-26'});
  add('unclassified','unknown','100009',image('100009'));
  mockDb.prepare('INSERT INTO affiliate_clicks VALUES (?,?)').run('f-click','2026-12-25 10:00:00');
  mockDb.prepare('INSERT INTO affiliate_clicks VALUES (?,?)').run('f-missing','2026-10-01 10:00:00');
  const before=mockDb.prepare('SELECT * FROM products ORDER BY id').all();
  const work=catalogueGrowthWorklist(mockDb,4,now);
  expect(work.summary).toMatchObject({published:9,eligible:5,stockExcluded:1,noDestination:2,unclassified:1,exactEvidence:3,localReview:1,photoGaps:1,freshPrice:4});
  expect(work.rows.map(r=>r.id)).toEqual(['f-click','e-cross','f-good','e-local']);
  expect(work.rows[0].recentClicks).toBe(1);
  expect(work.rows[0].nextAction).toContain('Research');
  expect(work.rows[1].photo).toBe('exact_marketplace_evidence');
  expect(work.rows[3].freshPrice).toBe(false);
  expect(work.departments.find(d=>d.slug==='pets')).toMatchObject({eligible:0,selected:0});
  expect(JSON.stringify(work)).not.toContain('affiliate-private');
  expect(mockDb.prepare('SELECT * FROM products ORDER BY id').all()).toEqual(before);
});
test('CSV carries evidence and neutralizes formulas; no raw affiliate URLs or invented ratings',()=>{
  add('a','f1','100001',image('100001'),{name:'=HYPERLINK("https://example.invalid")'});
  const result=catalogueGrowthWorklist(mockDb,500,now);
  const records=parse(growthWorklistCsv(result.rows),{columns:true,bom:true});
  expect(records[0].product_name).toBe("'=HYPERLINK(\"https://example.invalid\")");
  expect(records[0].photo_evidence).toBe('exact_marketplace_evidence');
  expect(records[0].retailer_destinations_configured).toBe('1');
  expect(records[0].affiliate_url).toBeUndefined();
});
test('worklist endpoints require catalogue + analytics rights and are no-store',async()=>{
  const request=(suffix='')=>new Request('https://alayainsider.com/api/admin/catalogue/growth-worklist'+suffix);
  expect((await GET(request())).status).toBe(401);
  mockUser.current={permissions:{analytics:true}};
  expect((await GET(request('?format=csv'))).status).toBe(401);
  mockUser.current={permissions:{products:true,analytics:true}};
  expect((await GET(request('?format=invalid'))).status).toBe(400);
  add('a','f1','100001',image('100001'));
  const response=await GET(request());
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect((await response.json()).rows).toHaveLength(1);
  expect((await GET(request('?format=csv'))).headers.get('content-type')).toContain('text/csv');
});
