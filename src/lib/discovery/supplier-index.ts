import {photoResolver} from '../supplier-photo-lookup';
import type Database from 'better-sqlite3';
import type {PhotoRow} from '../catalogue-photo';
import {isPermittedSupplierImageLink} from '../linked-supplier-images';
import {cachePut, LOCAL_IMAGE_MODEL} from './provider';
import {invalidateImageIndex} from './vector-index';
import {IMAGE_DESCRIPTOR_DIM} from './image-descriptor';

type Row = PhotoRow & {id:string; cached:string|null; failed:string|null; retry:number};
type Submission = {slug:string; source:string; vector:number[]|null};
const batchSize=64;
function allowed(source:string){
  if(!source.startsWith('https://')||!isPermittedSupplierImageLink(source)||source.length>2048)return false;
  const url=new URL(source);
  return !url.username&&!url.password&&!url.port;
}
export function validSubmission(value:unknown):value is Submission{
  if(!value||typeof value!=='object')return false;
  const {slug,source,vector}=value as Submission;
  return typeof slug==='string'&&slug.length>0&&slug.length<=512&&typeof source==='string'&&allowed(source)&&
    (vector===null||(Array.isArray(vector)&&vector.length===IMAGE_DESCRIPTOR_DIM&&
    vector.every(n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=2)&&vector.some(n=>n!==0)));
}

// The scheduled runner sees published, identifier-checked image URLs only.
// No remote photo bytes or shopper queries enter this endpoint.
export function supplierSlice(db:Database.Database, after:string, results:Submission[]){
  const cataloguePhoto=photoResolver(db);
  db.exec('CREATE TABLE IF NOT EXISTS discovery_supplier_retry(slug TEXT PRIMARY KEY,source TEXT NOT NULL,retry INTEGER NOT NULL)');
  const current=db.prepare("SELECT slug,primary_image,gallery_images FROM products WHERE slug=? AND status='published' AND deleted_at IS NULL");
  const fail=db.prepare('INSERT OR REPLACE INTO discovery_supplier_retry(slug,source,retry) VALUES(?,?,?)');
  const clear=db.prepare('DELETE FROM discovery_supplier_retry WHERE slug=?');
  let saved=0;
  db.transaction(()=>{
    for(const entry of results){
      const {slug,source,vector}=entry;
      if(!validSubmission(entry))continue;
      const row=current.get(slug) as PhotoRow|undefined;
      if(!row||cataloguePhoto(row)!==source)continue; // changed or archived during fetch
      if(!vector){fail.run(slug,source,Date.now()+6*3600000);continue;}
      if(!cachePut('image',slug,'local',LOCAL_IMAGE_MODEL,vector,source).ok)throw Error('Descriptor storage unavailable');
      clear.run(slug); saved++;
    }
  })();
  if(saved)invalidateImageIndex();
  const pending:{slug:string;source:string}[]=[];
  const page=db.prepare(`SELECT p.id,p.slug,p.primary_image,p.gallery_images,c.inputs AS cached,r.source AS failed,r.retry
    FROM products p LEFT JOIN discovery_cache c ON c.subject=p.slug AND c.kind='image' AND c.provider='local' AND c.model=?
    LEFT JOIN discovery_supplier_retry r ON r.slug=p.slug
    WHERE p.status='published' AND p.deleted_at IS NULL AND p.id>? AND p.primary_image<>''
    ORDER BY p.id LIMIT 1000`);
  let next=after;
  for(const row of page.iterate(LOCAL_IMAGE_MODEL,after||-1) as Iterable<Row>){
    next=String(row.id);
    const source=cataloguePhoto(row);
    if(source===row.cached||!allowed(source)||row.slug.length>512)continue;
    if(source===row.failed&&row.retry>Date.now())continue;
    pending.push({source,slug:row.slug});
    if(pending.length>=batchSize)break;
  }
  return {saved,pending,next:next===after?'':next,model:LOCAL_IMAGE_MODEL};
}
