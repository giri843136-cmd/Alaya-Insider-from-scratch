import type Database from 'better-sqlite3';
import {cataloguePhoto, isCatalogueImage, type PhotoRow} from './catalogue-photo';
import {getCatalogueRevision} from './catalogue-revision';
import {imageMatchesSlug, mpIdFromSlug, mpIdFromUrl} from './mp-id';
import {expandImageList} from './product-gallery';
import {isPermittedSupplierImageLink} from './linked-supplier-images';

// Keep row references only. Resolve against the live, published source every
// time so a withdrawal takes effect even before a catalogue revision bump.
type Lookup={revision:number|null;expires:number;refs:Map<string,number>};
const runtime=globalThis as typeof globalThis & {alayaPhotoRefs?:WeakMap<Database.Database,Lookup>};
const entries=runtime.alayaPhotoRefs??=new WeakMap();
const prefix='https://img.tatacliq.com/';
export function supplierPhotoId(url:string|null|undefined){
  if(!url || !url.startsWith(prefix)||!isPermittedSupplierImageLink(url)||url.length>2048||/[?#\\\s]/.test(url))return;
  const id=/\/MP(\d{6,})_[a-zA-Z0-9_-]+\.(?:jpe?g|webp|png)$/i.exec(url)?.[1];
  return id&&mpIdFromUrl(url)===id?id:undefined;
}

function build(db:Database.Database){
  const refs=new Map<string,number>();
  const rows=db.prepare(`SELECT rowid AS ref,primary_image,gallery_images FROM products
    WHERE status='published' AND deleted_at IS NULL
      AND (primary_image LIKE 'https://img.tatacliq.com/%' OR gallery_images LIKE '%https://img.tatacliq.com/%')`);
  const add=(url:string,ref:number)=>{
    const id=supplierPhotoId(url);
    // Copy the short key. A sliced match can retain the full source string.
    if(id&&!refs.has(id))refs.set(Buffer.from(id).toString(),ref);
  };
  for(const row of rows.iterate() as Iterable<PhotoRow & {ref:number}>){
    add(row.primary_image,row.ref);
    if(row.gallery_images&&row.gallery_images!=='[]'){
      for(const url of expandImageList(row.gallery_images))add(url,row.ref);
    }
  }
  return refs;
}

function openLookup(db:Database.Database){
  const revision=getCatalogueRevision(db);
  let entry=entries.get(db);
  if(!entry||entry.revision!==revision||entry.expires<=Date.now()){
    entry={revision,expires:Date.now()+300000,refs:build(db)};
    entries.set(db,entry);
  }
  const refs=entry.refs;
  const source=db.prepare(`SELECT primary_image,gallery_images FROM products
    WHERE rowid=? AND status='published' AND deleted_at IS NULL`);
  return (id:string)=>{
    const ref=refs.get(id);
    if(ref===undefined)return '';
    const row=source.get(ref) as PhotoRow|undefined;
    if(!row)return '';
    const matches=(url:string)=>supplierPhotoId(url)===id;
    return matches(row.primary_image)?row.primary_image:expandImageList(row.gallery_images).find(matches)||'';
  };
}

// Never construct a URL, transfer local uploads or edit a listing.
export function photoResolver(db:Database.Database){
  let lookup:ReturnType<typeof openLookup>|undefined;
  return (row:PhotoRow)=>{
    const own=cataloguePhoto(row);
    if(own)return own;
    const id=mpIdFromSlug(row.slug);
    if(!id)return '';
    try{
      lookup??=openLookup(db);
      return lookup(id);
    }catch{
      lookup=()=>'';
      return '';
    }
  };
}


// Preserve safe local editorial and permitted supplier assets; resolve
// conflicting or unrenderable legacy URLs before they reach shoppers.
export function listingPhoto(db: Database.Database) {
  const resolve = photoResolver(db);
  return <T extends Record<string, unknown>>(row: T): T => {
    if (!row?.slug || (isCatalogueImage(row.primary_image) && imageMatchesSlug(row.primary_image, String(row.slug)))) return row;
    return { ...row, primary_image: resolve({
      slug: String(row.slug), primary_image: String(row.primary_image || ''),
      gallery_images: row.gallery_images,
    }), image_alt: row.name || '' };
  };
}
