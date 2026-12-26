import type Database from 'better-sqlite3';
import {cataloguePhoto, type PhotoRow} from './catalogue-photo';
import {getCatalogueRevision} from './catalogue-revision';
import {mpIdFromSlug} from './mp-id';
import {expandImageList} from './product-gallery';
import {isPermittedSupplierImageLink} from './linked-supplier-images';

// The feed sometimes puts a sibling's photograph in the wrong row. Reuse
// only published supplier URLs that identify the requested item in the
// filename. Never construct a URL, transfer a local upload or edit a listing.
const entries=new WeakMap<Database.Database,{revision:number|null;expires:number;urls:Map<string,string>}>();
const prefix='https://img.tatacliq.com/';
function supplierId(url:string){
  if(!url.startsWith(prefix)||url.length>2048||/[?#\\\s]/.test(url))return;
  const match=/\/MP(\d{6,})_[a-zA-Z0-9_-]+\.(?:jpe?g|webp|png)$/i.exec(url);
  if(match && isPermittedSupplierImageLink(url))return match[1];
}
function build(db:Database.Database){
  const urls=new Map<string,string>();
  const rows=db.prepare(`SELECT primary_image,gallery_images FROM products
    WHERE status='published' AND deleted_at IS NULL AND primary_image LIKE 'https://img.tatacliq.com/%'
    ORDER BY id`);
  for(const row of rows.iterate() as Iterable<PhotoRow>){
    for(const url of [row.primary_image,...expandImageList(row.gallery_images)]){
      const id=supplierId(url);
      if(id&&!urls.has(id))urls.set(id,url);
    }
  }
  return urls;
}

// One revision check per batch, even for a 50k-row index.
export function photoResolver(db:Database.Database){
  let lookup:Map<string,string>|undefined;
  return (row:PhotoRow)=>{
    const own=cataloguePhoto(row);
    if(own)return own;
    const id=mpIdFromSlug(row.slug);
    if(!id||!supplierId(row.primary_image||''))return '';
    if(!lookup){
      const revision=getCatalogueRevision(db);
      const old=entries.get(db);
      if(old&&old.revision===revision&&old.expires>Date.now())lookup=old.urls;
      else{
        try{
          lookup=build(db);
          entries.set(db,{revision,expires:Date.now()+300000,urls:lookup});
        }catch{lookup=new Map();}
      }
    }
    return lookup.get(id)||'';
  };
}
