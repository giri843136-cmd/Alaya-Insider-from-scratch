import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-bounded-reads-'));
const file = path.join(tmp, 'catalogue.db');
process.env.DATABASE_PATH = file;
process.env.NODE_ENV = 'test';
process.env.AUTH_SECRET = 'catalogue-test-only-secret-0123456789';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({ v4: () => 'u-' + Math.random().toString(36).slice(2) }));

import { initializeDatabase } from '@/lib/schema';
import { closeDb } from '@/lib/db';
import { getProductsPageData } from '@/lib/products-page-data';
import { homepageFallbackCandidates } from '@/lib/catalogue-selection';

let db: Database.Database;
beforeAll(() => {
  initializeDatabase();
  db = new Database(file);
  db.prepare("INSERT INTO brands (id,name,slug) VALUES ('b-a','Shared Brand','brand-a'),('b-b','Shared Brand','brand-b'),('b-c','Other Brand','brand-c')").run();
  const insert = db.prepare(`INSERT INTO products
    (id, name, slug, brand_id, status, deleted_at, current_price, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  for (const [id,title,brand,status,deleted,price,created] of [
    ['a1','Albatross One','b-a','published',null,10,'2026-12-29 10:00:00'],
    ['a2','Albatross Two','b-a','published',null,30,'2026-12-29 10:00:00'],
    ['b1','Albatross Three','b-b','published',null,20,'2026-12-29 10:00:00'],
    ['b2','Other title','b-b','published',null,50,'2026-12-28 10:00:00'],
    ['c1','Albatross Other','b-c','published',null,11,'2026-12-30 10:00:00'],
    ['n1','Unbranded Albatross',null,'published',null,6,'2026-12-29 10:00:00'],
    ['draft','Albatross Draft','b-a','draft',null,1,'2026-12-31 10:00:00'],
    ['dead','Albatross Deleted','b-b','published','2026-12-31',2,'2026-12-31 10:00:00'],
  ] as [string,string,string|null,string,string|null,number,string][]) {
    insert.run(id,title,id,brand,status,deleted,price,created);
  }
});
afterAll(() => {
  if (db) db.close();
  closeDb();
  fs.rmSync(tmp,{recursive:true,force:true});
});

test('compact unfiltered newest page preserves legacy order, totals, ties and clamp',async()=>{
  const legacy = db.prepare("SELECT p.slug FROM products p LEFT JOIN brands b ON p.brand_id=b.id LEFT JOIN categories c ON p.category_id=c.id LEFT JOIN categories sc ON p.subcategory_id=sc.id WHERE p.status='published' AND p.deleted_at IS NULL ORDER BY p.created_at DESC,p.id ASC LIMIT ? OFFSET ?");
  const total = Number((db.prepare("SELECT COUNT(*) AS n FROM products WHERE status='published' AND deleted_at IS NULL").get() as {n:number}).n);
  expect(total).toBe(6);
  for (const requested of [1,2,3,999]) {
    const actual=await getProductsPageData({page:requested,limit:2,sort:'newest'});
    const page=Math.min(Math.ceil(total/2),requested);
    expect(actual.pagination.total).toBe(total);
    expect(actual.pagination.page).toBe(page);
    expect(actual.products.map(p=>p.slug)).toEqual((legacy.all(2,(page-1)*2) as {slug:string}[]).map(p=>p.slug));
  }
});

test('brand ID predicate preserves case-insensitive slug and duplicate display-name matches',async()=>{
  for (const brand of [' BRAND-A ','shared BRAND','Brand-B','missing']) {
    const value=brand.trim().toLowerCase();
    const old=db.prepare("SELECT p.slug FROM products p LEFT JOIN brands b ON p.brand_id=b.id WHERE p.status='published' AND p.deleted_at IS NULL AND (LOWER(b.slug)=? OR LOWER(b.name)=?) ORDER BY p.created_at DESC,p.id ASC").all(value,value) as {slug:string}[];
    const actual=await getProductsPageData({brand,sort:'newest',limit:20});
    expect(actual.pagination.total).toBe(old.length);
    expect(actual.products.map(p=>p.slug)).toEqual(old.map(row=>row.slug));
  }
});

test('brand filter intersects search and price without changing pagination or result order',async()=>{
  const result=await getProductsPageData({brand:'Shared Brand',search:'Albatross',minPrice:'15',country:'US',sort:'price_asc',limit:1,page:1});
  expect(result.pagination.total).toBe(2);
  expect(result.products.map(p=>p.slug)).toEqual(['b1']);
  const tail=await getProductsPageData({brand:'Shared Brand',search:'Albatross',minPrice:'15',country:'US',sort:'price_asc',limit:1,page:100});
  expect(tail.pagination.page).toBe(2);
  expect(tail.products.map(p=>p.slug)).toEqual(['a2']);
});

test('homepage does not scan the popularity fallback when it cannot affect the featured pick',()=>{
  const load=jest.fn(()=>['first-by-id']);
  expect(homepageFallbackCandidates(['editor'],['clicked-top'],load)).toEqual([]);
  expect(homepageFallbackCandidates([],['clicked-top','clicked-next'],load)).toEqual(['clicked-top']);
  expect(load).not.toHaveBeenCalled();
  expect(homepageFallbackCandidates([],[],load)).toEqual(['first-by-id']);
  expect(load).toHaveBeenCalledTimes(1);
});
