import type Database from 'better-sqlite3';
import {createHash} from 'node:crypto';
import {openServedMedia} from './media-serve';
import {cjUsImageBasename,validateCjUsProof} from './cj-us-market-proof';
/** Verify staged original bytes, never make a network request to a merchant or tracking URL. */
export function validateCjUsMedia(db:Database.Database,row:Record<string,unknown>,userId:string,now=Date.now()):string[]{
 const checked=validateCjUsProof(row.global_market_evidence,row,now);
 if(!checked.proof)return checked.errors;
 const p=checked.proof;
 const media=db.prepare('SELECT id,filename,original_name,mime_type,file_size,url,source,uploaded_by FROM media WHERE id=?').get(p.media_id) as {id:string;filename:string;original_name:string;mime_type:string;file_size:number;url:string;source:string;uploaded_by:string}|undefined;
 if(!media||media.source!=='supplier-permissioned'||media.uploaded_by!==userId||!media.uploaded_by||
   !/^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(media.filename)||media.url!=='/api/uploads/'+media.filename||
   row.primary_image!==media.url||row.image_source!=='supplier-permissioned'||media.original_name!==cjUsImageBasename(p.image_url)||
   !Number.isSafeInteger(media.file_size)||media.file_size<=0||media.file_size>5*1024*1024||
   (row.thumbnail&&row.thumbnail!==media.url))return ['Exact local supplier-permissioned original, upload owner and media filename are required.'];
 let gallery=row.gallery_images;
 if(typeof gallery==='string'){try{gallery=JSON.parse(gallery);}catch{return ['Invalid supplementary image list.'];}}
 if(gallery!=null&&(!Array.isArray(gallery)||gallery.some(x=>x!==media.url)))return ['Unproven additional product images are not permitted.'];
 const served=openServedMedia(media.filename);
 if(!served.ok||!['image/jpeg','image/png','image/webp'].includes(served.mime)||served.mime!==media.mime_type||
 served.buffer.length!==media.file_size||createHash('sha256').update(served.buffer).digest('hex')!==p.original_sha256)return ['Staged original media bytes do not match the source proof.'];
 return [];
}
