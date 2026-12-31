import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { buildPhotoEvidencePage, PHOTO_EVIDENCE_STATE_FIELDS, PHOTO_EVIDENCE_PAGE_LIMIT } from '../supplier-photo-evidence-snapshot';
import { GET } from '@/app/api/admin/catalogue/photo-repair/route';
import { imageMatchesSlug } from '../mp-id';

let mockDb: Database.Database;
const mockUser = { current: null as null | { permissions: Record<string, boolean> } };
jest.mock('@/lib/db', () => ({ __esModule: true, default: () => mockDb }));
jest.mock('@/lib/auth', () => ({ getAuthUser: async () => mockUser.current }));
jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
const id = '00000000-0000-4000-8000-000000000001';
const expected = 'MP000000000000001';
const sibling = 'MP000000000000002';
const url = 'https://img.tatacliq.com/images/i30//437Wx649H/'+sibling+'_437Wx649H_01.jpeg';

beforeEach(() => {
  mockUser.current = null;
  mockDb = new Database(':memory:');
  mockDb.exec(`CREATE TABLE catalogue_revision(singleton INTEGER PRIMARY KEY,revision INTEGER);
    INSERT INTO catalogue_revision VALUES(1,17);
    CREATE TABLE brands(id TEXT PRIMARY KEY,name TEXT);
    INSERT INTO brands VALUES('brand','Example');
    CREATE TABLE categories(id TEXT PRIMARY KEY,name TEXT);
    INSERT INTO categories VALUES('cat','Shirts'),('sub','Tops');
    CREATE TABLE products(id TEXT PRIMARY KEY,slug TEXT,sku TEXT,name TEXT,brand_id TEXT,category_id TEXT,
      subcategory_id TEXT,specifications TEXT,sync_source TEXT,image_source TEXT,primary_image TEXT,
      gallery_images TEXT,updated_at TEXT,status TEXT,deleted_at TEXT,affiliate_url TEXT,tracking_id TEXT);`);
});
afterEach(() => mockDb.close());
function add(productId: string, slugId: string, primary: string, status='published', deleted: string|null=null) {
  mockDb.prepare('INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
    productId,'example-shirt-'+slugId.toLowerCase(),slugId,'Example Shirt','brand','cat','sub',
    '{"Colour":"Navy"}','tatacliq','supplier-permissioned',primary,'[]','2026-12-31T10:00:00Z',
    status,deleted,'https://example.invalid/secret','private-tracking-id');
}

test('exports only published supplier ID mismatches and a revision-bound state digest without modifying rows', () => {
  add(id,expected,url);
  add('local',expected,'/api/uploads/original.webp');
  add('exact',expected,url.replace(sibling,expected));
  add('draft',expected,url,'draft');
  add('deleted',expected,url,'published','2026-12-31');
  add('bad-host',expected,url.replace('img.tatacliq.com','img.tatacliq.com.example.invalid'));
  const before = mockDb.prepare('SELECT * FROM products ORDER BY id').all();
  const result = buildPhotoEvidencePage(mockDb);
  expect(result.schema).toBe('alaya-supplier-photo-evidence-page-v1');
  expect(result.revision).toBe(17);
  expect(result.count).toBe(1);
  expect(result.rows[0]).toMatchObject({product_id:id,expected_mp_id:expected,recorded_photo_id:sibling,
    primary_image:url,sku:expected,name:'Example Shirt',brand:'Example',colour:'Navy',
    sync_source:'tatacliq',image_source:'supplier-permissioned',live_sku_count:'4',updated_at:'2026-12-31T10:00:00Z'});
  expect(result.rows[0].state_sha256).toBe(createHash('sha256')
    .update(JSON.stringify(PHOTO_EVIDENCE_STATE_FIELDS.map(field=>result.rows[0][field]))).digest('hex'));
  expect(JSON.stringify(result)).not.toMatch(/private-tracking-id|example\.invalid\/secret|affiliate_url/);
  expect(mockDb.prepare('SELECT * FROM products ORDER BY id').all()).toEqual(before);
  expect(imageMatchesSlug(url,'example-shirt-'+expected.toLowerCase())).toBe(false);
});
test('different image, gallery, identity or timestamp changes the row binding; revision unavailable fails closed',()=>{
  add(id,expected,url);
  const before=buildPhotoEvidencePage(mockDb).rows[0].state_sha256;
  mockDb.prepare('UPDATE products SET gallery_images=?,updated_at=? WHERE id=?').run('["/new.jpg"]','2026-12-31T10:01:00Z',id);
  expect(buildPhotoEvidencePage(mockDb).rows[0].state_sha256).not.toBe(before);
  mockDb.exec('DELETE FROM catalogue_revision');
  expect(()=>buildPhotoEvidencePage(mockDb)).toThrow(/revision unavailable/i);
});
test('authenticated evidence export is read-only and private, and rejects wrong filters',async()=>{
  add(id,expected,url);
  const req=(q='')=>new Request('https://alayainsider.com/api/admin/catalogue/photo-repair?format=variant-evidence'+q);
  expect((await GET(req())).status).toBe(401);
  mockUser.current={permissions:{products:true}};
  expect((await GET(req())).status).toBe(401);
  mockUser.current={permissions:{analytics:true}};
  expect((await GET(req())).status).toBe(401);
  mockUser.current={permissions:{products:true,analytics:true}};
  expect((await GET(req('&filter=gallery_conflict'))).status).toBe(400);
  const result=await GET(req());
  expect(result.status).toBe(200);
  expect(result.headers.get('cache-control')).toContain('private');
  expect(result.headers.get('cache-control')).toContain('no-store');
  expect(result.headers.get('content-type')).toContain('application/json');
  expect((await result.json()).rows).toHaveLength(1);
});

