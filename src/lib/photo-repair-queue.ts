import type Database from 'better-sqlite3';
import { mpIdFromSlug, mpIdFromUrl } from './mp-id';
import { isCatalogueImage, cataloguePhoto } from './catalogue-photo';
import { expandImageList } from './product-gallery';
import { supplierPhotoId } from './supplier-photo-lookup';

export type PhotoRepairStatus = 'exact_primary' | 'local_primary' | 'own_gallery' |
  'catalogue_evidence' | 'local_gallery' | 'needs_supplier_photo';
export type PhotoRepairFilter = 'all' | 'needs_supplier_photo' | 'existing_evidence' | 'gallery_conflict';
type Row = {id:string; name:string; slug:string; primary_image:string|null; gallery_images:unknown};
type Evidence = {url:string; sourceSlug:string};
export type PhotoRepairRow = {
  id:string; name:string; slug:string; expectedId:string; primaryId:string;
  galleryConflictIds:string[]; status:PhotoRepairStatus; evidence:Evidence|null;
};
export const PHOTO_REPAIR_FILTERS: PhotoRepairFilter[] = ['all','needs_supplier_photo','existing_evidence','gallery_conflict'];
const local = (url:string, id:string) => url.startsWith('/') && isCatalogueImage(url) &&
  (!mpIdFromUrl(url) || mpIdFromUrl(url)===id);
const published = "status='published' AND deleted_at IS NULL";

// Count and export every live marketplace listing, not just a sample. Only
// *existing* permitted supplier filenames qualify as cross-row evidence.
// Local assets are retained but not claimed to be independently ID-verified.
export function photoRepairQueue(db:Database.Database, options:{filter:PhotoRepairFilter; page:number; pageSize:number; exportAll?:boolean; onUnresolvedConflict?:(id:string,slug:string,expected:string,recorded:string)=>void}){
  const read = () => {
    const evidence = new Map<string,Evidence>();
    const sources = db.prepare(`SELECT slug,primary_image,gallery_images FROM products
      WHERE ${published} AND (primary_image LIKE 'https://img.tatacliq.com/%'
        OR gallery_images LIKE '%https://img.tatacliq.com/%') ORDER BY id`);
    const sourceRows = (typeof sources.iterate==='function' ? sources.iterate() : sources.all()) as Iterable<Row>;
    for(const row of sourceRows){
      for(const url of [row.primary_image || '', ...expandImageList(row.gallery_images)]){
        const id=supplierPhotoId(url);
        if(id&&!evidence.has(id)) evidence.set(id,{url,sourceSlug:row.slug});
      }
    }
    const summary={marketplace:0, exact_primary:0, local_primary:0, own_gallery:0,
      catalogue_evidence:0, local_gallery:0, needs_supplier_photo:0,
      primary_conflicts:0,gallery_conflicts:0,issues:0};
    const items:PhotoRepairRow[]=[];
    let matched=0;
    const start=(options.page-1)*options.pageSize;
    const query=db.prepare(`SELECT id,name,slug,primary_image,gallery_images FROM products
      WHERE ${published} AND (LOWER(slug) LIKE '%-mp%' OR LOWER(slug) LIKE 'mp%') ORDER BY click_count DESC,id`);
    const rows=(typeof query.iterate==='function'?query.iterate():query.all()) as Iterable<Row>;
    for(const row of rows){
      const expected=mpIdFromSlug(row.slug);
      if(!expected)continue;
      summary.marketplace++;
      const primary=row.primary_image||'';
      const primaryId=mpIdFromUrl(primary)||'';
      const gallery=expandImageList(row.gallery_images);
      const galleryConflicts=[...new Set(gallery.map(mpIdFromUrl).filter((id):id is string=>!!id&&id!==expected))];
      const primaryConflict=!!primaryId&&primaryId!==expected;
      const ownExact=gallery.find(url=>supplierPhotoId(url)===expected);
      const cross=evidence.get(expected);
      let status:PhotoRepairStatus;
      let candidate:Evidence|null=null;
      if(supplierPhotoId(primary)===expected)status='exact_primary';
      else if(local(primary,expected))status='local_primary';
      else if(ownExact){status='own_gallery';candidate={url:ownExact,sourceSlug:row.slug};}
      else if(gallery.some(url=>local(url,expected)))status='local_gallery';
      else if(cross){status='catalogue_evidence';candidate=cross;}
      else status='needs_supplier_photo';
      if (status==='needs_supplier_photo' && primaryConflict && options.onUnresolvedConflict && !cataloguePhoto({...row,primary_image:primary})) {
        options.onUnresolvedConflict(row.id,row.slug,expected,primaryId);
      }
      summary[status]++;
      if(primaryConflict)summary.primary_conflicts++;
      if(galleryConflicts.length)summary.gallery_conflicts++;
      const issue=primaryConflict||galleryConflicts.length>0||!['exact_primary','local_primary'].includes(status);
      if(!issue)continue;
      summary.issues++;
      if(options.filter==='needs_supplier_photo'&&status!==options.filter)continue;
      if(options.filter==='existing_evidence'&&!['own_gallery','catalogue_evidence'].includes(status))continue;
      if(options.filter==='gallery_conflict'&&!galleryConflicts.length)continue;
      const index=matched++;
      if(options.exportAll||(index>=start&&index<start+options.pageSize))items.push({
        id:row.id,name:row.name,slug:row.slug,expectedId:'MP'+expected,
        primaryId:primaryId?'MP'+primaryId:'',galleryConflictIds:galleryConflicts.map(id=>'MP'+id),
        status,evidence:candidate,
      });
    }
    return {summary,items,matched,page:options.page,pageSize:options.pageSize};
  };
  return db.transaction(read)();
}

// Spreadsheet formula injection protection applies to EVERY text cell,
// including names and slugs originating in feeds. No affiliate URLs or
// visitor records, and no guessed supplier URLs are ever exported.
function csvCell(value:string){
  const text=/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(value)?"'"+value:value;
  return '"'+text.replace(/"/g,'""')+'"';
}
export function photoRepairCsv(rows:PhotoRepairRow[]){
  const header=['product_id','product_name','slug','expected_mp_id','primary_mp_id','conflicting_gallery_ids','status','candidate_supplier_url','source_listing_slug'];
  const lines=rows.map(r=>[r.id,r.name,r.slug,r.expectedId,r.primaryId,r.galleryConflictIds.join('|'),r.status,r.evidence?.url||'',r.evidence?.sourceSlug||''].map(csvCell).join(','));
  return '\uFEFF'+header.join(',')+'\r\n'+lines.join('\r\n')+(lines.length?'\r\n':'');
}
