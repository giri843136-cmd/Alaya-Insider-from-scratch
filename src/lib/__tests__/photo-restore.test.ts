import {previewRecycle,recycleChunk} from '../photo-recycle';
import Database from 'better-sqlite3';
import {createHash} from 'node:crypto';
import {makePhotoEvidenceRow} from '../supplier-photo-evidence-snapshot';
import {applyPhotoRestore,previewPhotoRestore,PHOTO_RESTORE_ATTESTATION,parseHoldEvidence,heldPhotoRestoreSnapshot} from '../photo-restore';
import {openServedMedia} from '../media-serve';

jest.mock('../media-serve',()=>({openServedMedia:jest.fn()}));
const sha=(v:string|Buffer)=>createHash('sha256').update(v).digest('hex');
const a='MP000000030000001',b='MP000000030000002';
const product='00000000-0000-4000-8000-000000000001',media='00000000-0000-4000-8000-000000000002';
const image='https://img.tatacliq.com/images/'+b+'_437Wx649H.jpeg';
const local='/api/uploads/'+media+'.jpg';
const user='owner',secret='test-signing-key';
const bytes=Buffer.from([255,216,255,1,2,3]);
const now=()=>new Date().toISOString();
const proof=(sku:string,code:string)=>{
  const fields=['10240',sku,'Example Shirt','Example','Blue','Apparel',code,image,'https://www.tatacliq.com/example/p-'+sku.toLowerCase()];
  return {fields,feed:1,csv_record:1,provider_date:now(),file_sha256:'a'.repeat(64),row_sha256:sha(JSON.stringify(fields))};
};
function fixture(){
  const db=new Database(':memory:');
  db.exec(`CREATE TABLE catalogue_revision(singleton INTEGER,revision INTEGER);
    INSERT INTO catalogue_revision VALUES(1,10);
    CREATE TABLE products(id TEXT PRIMARY KEY,slug TEXT,sku TEXT,name TEXT,brand_id TEXT,category_id TEXT,subcategory_id TEXT,
    specifications TEXT,sync_source TEXT,image_source TEXT,primary_image TEXT,gallery_images TEXT,updated_at TEXT,thumbnail TEXT,image_alt TEXT,
    status TEXT,deleted_at TEXT,current_price INTEGER,affiliate_url TEXT);
    CREATE TABLE brands(id TEXT,name TEXT);INSERT INTO brands VALUES('brand','Example');
    CREATE TABLE categories(id TEXT,name TEXT);INSERT INTO categories VALUES('category','Shirts');
    CREATE TABLE media(id TEXT,filename TEXT,original_name TEXT,mime_type TEXT,file_size INTEGER,url TEXT,source TEXT,uploaded_by TEXT);
    CREATE TABLE activity_logs(id TEXT,user_id TEXT,action TEXT,entity_type TEXT,entity_id TEXT,details TEXT);`);
  const raw={product_id:product,slug:'example-shirt-'+a.toLowerCase(),sku:a,name:'Example Shirt',brand:'Example',category_id:'category',
    subcategory_id:'',category:'Shirts',subcategory:'',specifications:'{"Color":"Blue"}',sync_source:'tatacliq',
    image_source:'supplier-permissioned',primary_image:image,gallery_images:'[]',updated_at:'2026-12-30 00:00:00.000'};
  db.prepare("INSERT INTO products VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(product,raw.slug,a,raw.name,'brand','category','',raw.specifications,
    raw.sync_source,raw.image_source,image,'[]',raw.updated_at,image,'','published',null,123,'https://retailer.example/item');
  db.prepare("INSERT INTO media VALUES(?,?,?,?,?,?,?,?)").run(media,media+'.jpg',image.split('/').pop(),'image/jpeg',bytes.length,local,'supplier-permissioned',user);
  (openServedMedia as jest.Mock).mockReturnValue({ok:true,buffer:bytes,mime:'image/jpeg'});
  const state=makePhotoEvidenceRow(raw,a.slice(2),b.slice(2),'1');
  const input={revision:10,captured_at:now(),operator_attestation:PHOTO_RESTORE_ATTESTATION,
    rows:[{state,target:proof(a,'CODE-1'),sibling:proof(b,'CODE-2'),media_id:media,original_sha256:sha(bytes),
      taxonomy_reviewed:true as const,original_visual_match:true as const}]};
  return {db,input};
}
test('preview is read-only; apply only replaces image and metadata and records recovery',()=>{
  const {db,input}=fixture();const old=db.prepare('SELECT * FROM products').get() as Record<string,unknown>;
  const p=previewPhotoRestore(db,input,user,secret);
  expect(db.prepare('SELECT * FROM products').get()).toEqual(old);
  const save=jest.fn();expect(applyPhotoRestore(db,input,user,secret,p.token,save).count).toBe(1);
  const current=db.prepare('SELECT * FROM products').get() as Record<string,unknown>;
  expect(current).toEqual({...old,primary_image:local,thumbnail:local,image_alt:'Example Shirt',updated_at:current.updated_at});
  expect(save).toHaveBeenCalledTimes(1);db.close();
});
test('refuses stale state or an edited preview',()=>{
  const {db,input}=fixture();const p=previewPhotoRestore(db,input,user,secret);
  db.prepare("UPDATE products SET image_alt='New alt'").run();
  expect(()=>applyPhotoRestore(db,input,user,secret,p.token,jest.fn())).toThrow(/Preview changed/);
  db.prepare("UPDATE products SET updated_at='2026-12-31 00:00:00.001'").run();
  expect(()=>previewPhotoRestore(db,input,user,secret)).toThrow(/state or edit version changed/);db.close();
});
test('refuses duplicate, wrong supplier identity, corrupt bytes, unverified upload and gallery',()=>{
  const {db,input}=fixture();
  expect(()=>previewPhotoRestore(db,{...input,rows:[...input.rows,...input.rows]},user,secret)).toThrow(/duplicate/);
  input.rows[0].sibling.fields[5]='Wrong department';
  input.rows[0].sibling.row_sha256=sha(JSON.stringify(input.rows[0].sibling.fields));
  expect(()=>previewPhotoRestore(db,input,user,secret)).toThrow(/same style/);
  input.rows[0].sibling=proof(b,'CODE-2');
  (openServedMedia as jest.Mock).mockReturnValue({ok:true,buffer:Buffer.from([1,2]),mime:'image/jpeg'});
  expect(()=>previewPhotoRestore(db,input,user,secret)).toThrow(/Stored original bytes/);
  (openServedMedia as jest.Mock).mockReturnValue({ok:true,buffer:bytes,mime:'image/jpeg'});
  db.prepare("UPDATE media SET source=''").run();
  expect(()=>previewPhotoRestore(db,input,user,secret)).toThrow(/Upload permission/);
  db.prepare("UPDATE media SET source='supplier-permissioned'").run();
  db.prepare("UPDATE products SET gallery_images='[1]'").run();
  expect(()=>previewPhotoRestore(db,input,user,secret)).toThrow();db.close();
});
test('transaction rolls back if private recovery record cannot be saved',()=>{
  const {db,input}=fixture();const before=db.prepare('SELECT * FROM products').get();
  const p=previewPhotoRestore(db,input,user,secret);
  expect(()=>applyPhotoRestore(db,input,user,secret,p.token,()=>{throw new Error('disk');})).toThrow(/disk/);
  expect(db.prepare('SELECT * FROM products').get()).toEqual(before);
  expect(db.prepare('SELECT COUNT(*) AS n FROM activity_logs').get()).toEqual({n:0});db.close();
});

