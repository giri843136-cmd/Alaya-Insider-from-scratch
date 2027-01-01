import type Database from 'better-sqlite3';
import { createHash,createHmac,randomUUID,timingSafeEqual } from 'node:crypto';
import { getCatalogueRevision } from './catalogue-revision';
import { makePhotoEvidenceRow, PHOTO_EVIDENCE_STATE_FIELDS, type PhotoEvidenceRow } from './supplier-photo-evidence-snapshot';
import { supplierPhotoId } from './supplier-photo-lookup';
import { imageMatchesSlug,mpIdFromSlug } from './mp-id';
import { openServedMedia } from './media-serve';
import { SUPPLIER_PERMISSIONS } from './supplier-permissions';
import {PHOTO_RESTORE_ATTESTATION} from './photo-restore-attestation';

export class PhotoRestoreConflict extends Error {}
const assert: (ok:unknown,message:string)=>asserts ok = (ok,message) => { if(!ok) throw new PhotoRestoreConflict(message); };
const sha = (v:string|Buffer)=>createHash('sha256').update(v).digest('hex');
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const hex = /^[a-f0-9]{64}$/;
const mp = /^MP\d{15}$/;
const norm=(v:string)=>v.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}_]+/gu,' ').trim();
const goodCode=(v:string)=> /^[A-Z0-9][A-Z0-9._/\-]{2,127}$/.test(v.trim().toUpperCase()) &&
  !['NA','N/A','NONE','NULL','UNKNOWN','000'].includes(v.trim().toUpperCase());
const recent=(s:string,age:number)=>Number.isFinite(Date.parse(s)) && Date.now()-Date.parse(s)>=0 && Date.now()-Date.parse(s)<=age;
const permission = SUPPLIER_PERMISSIONS.find(p=>p.host==='img.tatacliq.com')?.permission;

type DB=Database.Database;
// Original field order is the read-only verifier's REQUIRED_FEED, including
// both literal color cells if the segment has two. No inferred variant size.
type Source={
  fields:string[]; feed:number; csv_record:number; provider_date:string;
  file_sha256:string; row_sha256:string;
};
type Item={state:PhotoEvidenceRow; target:Source; sibling:Source; media_id:string; original_sha256:string;
  taxonomy_reviewed:true; original_visual_match:true};
