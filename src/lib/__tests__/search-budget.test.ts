import {parseBudget} from '../search-budget';
import {buildSuggestions} from '../search-suggest';
import {getProductsPageData} from '../products-page-data';
import {getSearchCatalog} from '../search-index';
import {NextRequest} from 'next/server';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

jest.mock('@/lib/init', () => ({ensureDbReady:()=>{}}));
jest.mock('uuid',()=>({v4:()=>String(Math.random())}));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-budget-'));
process.env.DATABASE_PATH = path.join(tmp, 'db.sqlite');
process.env.AUTH_SECRET='test-secret-123456789012345678901234';
process.env.ADMIN_SEED_PASSWORD='QA-Only-123456789';
beforeAll(()=>{
  require('../schema').initializeDatabase();
  const db = require('../db').default();
  db.exec("INSERT INTO categories(id,name,slug) VALUES ('empty','Smartphones','smartphones'),('dept','Clothing','clothing')");
  db.exec("INSERT INTO categories(id,name,slug,parent_id) VALUES ('kid','Running Shoes','running-shoes','dept')");
  const add = db.prepare("INSERT INTO products(id,name,slug,status,subcategory_id,current_price,currency,price_updated_at,availability) VALUES (?,?,?,'published','kid',?,?,?,?)");
  const now = new Date().toISOString();
  for (const [slug,amount,currency] of [['nike',4000,'INR'],['boundary',5000,'INR'],['Under Armour',6000,'INR'],['usd',30,'USD'],['unknown',0,'INR'],['sold',2900,'INR'],['stale',4000,'INR']]) {
    add.run(slug,slug+' Running Shoes',slug,amount,currency,slug==='stale'?'2020-01-01':now,slug==='sold'?'out_of_stock':'');
  }
});
afterAll(()=>fs.rmSync(tmp,{recursive:true,force:true}));
test('keeps brand names and product IDs intact',()=>{
  expect(parseBudget('Under Armour Running Shoes')).toBeNull();
  expect(parseBudget('iPhone 16 Pro')).toBeNull();
  expect(parseBudget('under Rs. 1,00,000 laptop')).toMatchObject({amount:100000,term:'laptop'});
  expect(parseBudget('shirt under 2k','us')).toMatchObject({amount:2000,currency:'USD'});
});
test('suggestions preserve budget, scope and parent departments and omit empty categories',()=>{
  const catalog=getSearchCatalog(require('../db').default());
  expect(catalog.categories.map(c=>c.slug)).toEqual(expect.arrayContaining(['running-shoes','clothing']));
  expect(catalog.categories.some(c=>c.slug==='smartphones')).toBe(false);
  const rows=buildSuggestions(catalog,'running shoes under 5000',{dept:'clothing'}).suggestions;
  expect(rows.map(r=>r.type)).toEqual(['query']);
  expect(rows[0].href).toContain('dept=clothing');
});
test.each([
  ['running shoes under 5000',['nike']],
  ['running shoes up to ₹5,000',['boundary','nike']],
  ['running shoes over 5000',['Under Armour']],
  ['running shoes under $40',['usd']],
  ['running shoes under 1000',[]],
  ['running shoes under ₹5000',['nike']],
] as [string,string[]][])('%s respects currency, date, amount and stock on both surfaces',async(q,expected)=>{
  const {GET}=require('@/app/api/search/route');
  const response=await GET(new NextRequest('http://localhost/api/search?dept=clothing&q='+encodeURIComponent(q),{headers:{'x-test-geo':'IN'}}));
  const body=await response.json();
  expect(body.products.map((p:{slug:string})=>p.slug).sort()).toEqual(expected);
  const grid=await getProductsPageData({search:q,category:'clothing',store:'in',country:'IN'});
  expect(grid.products.map(p=>p.slug).sort()).toEqual(expected);
});

test('gap report only exposes current photo conflicts to editors and filters redacted queries',()=>{
  const db=require('../db').default();
  const {shoppingGaps}=require('../shopping-gaps');
  db.exec(`INSERT INTO search_logs(id,query,results_count) VALUES ('demo1','rare colour',0),('demo2','rare colour',1),('demo3','[redacted]',0);
    INSERT INTO products(id,name,slug,primary_image,status) VALUES ('mix','Wrong photo','mix-mp123456','https://img.tatacliq.com/images/MP123457_2.jpeg','published')`);
  const read=shoppingGaps(db,false);
  expect(read.photos).toBeNull();
  expect(read.searches).toContainEqual({term:'rare colour',attempts:2,misses:1});
  expect(JSON.stringify(read)).not.toContain('[redacted]');
  expect(shoppingGaps(db,true).photos.examples).toEqual([{id:'mix',name:'Wrong photo',expected:'MP123456',actual:'MP123457'}]);
});