test('permissioned-unreachable existing originals qualify only with exact updated snapshot',()=>{
 const {db,input}=fixture();db.prepare("UPDATE products SET image_source='supplier-permissioned-unreachable'").run();
 expect(()=>previewPhotoRestore(db,input,user,secret)).toThrow(/state or edit version changed/);
 const raw=db.prepare("SELECT id AS product_id,slug,sku,name,'Example' AS brand,category_id,subcategory_id,'Shirts' AS category,'' AS subcategory,specifications,sync_source,image_source,primary_image,gallery_images,updated_at FROM products").get() as Record<string,unknown>;
 input.rows[0].state=makePhotoEvidenceRow(raw,a.slice(2),b.slice(2),'1');
 const p=previewPhotoRestore(db,input,user,secret);expect(applyPhotoRestore(db,input,user,secret,p.token,jest.fn()).count).toBe(1);
 db.close();
});

const holdBatch='00000000-0000-4000-8000-000000000003';
function holdFixture(){
 const {db,input}=fixture();
 const stamp=now();
 const before=db.prepare('SELECT updated_at,slug FROM products').get() as {updated_at:string;slug:string};
 db.exec('CREATE TABLE product_photo_holds(batch TEXT,id TEXT,slug TEXT,expected TEXT,recorded TEXT,stamp TEXT,previous_update TEXT,undone TEXT)');
 db.prepare('INSERT INTO product_photo_holds VALUES(?,?,?,?,?,?,?,NULL)').run(holdBatch,product,before.slug,a.slice(2),b.slice(2),stamp,before.updated_at);
 db.prepare("UPDATE products SET status='draft',updated_at=?").run(stamp);
 db.prepare("INSERT INTO activity_logs VALUES(?,?,?,?,?,?)").run(holdBatch,user,'photo_hold','photo_batch',holdBatch,JSON.stringify({count:1,before:2,after:1}));
 const json=JSON.stringify({operation:holdBatch,batch:holdBatch,action:'hold',stamp,previousStatus:'published',fields:['id','slug','expected','recorded'],entries:[[product,before.slug,a.slice(2),b.slice(2)]]});
 const hold=parseHoldEvidence(json,holdBatch);
 const snap=heldPhotoRestoreSnapshot(db,hold,[product]);
 return {db,hold,publicationInput:input,input:{...input,hold_batch:holdBatch,revision:snap.revision,captured_at:snap.captured_at,
   rows:[{...input.rows[0],state:snap.rows[0]}]}};
}
test('exact untouched held draft gets restored image, remains draft, and old hold is not rewritten',()=>{
 const {db,input,hold}=holdFixture();
 const old=db.prepare('SELECT * FROM products').get() as Record<string,unknown>;
 const ledger=db.prepare('SELECT * FROM product_photo_holds').get();
 const p=previewPhotoRestore(db,input,user,secret,hold);
 expect(p.entries[0].status).toBe('draft');
 const result=applyPhotoRestore(db,input,user,secret,p.token,jest.fn(),hold);
 const current=db.prepare('SELECT * FROM products').get() as Record<string,unknown>;
 expect(result.status).toBe('draft');
 expect(current).toEqual({...old,primary_image:local,thumbnail:local,image_alt:'Example Shirt',updated_at:current.updated_at});
 expect(db.prepare('SELECT * FROM product_photo_holds').get()).toEqual(ledger);
 expect(()=>heldPhotoRestoreSnapshot(db,hold,[product])).toThrow();db.close();
});
test('rejects normal drafts, missing private evidence, changed ledger or stale held state',()=>{
 const {db,input,hold,publicationInput}=holdFixture();
 expect(()=>previewPhotoRestore(db,publicationInput,user,secret)).toThrow();
 expect(()=>previewPhotoRestore(db,input,user,secret)).toThrow(/Private hold evidence/);
 const p=previewPhotoRestore(db,input,user,secret,hold);
 db.prepare("UPDATE product_photo_holds SET undone='yes'").run();
 expect(()=>applyPhotoRestore(db,input,user,secret,p.token,jest.fn(),hold)).toThrow(/ledger/);
 db.prepare("UPDATE product_photo_holds SET undone=NULL").run();
 db.prepare("UPDATE products SET updated_at='2026-12-31 01:00:00.001'").run();
 expect(()=>heldPhotoRestoreSnapshot(db,hold,[product])).toThrow(/untouched matching/);
 db.close();
});
test('rejects hold manifest for a different operation and refuses missing audit or duplicate SKU',()=>{
 const {db,hold}=holdFixture();
 expect(()=>parseHoldEvidence(JSON.stringify({operation:'wrong'}),holdBatch)).toThrow();
 db.prepare("DELETE FROM activity_logs").run();
 expect(()=>heldPhotoRestoreSnapshot(db,hold,[product])).toThrow(/audit event/);
 db.prepare("INSERT INTO activity_logs VALUES(?,?,?,?,?,?)").run(holdBatch,user,'photo_hold','photo_batch',holdBatch,JSON.stringify({count:1,before:2,after:1}));
 db.exec(`INSERT INTO products SELECT '00000000-0000-4000-8000-000000000004',slug||'-copy',sku,name,brand_id,category_id,subcategory_id,specifications,sync_source,image_source,primary_image,gallery_images,updated_at,thumbnail,image_alt,'draft',NULL,current_price,affiliate_url FROM products`);
 expect(()=>heldPhotoRestoreSnapshot(db,hold,[product])).toThrow(/ambiguous/);db.close();
});


