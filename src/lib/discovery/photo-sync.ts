import {photoResolver} from '../supplier-photo-lookup';
import type Database from 'better-sqlite3';
import getDb from '../db';
import type {PhotoRow} from '../catalogue-photo';
import {isLinkedSupplierImage} from '../linked-supplier-images';
import {fetchRemoteImage} from '../image-intake';
import {cachePut,LOCAL_IMAGE_MODEL,localImageVector} from './provider';
import {readProductImage} from './vector-index';

// Separate from merchandising data. No product, uploaded file or remote URL is rewritten.
// Claim a bounded page, then release SQLite before doing network or decoding work.
type Job=PhotoRow & {id:string;cached:string|null;prior:string|null;retry:number};
const blocked=new Map<string,number>();
export async function indexPhotoPage(db:Database.Database,after='',limit=64){
  const cataloguePhoto=photoResolver(db);
  db.exec(`CREATE TABLE IF NOT EXISTS discovery_photo_sync(
    slug TEXT PRIMARY KEY, source TEXT NOT NULL, state TEXT NOT NULL, retry INTEGER NOT NULL
  )`);
  const rows=db.prepare(`SELECT p.id,p.slug,p.primary_image,p.gallery_images,c.inputs AS cached,
      j.source AS prior,j.retry FROM products p
    LEFT JOIN discovery_cache c ON c.subject=p.slug AND c.kind='image' AND c.provider='local' AND c.model=?
    LEFT JOIN discovery_photo_sync j ON j.slug=p.slug
    WHERE p.id>? AND p.status='published' AND p.deleted_at IS NULL AND p.primary_image<>''
    ORDER BY p.id LIMIT ?`).all(LOCAL_IMAGE_MODEL,after||-1,limit) as Job[];
  const save=db.prepare(`INSERT INTO discovery_photo_sync(slug,source,state,retry) VALUES(?,?,?,?)
    ON CONFLICT(slug) DO UPDATE SET source=excluded.source,state=excluded.state,retry=excluded.retry`);
  const current=db.prepare(`SELECT slug,primary_image,gallery_images FROM products
    WHERE id=? AND slug=? AND status='published' AND deleted_at IS NULL`);
  let indexed=0;
  for(const row of rows){
    const source=cataloguePhoto(row);
    if(source && source===row.cached)continue;
    const now=Date.now();
    if(row.prior===source && row.retry>now)continue;
    if(!source){
      save.run(row.slug,'','review',now+86400000);
      continue;
    }
    try{
      const remote=isLinkedSupplierImage(source);
      let data:Uint8Array|undefined;
      if(remote){
        const url=new URL(source);
        if(url.port||url.username||url.password)continue;
        if((blocked.get(url.host)||0)>now)continue;
        const res=await fetchRemoteImage(source,{attempts:1,timeoutMs:4500,maxRedirects:0,maxBytes:5242880});
        if(res.ok)data=res.bytes;
        else if(/403|429/.test(res.reason))blocked.set(url.host,now+1800000);
      }else{
        data=(await readProductImage(source))?.bytes;
      }
      if(!data){
        save.run(row.slug,source,'unavailable',now+21600000);
        continue;
      }
      const vector=await localImageVector(data);
      // Never serve the coarse byte histogram for an undecodable catalogue photograph.
      if(vector.length!==63)throw Error('Unusable image');
      const latest=current.get(row.id,row.slug) as PhotoRow|undefined;
      if(!latest || photoResolver(db)(latest)!==source)continue;
      const result=cachePut('image',row.slug,'local',LOCAL_IMAGE_MODEL,vector,source);
      if(!result.ok)throw Error('Cache unavailable');
      save.run(row.slug,source,'indexed',0);
      indexed++;
    }catch{
      save.run(row.slug,source,'failed',now+3600000);
    }
  }
  return {indexed,next:rows.length===limit?rows[rows.length-1].id:''};
}

// Only one loop across Next's server chunks. Each sweep also catches bulk updates
// made outside the web importer. The cursor advances past inaccessible photos.
export function startPhotoSync(){
  if(process.env.NODE_ENV!=='production'||process.env.NEXT_PHASE==='phase-production-build'||
    process.env.DB_BACKEND==='postgres'||process.env.DISABLE_PHOTO_SYNC==='1')return;
  const runtime=globalThis as typeof globalThis & {alayaPhotoLoop?:boolean};
  if(runtime.alayaPhotoLoop)return;
  runtime.alayaPhotoLoop=true;
  let cursor='';
  async function run(){
    try{
      const result=await indexPhotoPage(getDb(),cursor);
      cursor=result.next;
    }catch{cursor='';console.warn('[discovery] Photo sync deferred');}
    setTimeout(run,cursor?350:90000).unref();
  }
  setTimeout(run,20000).unref();
}