type RequestPlan={hold_batch?:string;revision:number; captured_at:string; rows:Item[]; operator_attestation:string};
export {PHOTO_RESTORE_ATTESTATION};
const text=(v:unknown,n=4096):v is string=> typeof v==='string' && v.length>0 && v.length<=n && !/[\u0000-\u001f\u007f]/.test(v);
function source(s:Source){
  assert(s && Array.isArray(s.fields) && [9,10].includes(s.fields.length) && s.fields.every(v=>text(v)), 'Missing literal supplier fields.');
  assert(Number.isSafeInteger(s.feed)&&s.feed>0&&s.feed<=100&&Number.isSafeInteger(s.csv_record)&&s.csv_record>0,
    'Missing source record location.');
  assert(text(s.provider_date,40) && recent(s.provider_date,48*3600000) && hex.test(s.file_sha256) && hex.test(s.row_sha256) &&
    sha(JSON.stringify(s.fields))===s.row_sha256,'Stale or inconsistent source proof.');
  const [campaign,sku,title,brand,colour]=s.fields;
  const extra=s.fields.length-9;
  if(extra) assert(norm(colour)===norm(s.fields[5]),'Conflicting supplier color columns.');
  const [category,code,photo,url]=s.fields.slice(5+extra);
  assert(campaign==='10240' && mp.test(sku) && [title,brand,colour,category].every(v=>norm(v)) && goodCode(code),'Invalid supplier identity.');
  let parsed:URL;
  try{parsed=new URL(url);}catch{throw new PhotoRestoreConflict('Invalid supplier listing URL.');}
  assert(/^https:\/\/(?:www\.)?tatacliq\.com\//.test(url) && !/[\s\\]/.test(url) &&
    !parsed.username && !parsed.password && !parsed.port && !parsed.hash &&
    parsed.pathname.toLowerCase().replace(/\/$/,'').endsWith('/p-'+sku.toLowerCase()),'Supplier listing URL does not match SKU.');
  return {sku,title,brand,colour,category,code:code.trim().toUpperCase(),photo,url};
}
type HoldEntry=[id:string,slug:string,expected:string,recorded:string];
export type HoldEvidence={batch:string;stamp:string;digest:string;entries:Map<string,HoldEntry>};
/** Read only a server-owned hold manifest, never accept JSON supplied by the client as hold proof. */
export function parseHoldEvidence(json:string,batch:string):HoldEvidence{
  let m;
  try{m=JSON.parse(json);}catch{throw new PhotoRestoreConflict('Invalid private photo hold manifest.');}
  assert(uuid.test(batch)&&m?.operation===batch&&m.batch===batch&&['pilot','hold'].includes(m.action)&&
    m.previousStatus==='published'&&text(m.stamp,40)&&Number.isFinite(Date.parse(m.stamp))&&
    JSON.stringify(m.fields)===JSON.stringify(['id','slug','expected','recorded'])&&
    Array.isArray(m.entries)&&m.entries.length>0&&m.entries.length<=41160,'Private hold manifest is not an original publication hold.');
  const entries=new Map<string,HoldEntry>();
  for(const entry of m.entries){
    assert(Array.isArray(entry)&&entry.length===4&&uuid.test(entry[0])&&text(entry[1],512)&&
      /^\d{15}$/.test(entry[2])&&/^\d{15}$/.test(entry[3])&&entry[2]!==entry[3]&&!entries.has(entry[0]),'Invalid private hold entry.');
    entries.set(entry[0],entry as HoldEntry);
  }
  return {batch,stamp:m.stamp,digest:sha(json),entries};
}
function verifyHeld(db:DB,hold:HoldEvidence,raw:Record<string,unknown>,expected:string,recorded:string){
  const id=String(raw.product_id),entry=hold.entries.get(id);
  assert(entry && entry[1]===raw.slug && entry[2]===expected && entry[3]===recorded &&
    raw.updated_at===hold.stamp && raw.status==='draft','Draft is not an untouched matching photo-held listing.');
  const ledger=db.prepare(`SELECT batch,id,slug,expected,recorded,stamp,previous_update FROM product_photo_holds
    WHERE id=? AND undone IS NULL`).all(id) as {batch:string;id:string;slug:string;expected:string;recorded:string;stamp:string;previous_update:string}[];
  assert(ledger.length===1 && ledger[0].batch===hold.batch && ledger[0].slug===raw.slug &&
    ledger[0].expected===expected && ledger[0].recorded===recorded && ledger[0].stamp===hold.stamp &&
    text(ledger[0].previous_update,40),'Active hold ledger missing or changed.');
  const log=db.prepare(`SELECT details FROM activity_logs WHERE entity_id=? AND id=? AND action='photo_hold' AND entity_type='photo_batch'`).get(hold.batch,hold.batch) as {details:string}|undefined;
  let detail;
  try{detail=JSON.parse(log?.details||'');}catch{throw new PhotoRestoreConflict('Hold audit event missing.');}
  assert(detail?.count===hold.entries.size&&detail.before-detail.after===detail.count,'Hold audit event differs from private manifest.');
  const n=(db.prepare(`SELECT COUNT(*) AS n FROM products WHERE deleted_at IS NULL AND UPPER(TRIM(sku))=?`).get('MP'+expected) as {n:number}).n;
  assert(n===1,'Held SKU is ambiguous in current catalogue.');
}
const selectRow=`SELECT p.id AS product_id,p.slug,p.sku,p.name,b.name AS brand,
    p.category_id,p.subcategory_id,c.name AS category,sc.name AS subcategory,p.specifications,
    p.sync_source,p.image_source,p.primary_image,p.gallery_images,p.updated_at,p.thumbnail,p.image_alt,p.status
    FROM products p LEFT JOIN brands b ON b.id=p.brand_id LEFT JOIN categories c ON c.id=p.category_id
    LEFT JOIN categories sc ON sc.id=p.subcategory_id
    WHERE p.id=? AND p.status=? AND p.deleted_at IS NULL`;