test('keyset pages scan bounded raw rows including exact IDs and reject revision changes', async () => {
  add('a',expected,url.replace(sibling,expected)); // exact photo: first page has no candidates
  add('b',expected,url);
  add('c',expected,url);
  const first=buildPhotoEvidencePage(mockDb,{limit:1});
  expect(first.count).toBe(0);
  expect(first.scanned).toBe(1);
  expect(first.next_cursor).toBe('a');
  const second=buildPhotoEvidencePage(mockDb,{after:'a',limit:1,revision:first.revision,capturedAt:first.captured_at});
  expect(second.rows.map(row=>row.product_id)).toEqual(['b']);
  expect(second.rows[0].live_sku_count).toBe('3');
  expect(second.next_cursor).toBe('b');
  const last=buildPhotoEvidencePage(mockDb,{after:'b',limit:1,revision:first.revision,capturedAt:first.captured_at});
  expect(last.rows.map(row=>row.product_id)).toEqual(['c']);
  expect(last.next_cursor).toBeNull();
  mockDb.exec('UPDATE catalogue_revision SET revision=18');
  expect(()=>buildPhotoEvidencePage(mockDb,{after:'a',limit:1,revision:first.revision,capturedAt:first.captured_at})).toThrow(/revision changed/i);
  expect(()=>buildPhotoEvidencePage(mockDb,{capturedAt:'2000-01-01T00:00:00.000Z'})).toThrow(/expired/i);
  mockUser.current={permissions:{all:true}};
  const req=(q:string)=>new Request('https://alayainsider.com/api/admin/catalogue/photo-repair?format=variant-evidence'+q);
  expect((await GET(req('&after=a'))).status).toBe(400);
  expect((await GET(req('&evidenceLimit=999999'))).status).toBe(400);
  expect((await GET(req('&after=a&revision=17&capturedAt='+encodeURIComponent(first.captured_at)))).status).toBe(409);
});

test('production-scale synthetic scan is bounded and counts SKU duplicates outside the page',()=>{
  const insert=mockDb.prepare('INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
  mockDb.transaction(()=>{
    for(let n=1;n<=57638;n++){
      const key='MP'+String(n).padStart(15,'0');
      const pid=String(n).padStart(8,'0');
      insert.run(pid,'example-shirt-'+key.toLowerCase(),key,'Example Shirt','brand','cat','sub','{"Colour":"Navy"}',
        'tatacliq','supplier-permissioned',url,'[]','2026-12-31T10:00:00Z','published',null,'','');
    }
    // A distant duplicate of the first SKU is not in the first page.
    insert.run('zz-local','duplicate-local',expected,'Local','brand','cat','sub','{}',
      'tatacliq','owner-generated','/api/uploads/local.webp','[]','2026-12-31T10:00:00Z','published',null,'','');
  })();
  const first=buildPhotoEvidencePage(mockDb);
  expect(first.scanned).toBe(PHOTO_EVIDENCE_PAGE_LIMIT);
  expect(first.next_cursor).toBe('00001500');
  expect(first.rows[0].live_sku_count).toBe('2');
  const final=buildPhotoEvidencePage(mockDb,{after:'00057000',revision:first.revision,capturedAt:first.captured_at});
  expect(final.scanned).toBe(639);
  expect(final.count).toBe(638);
  expect(final.next_cursor).toBeNull();
  expect(final.rows[0].product_id).toBe('00057001');
});