test('recycle only unchanged held conflicts, roll back failed receipts and reject replays',()=>{
 const {db,hold}=holdFixture();
 db.exec('CREATE TABLE product_deletions(slug TEXT PRIMARY KEY,deleted_at TEXT,deleted_by TEXT)');
 const p=previewRecycle(db,hold,user,secret);
 expect(p.count).toBe(1);
 const move=(save=jest.fn())=>recycleChunk(db,hold,user,secret,0,p.chunks[0].token,save);
 expect(()=>move(jest.fn(()=>{throw Error('disk');}))).toThrow('disk');
 expect(previewRecycle(db,hold,user,secret)).toEqual(p);
 expect(()=>recycleChunk(db,hold,'other',secret,0,p.chunks[0].token,jest.fn())).toThrow();
 expect(move().count).toBe(1);
 expect(db.prepare('SELECT status FROM products').get()).toEqual({status:'archived'});
 expect(db.prepare('SELECT COUNT(*) AS n FROM product_deletions').get()).toEqual({n:1});
 expect(()=>move()).toThrow();db.close();
});
test('skip edited, repaired, released and gallery-resolved drafts',()=>{
 for(const update of ["updated_at='changed'","primary_image='/api/uploads/photo.jpg'","status='published'","gallery_images='[\"/api/uploads/photo.jpg\"]'"]){
  const {db,hold}=holdFixture();db.exec('UPDATE products SET '+update);
  expect(previewRecycle(db,hold,user,secret).count).toBe(0);db.close();
 }
});
