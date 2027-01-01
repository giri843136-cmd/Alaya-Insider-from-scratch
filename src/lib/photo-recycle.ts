import type Database from 'better-sqlite3';
import {createHmac,randomUUID} from 'node:crypto';
import {PhotoRestoreConflict,type HoldEvidence} from './photo-restore';
import {mpIdFromSlug} from './mp-id';
import {supplierPhotoId} from './supplier-photo-lookup';
import {cataloguePhoto} from './catalogue-photo';
import {expandImageList} from './product-gallery';

type DB=Database.Database;
type Row={id:string;slug:string;sku:string;primary_image:string;gallery_images:string;expected:string;recorded:string};
const limit=1000;
function select(db:DB,hold:HoldEvidence,user:string,secret:string,only?:number){
  const log=db.prepare("SELECT details FROM activity_logs WHERE id=? AND entity_id=? AND action='photo_hold' AND entity_type='photo_batch'").get(hold.batch,hold.batch) as {details:string}|undefined;
  const meta=JSON.parse(log?.details||'{}');
  if(meta.count!==hold.entries.size||meta.before-meta.after!==meta.count)
    throw new PhotoRestoreConflict('Hold audit mismatch.');
  const available=new Set<string>();
  const photos=db.prepare("SELECT primary_image,gallery_images FROM products WHERE deleted_at IS NULL AND status='published'");
  for(const row of photos.iterate() as Iterable<Row>){
    for(const url of [row.primary_image||'',...expandImageList(row.gallery_images)]){
      const id=supplierPhotoId(url);if(id)available.add(id);
    }
  }
  const get=db.prepare(`SELECT p.id,p.slug,p.sku,p.primary_image,p.gallery_images,h.expected,h.recorded
    FROM product_photo_holds h JOIN products p ON p.id=h.id AND p.slug=h.slug AND p.updated_at=h.stamp
    WHERE h.batch=? AND h.id=? AND h.stamp=? AND h.undone IS NULL AND p.status='draft'
    AND p.deleted_at IS NULL AND p.sync_source='tatacliq'`);
  const entries=Array.from(hold.entries.values());
  const chunks=[];
  for(let offset=0;offset<entries.length;offset+=limit){
    if(only!==undefined&&only!==offset)continue;
    const selected:Row[]=[];
    const hash=createHmac('sha256',secret).update(JSON.stringify(['recycle',hold.digest,user,offset]));
    for(const [id,slug,expected,recorded] of entries.slice(offset,offset+limit)){
      const row=get.get(hold.batch,id,hold.stamp) as Row|undefined;
      if(!row||row.slug!==slug||row.expected!==expected||row.recorded!==recorded||row.sku!=='MP'+expected||
         mpIdFromSlug(slug)!==expected||supplierPhotoId(row.primary_image)!==recorded||
         available.has(expected)||cataloguePhoto(row))continue;
      hash.update(JSON.stringify(row));selected.push(row);
    }
    if(selected.length)chunks.push({offset,count:selected.length,token:hash.digest('hex'),selected});
  }
  return chunks;
}
export function previewRecycle(db:DB,hold:HoldEvidence,user:string,secret:string){
  return db.transaction(()=>{
    const list=select(db,hold,user,secret);
    const count=list.reduce((n,r)=>n+r.count,0);
    return {batch:hold.batch,count,excluded:hold.entries.size-count,
      chunks:list.map(({offset,count,token})=>({offset,count,token}))};
  })();
}
export function recycleChunk(db:DB,hold:HoldEvidence,user:string,secret:string,offset:number,token:string,save:(json:string,id:string)=>void){
  if(!Number.isInteger(offset)||offset<0||offset%limit||offset>=hold.entries.size)
    throw new PhotoRestoreConflict('Invalid recycle range.');
  return db.transaction(()=>{
    const plan=select(db,hold,user,secret,offset)[0];
    if(!plan||plan.token!==token)throw new PhotoRestoreConflict('Selection changed. Preview the remaining drafts again.');
    const operation=randomUUID(),stamp=new Date().toISOString();
    const move=db.prepare("UPDATE products SET deleted_at=datetime('now'),status='archived',updated_at=? WHERE id=? AND status='draft' AND updated_at=? AND deleted_at IS NULL");
    const tombstone=db.prepare("INSERT INTO product_deletions(slug,deleted_at,deleted_by) VALUES(?,datetime('now'),?)");
    const close=db.prepare("UPDATE product_photo_holds SET undone=? WHERE batch=? AND id=? AND undone IS NULL");
    for(const r of plan.selected){
      if(move.run(stamp,r.id,hold.stamp).changes!==1||close.run(stamp,hold.batch,r.id).changes!==1)
        throw new PhotoRestoreConflict('Hold changed during recycle.');
      tombstone.run(r.slug,user);
    }
    const receipt={batch:hold.batch,operation,stamp,offset,count:plan.count,previousStatus:'draft',ids:plan.selected.map(r=>r.id)};
    db.prepare("INSERT INTO activity_logs(id,user_id,action,entity_type,entity_id,details) VALUES(?,?,?,?,?,?)")
      .run(operation,user,'photo_recycle','photo_batch',hold.batch,JSON.stringify(receipt));
    save(JSON.stringify(receipt),operation);
    return {count:plan.count,operation};
  }).immediate();
}
