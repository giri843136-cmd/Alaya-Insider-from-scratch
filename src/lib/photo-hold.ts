import type Database from 'better-sqlite3';
import { createHash, randomUUID } from 'node:crypto';
import { photoRepairQueue } from './photo-repair-queue';

type DB = Database.Database;
export type PhotoAction = 'pilot' | 'hold' | 'undo';
type Entry = [id:string,slug:string,expected:string,recorded:string];
export class PhotoConflict extends Error {}
const live = (db:DB) => (db.prepare("SELECT COUNT(*) AS n FROM products WHERE status='published' AND deleted_at IS NULL").get() as {n:number}).n;

function plan(db:DB, action:PhotoAction, batch:string, user:string) {
  const before = live(db);
  const entries:Entry[] = [];
  const present = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='product_photo_holds'").get();
  const batches = present ? db.prepare(`SELECT batch, stamp, count(*) AS held
    FROM product_photo_holds WHERE undone IS NULL GROUP BY batch,stamp ORDER BY stamp DESC LIMIT 20`).all() as
      {batch:string;stamp:string;held:number}[] : [];
  if (action === 'undo') {
    if (!batches.some(b=>b.batch===batch)) throw new PhotoConflict('Select an active batch.');
    // Never republish an edited draft or a previously unpublished product.
    const rows = db.prepare(`SELECT h.id,h.slug,h.expected,h.recorded FROM product_photo_holds h
      JOIN products p ON p.id=h.id AND p.slug=h.slug AND p.updated_at=h.stamp
      WHERE h.batch=? AND h.undone IS NULL AND p.deleted_at IS NULL AND p.status='draft' AND COALESCE(p.global_market_scope,'worldwide')<>'us_only' ORDER BY h.id`);
    for (const r of rows.iterate(batch) as Iterable<{id:string;slug:string;expected:string;recorded:string}>)
      entries.push([r.id,r.slug,r.expected,r.recorded]);
  } else {
    const result = photoRepairQueue(db,{filter:'needs_supplier_photo',page:1,pageSize:1,
      onUnresolvedConflict(id,slug,expected,recorded){entries.push([id,slug,expected,recorded]);}});
    // A source row can itself be on hold. Do not withdraw another listing's
    // only matching photo. Resolve those dependencies before a mass change.
    if (result.summary.catalogue_evidence) throw new PhotoConflict('Resolve cross-listing photo evidence first.');
    entries.sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0);
    if (action==='pilot') entries.splice(25);
  }
  const count=entries.length;
  const digest=createHash('sha256').update(JSON.stringify([user,action,batch,before]));
  for(const entry of entries) digest.update(JSON.stringify(entry));
  return {entries,preview:{action,batch,batches,before,count,after:before+(action==='undo'?count:-count),
    token:digest.digest('hex'),sample:entries.slice(0,3).map(row=>row[1])}};
}

export function previewPhotoHold(db:DB,action:PhotoAction,batch:string,user:string){
  return db.transaction(()=>plan(db,action,batch,user).preview)();
}

export function applyPhotoHold(db:DB,action:PhotoAction,batch:string,user:string,token:string,
  save:(manifest:string,operation:string)=>void){
  return db.transaction(()=>{
    const {entries,preview}=plan(db,action,batch,user);
    if(!preview.count || preview.token!==token || preview.after<1 || preview.count>41160)
      throw new PhotoConflict('The selection changed or exceeds the approved scope. Refresh the preview.');
    const stamp=new Date().toISOString();
    const operation=randomUUID();
    const undo=action==='undo';
    const group=undo?batch:operation;
    db.exec(`CREATE TABLE IF NOT EXISTS product_photo_holds (
      batch TEXT NOT NULL,id TEXT NOT NULL,slug TEXT NOT NULL,expected TEXT NOT NULL,recorded TEXT NOT NULL,
      stamp TEXT NOT NULL,previous_update TEXT NOT NULL,undone TEXT,PRIMARY KEY(batch,id))`);
    const record=db.prepare(`INSERT INTO product_photo_holds(batch,id,slug,expected,recorded,stamp,previous_update)
      SELECT ?,id,slug,?,?,?,updated_at FROM products WHERE id=? AND slug=? AND status='published' AND deleted_at IS NULL`);
    const hold=db.prepare("UPDATE products SET status='draft',updated_at=? WHERE id=? AND status='published' AND deleted_at IS NULL");
    const restore=db.prepare(`UPDATE products SET status='published',updated_at=?
      WHERE id=? AND status='draft' AND deleted_at IS NULL AND COALESCE(global_market_scope,'worldwide')<>'us_only' AND updated_at=(
        SELECT stamp FROM product_photo_holds WHERE batch=? AND id=products.id AND undone IS NULL)`);
    const mark=db.prepare("UPDATE product_photo_holds SET undone=? WHERE batch=? AND id=? AND undone IS NULL");
    for(const [id,slug,expected,recorded] of entries){
      const ok=undo
        ? restore.run(stamp,id,group).changes===1 && mark.run(stamp,group,id).changes===1
        : record.run(group,expected,recorded,stamp,id,slug).changes===1 && hold.run(stamp,id).changes===1;
      if(!ok) throw new PhotoConflict('Product changed during the operation.');
    }
    if(live(db)!==preview.after)throw new PhotoConflict('Publication count mismatch.');
    db.prepare(`INSERT INTO activity_logs(id,user_id,action,entity_type,entity_id,details) VALUES(?,?,?,?,?,?)`)
      .run(operation,user,undo?'photo_hold_undo':'photo_hold','photo_batch',group,
        JSON.stringify({count:preview.count,before:preview.before,after:preview.after}));
    // Second recovery record outside the database. Failure aborts the entire transaction.
    save(JSON.stringify({operation,batch:group,action,stamp,previousStatus:undo?'draft':'published',
      fields:['id','slug','expected','recorded'],entries}),operation);
    return {batch:group,count:preview.count,after:preview.after,action};
  }).immediate();
}
