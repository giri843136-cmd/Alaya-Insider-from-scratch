import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { buildPhotoEvidenceSnapshot, PHOTO_EVIDENCE_STATE_FIELDS } from '../supplier-photo-evidence-snapshot';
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
  const result = buildPhotoEvidenceSnapshot(mockDb);
  expect(result.schema).toBe('alaya-supplier-photo-evidence-v1');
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
  const before=buildPhotoEvidenceSnapshot(mockDb).rows[0].state_sha256;
  mockDb.prepare('UPDATE products SET gallery_images=?,updated_at=? WHERE id=?').run('["/new.jpg"]','2026-12-31T10:01:00Z',id);
  expect(buildPhotoEvidenceSnapshot(mockDb).rows[0].state_sha256).not.toBe(before);
  mockDb.exec('DELETE FROM catalogue_revision');
  expect(()=>buildPhotoEvidenceSnapshot(mockDb)).toThrow(/revision unavailable/i);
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
  expect(result.headers.get('content-disposition')).toContain('alaya-variant-photo-evidence-snapshot.json');
  expect((await result.json()).rows).toHaveLength(1);
});