/** Fresh bounded snapshot exclusively for untouched, ledger-backed photo-held drafts. */
export function heldPhotoRestoreSnapshot(db:DB,hold:HoldEvidence,ids:string[]){
  assert(ids.length>0&&ids.length<=10&&ids.every(id=>uuid.test(id))&&new Set(ids).size===ids.length,'Select 1–10 unique held product UUIDs.');
  return db.transaction(()=>{
    const revision=getCatalogueRevision(db);
    assert(revision!==null,'Catalogue revision unavailable.');
    const rowQuery=db.prepare(selectRow);
    const rows=ids.map(id=>{
      const raw=rowQuery.get(id,'draft') as Record<string,unknown>|undefined;
      assert(raw,'Held draft no longer exists.');
      const expected=mpIdFromSlug(String(raw.slug)),recorded=supplierPhotoId(String(raw.primary_image));
      assert(expected&&recorded&&expected!==recorded&&raw.sku==='MP'+expected&&raw.sync_source==='tatacliq'&&
        ['supplier-permissioned','supplier-permissioned-unreachable'].includes(String(raw.image_source)),'Draft no longer has the exact supplier conflict.');
      verifyHeld(db,hold,raw,expected,recorded);
      const count=(db.prepare("SELECT COUNT(*) AS n FROM products WHERE status='published' AND deleted_at IS NULL AND UPPER(TRIM(sku))=?").get('MP'+expected) as {n:number}).n;
      assert(count===0,'Held SKU is already published elsewhere.');
      return makePhotoEvidenceRow(raw,expected,recorded,'0');
    });
    return {schema:'alaya-held-photo-restore-snapshot-v1',hold_batch:hold.batch,revision,captured_at:new Date().toISOString(),rows};
  })();
}
function plan(db:DB,input:RequestPlan,user:string,secret:string,hold?:HoldEvidence){
  assert(input && Number.isSafeInteger(input.revision) && getCatalogueRevision(db)===input.revision &&
    text(input.captured_at,40) && recent(input.captured_at,15*60000),'Snapshot changed or expired.');
  assert(input.operator_attestation===PHOTO_RESTORE_ATTESTATION && permission,'Supplier permission and operator review required.');
  assert(Array.isArray(input.rows) && input.rows.length>=1 && input.rows.length<=10,'Select 1–10 products.');
  assert(input.hold_batch===undefined ? !hold : !!hold&&input.hold_batch===hold.batch,'Private hold evidence required for draft restoration.');
  const status=hold?'draft':'published';
  const ids=new Set<string>();
  const rowQuery=db.prepare(selectRow);
  const countQuery=db.prepare(`SELECT COUNT(*) AS n FROM products WHERE status='published' AND deleted_at IS NULL
    AND UPPER(TRIM(sku))=?`);
  const mediaQuery=db.prepare(`SELECT id,filename,original_name,mime_type,file_size,url,source,uploaded_by FROM media WHERE id=?`);
  const entries=input.rows.map((item)=>{
    assert(item && item.state && item.taxonomy_reviewed===true && item.original_visual_match===true,'Explicit visual and taxonomy review required.');
    const st=item.state;
    assert(uuid.test(st.product_id)&&!ids.has(st.product_id)&&PHOTO_EVIDENCE_STATE_FIELDS.every(k=>typeof st[k]==='string')&&
      hex.test(st.state_sha256)&&hex.test(st.gallery_sha256)&&text(st.updated_at,40),'Invalid or duplicate target snapshot.');
    ids.add(st.product_id);
    const a=source(item.target), b=source(item.sibling);
    assert(a.sku!==b.sku && a.code!==b.code && a.photo===b.photo && supplierPhotoId(a.photo)===b.sku.slice(2) &&
      [a.title,a.brand,a.colour,a.category].map(norm).every((v,i)=>v===[b.title,b.brand,b.colour,b.category].map(norm)[i]),
      'Official rows do not prove the same style, colour, category and literal original.');
    const raw=rowQuery.get(st.product_id,status) as Record<string,unknown>|undefined;
    assert(raw,'Target is no longer in the required publication state.');
    assert(raw.sku===a.sku && typeof raw.slug==='string' && raw.slug.endsWith('-'+a.sku.toLowerCase()) &&
      mpIdFromSlug(raw.slug)===a.sku.slice(2)&&raw.primary_image===a.photo&&raw.sync_source==='tatacliq'&&
      ['supplier-permissioned','supplier-permissioned-unreachable'].includes(String(raw.image_source)),'Target source or identity changed.');
    if(hold)verifyHeld(db,hold,raw,a.sku.slice(2),b.sku.slice(2));
    const count=(countQuery.get(a.sku) as {n:number}).n;
    const current=makePhotoEvidenceRow(raw,a.sku.slice(2),b.sku.slice(2),String(count));
    assert(count===(hold?0:1) && current.state_sha256===st.state_sha256 &&
      PHOTO_EVIDENCE_STATE_FIELDS.every(k=>current[k]===st[k]),'Target state or edit version changed.');
    assert(norm(current.brand)===norm(a.brand) && norm(current.colour)===norm(a.colour) &&
      [norm(a.title),norm(a.title+' '+a.code)].includes(norm(current.name)) &&
      current.category_id && current.category,'Target identity or taxonomy unconfirmed.');
    // Preserve byte-for-byte the gallery. Refuse any existing gallery rather
    // than replace a possibly valid additional photo; refuse other thumbnails.
    assert(raw.gallery_images==='[]' || raw.gallery_images==='' || raw.gallery_images===null,'Gallery requires separate review.');
    assert(!raw.thumbnail || raw.thumbnail===raw.primary_image,'Existing thumbnail requires separate review.');
    assert(uuid.test(item.media_id)&&hex.test(item.original_sha256),'Staged original upload required.');
    const media=mediaQuery.get(item.media_id) as {id:string;filename:string;original_name:string;mime_type:string;file_size:number;url:string;source:string;uploaded_by:string}|undefined;
    assert(media && media.source==='supplier-permissioned' && media.uploaded_by===user &&
      /^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(media.filename) && media.url==='/api/uploads/'+media.filename &&
      media.original_name===new URL(a.photo).pathname.split('/').pop() && imageMatchesSlug(media.url,current.slug),
      'Upload permission, ownership, original filename or local path did not match.');
    assert(media.file_size>0 && media.file_size<=5*1024*1024,'Original exceeds bounded photo limit.');
    const served=openServedMedia(media.filename);
    assert(served.ok && ['image/jpeg','image/png','image/webp'].includes(served.mime) && served.mime===media.mime_type &&
      served.buffer.length===media.file_size && sha(served.buffer)===item.original_sha256,'Stored original bytes failed exact hash or image validation.');
    return {state:current,status,hold_batch:hold?.batch??null,hold_digest:hold?.digest??null,old_thumbnail:raw.thumbnail,old_alt:raw.image_alt,old_gallery:raw.gallery_images,
      new_primary:media.url,new_thumbnail:media.url,media_id:media.id,original_sha256:item.original_sha256,
      target:item.target,sibling:item.sibling,supplier_permission:permission};
  });
  const token=createHmac('sha256',secret).update(JSON.stringify(['photo-restore-v1',user,input.revision,input.captured_at,entries])).digest('hex');
  return {entries,token};
}
export function previewPhotoRestore(db:DB,input:RequestPlan,user:string,secret:string,hold?:HoldEvidence){
  return db.transaction(()=>{const result=plan(db,input,user,secret,hold);return {revision:input.revision,...result};})();
}
export function applyPhotoRestore(db:DB,input:RequestPlan,user:string,secret:string,token:string,save:(manifest:string,id:string)=>void,hold?:HoldEvidence){
  return db.transaction(()=>{
    const p=plan(db,input,user,secret,hold);
    assert(hex.test(token)&&timingSafeEqual(Buffer.from(token,'hex'),Buffer.from(p.token,'hex')),'Preview changed. Refresh it before applying.');
    const operation=randomUUID();
    // Do not touch gallery, status, editorial copy, stock, price or taxonomy.
    // Keep original alt text; only replace blank or whitespace with current title.
    const update=db.prepare(`UPDATE products SET primary_image=?,thumbnail=?,image_source='supplier-permissioned',
      image_alt=CASE WHEN TRIM(COALESCE(image_alt,''))='' THEN name ELSE image_alt END,
      updated_at=strftime('%Y-%m-%d %H:%M:%f','now')
      WHERE id=? AND slug=? AND sku=? AND status=? AND deleted_at IS NULL AND updated_at=? AND primary_image=?`);
    for(const e of p.entries){
      const s=e.state;
      assert(update.run(e.new_primary,e.new_thumbnail,s.product_id,s.slug,s.sku,e.status,s.updated_at,s.primary_image).changes===1,
        'Target changed during apply; the entire batch was cancelled.');
    }
    db.prepare(`INSERT INTO activity_logs(id,user_id,action,entity_type,entity_id,details) VALUES(?,?,?,?,?,?)`)
      .run(operation,user,hold?'photo_restore_held_draft':'photo_restore','photo_batch',operation,JSON.stringify({count:p.entries.length,revision:input.revision,hold_batch:hold?.batch??null}));
    save(JSON.stringify({operation,user,stamp:new Date().toISOString(),revision:input.revision,entries:p.entries}),operation);
    return {operation,count:p.entries.length,status:hold?'draft':'published',products:p.entries.map(e=>e.state.product_id)};
  }).immediate();
}

