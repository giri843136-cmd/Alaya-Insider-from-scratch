import Database from 'better-sqlite3';
import { photoRepairCsv, photoRepairQueue } from '../photo-repair-queue';
import { GET } from '@/app/api/admin/catalogue/photo-repair/route';
import { parse } from 'csv-parse/sync';

const mockUser={current:null as null|{permissions:Record<string,boolean>}};
let mockDb:Database.Database;
jest.mock('@/lib/auth',()=>({getAuthUser:async()=>mockUser.current}));
jest.mock('@/lib/init',()=>({ensureDbReady:()=>{}}));
jest.mock('@/lib/db',()=>({__esModule:true,default:()=>mockDb}));
const supplier=(id:string)=>'https://img.tatacliq.com/images/MP'+id+'_437Wx649H_01.jpeg';
const options={filter:'all' as const,page:1,pageSize:50};
beforeEach(()=>{
  mockUser.current=null;
  mockDb=new Database(':memory:');
  mockDb.exec(`CREATE TABLE products(id TEXT PRIMARY KEY,name TEXT,slug TEXT,primary_image TEXT,gallery_images TEXT,
    status TEXT,deleted_at TEXT,click_count INTEGER);`);
});
afterEach(()=>mockDb.close());
function add(id:string,mp:string,primary:string,gallery:string[]|string=[],status='published',deleted:string|null=null,clicks=0,name=id){
  mockDb.prepare('INSERT INTO products VALUES(?,?,?,?,?,?,?,?)').run(id,name,mp?id+'-mp'+mp:id,primary,
    typeof gallery==='string'?gallery:JSON.stringify(gallery),status,deleted,clicks);
}

test('complete coverage, exact existing evidence, overlap, pagination and no writes',()=>{
  add('exact','100001',supplier('100001'),[]);
  add('local','100002','/api/uploads/local.jpg',[supplier('900001')]);
  add('own-gallery','100003',supplier('900002'),supplier('100003')+'|'+supplier('900003'));
  add('recover','100004',supplier('900004'),[],'published',null,3);
  add('source','',supplier('900005'),[supplier('100004')]);
  add('missing','100005',supplier('900006'),[],'published',null,10);
  add('draft','',supplier('100005'),[],'draft');
  add('deleted','',supplier('100005'),[],'published','today');
  add('external','100006','https://img.tatacliq.com.evil.test/MP100006_some.jpg');
  add('local-gallery','100007','',['/api/uploads/own.jpg']);
  const before=mockDb.prepare('SELECT * FROM products ORDER BY id').all();
  const report=photoRepairQueue(mockDb,{...options,pageSize:2});
  expect(report.summary).toEqual({marketplace:7,exact_primary:1,local_primary:1,own_gallery:1,
    catalogue_evidence:1,local_gallery:1,needs_supplier_photo:2,primary_conflicts:3,gallery_conflicts:2,issues:6});
  expect(report.matched).toBe(6);
  expect(report.items.map(x=>x.id)).toEqual(['missing','recover']);
  expect(report.items[1].evidence).toEqual({url:supplier('100004'),sourceSlug:'source'});
  const later=photoRepairQueue(mockDb,{...options,page:2,pageSize:2});
  expect(later.items.map(x=>x.id)).toEqual(['external','local']);
  expect(photoRepairQueue(mockDb,{...options,filter:'existing_evidence'}).items.map(x=>x.id)).toEqual(['recover','own-gallery']);
  expect(photoRepairQueue(mockDb,{...options,filter:'gallery_conflict'}).matched).toBe(2);
  expect(photoRepairQueue(mockDb,{...options,filter:'needs_supplier_photo'}).items.map(x=>x.id)).toEqual(['missing','external']);
  expect(mockDb.prepare('SELECT * FROM products ORDER BY id').all()).toEqual(before);
  mockDb.exec("UPDATE products SET status='draft' WHERE id='source'");
  expect(photoRepairQueue(mockDb,{...options,filter:'needs_supplier_photo'}).matched).toBe(3);
});

test('CSV exports all records regardless of page and neutralizes spreadsheet formulas',()=>{
  add('a','100001','',[],'published',null,0,'=HYPERLINK("https://example.invalid")');
  add('b','100002','');
  const report=photoRepairQueue(mockDb,{...options,pageSize:1,exportAll:true});
  const csv=photoRepairCsv(report.items);
  const records=parse(csv,{columns:true,bom:true});
  expect(records).toHaveLength(2);
  expect(records[0].product_name).toBe("'=HYPERLINK(\"https://example.invalid\")");
  expect(records[0].candidate_supplier_url).toBe('');
  expect(records[1].expected_mp_id).toBe('MP100002');
});

test('admin route gates access and validates pagination and exports before exposing product evidence',async()=>{
  const request=(path='')=>new Request('https://alayainsider.com/api/admin/catalogue/photo-repair'+path);
  expect((await GET(request())).status).toBe(401);
  mockUser.current={permissions:{analytics:true}};
  expect((await GET(request('?format=csv'))).status).toBe(401);
  mockUser.current={permissions:{products:true}};
  expect((await GET(request())).status).toBe(401);
  mockUser.current={permissions:{all:true}};
  expect((await GET(request('?pageSize=999999'))).status).toBe(400);
  expect((await GET(request('?filter=unknown'))).status).toBe(400);
  add('a','100001','');
  const response=await GET(request());
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toContain('no-store');
  expect((await response.json()).matched).toBe(1);
  mockUser.current={permissions:{products:true,analytics:true}};
  const csv=await GET(request('?format=csv'));
  expect(csv.status).toBe(200);
  expect(csv.headers.get('content-type')).toContain('text/csv');
  expect(await csv.text()).toContain('MP100001');
});

test('rendering rejects unapproved legacy images even if their filename has the right SKU',()=>{
  const {listingPhoto}=require('../supplier-photo-lookup');
  const {isCatalogueImage,cataloguePhoto}=require('../catalogue-photo');
  const {productGalleryImages}=require('../product-gallery');
  const slug='dress-mp100001';
  const spoof='https://img.tatacliq.com.evil.test/MP100001_wrong.jpg';
  const valid=supplier('100001');
  expect(isCatalogueImage(spoof)).toBe(false);
  expect(isCatalogueImage('//evil.test/image.jpg')).toBe(false);
  expect(cataloguePhoto({slug,primary_image:spoof,gallery_images:[valid]})).toBe(valid);
  expect(listingPhoto(mockDb)({slug,primary_image:spoof,gallery_images:[valid]}).primary_image).toBe(valid);
  const bad=Array.from({length:8},(_,i)=>'https://evil.test/'+i+'.jpg');
  expect(productGalleryImages(spoof,[...bad,valid,'/images/own.jpg'],slug,isCatalogueImage)).toEqual([valid,'/images/own.jpg']);
  expect(listingPhoto(mockDb)({slug:'ordinary-product',primary_image:'https://evil.test/old.jpg'}).primary_image).toBe('');
});
