import type Database from 'better-sqlite3';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {getCatalogueRevision} from './catalogue-revision';
import {parseImportCsv} from './product-import';
import {buildIdentityMaps,insertProduct,resolveTaxonomyPlacement} from './import-apply';
import {validateCjUsMedia} from './cj-us-market-media';
import {validateCjUsProof} from './cj-us-market-proof';
import {validateProductPublish} from './product-write-validation';
import {MARKET_SCOPE_PUBLICATION_BLOCK} from './global-market-scope';
export const CJ_US_LIMIT=10;
export const CJ_US_CONFIRM='PUBLISH REVIEWED US-ONLY PRODUCTS';
export class CjUsPublishConflict extends Error {}
const assert:(ok:unknown,message:string)=>asserts ok=(ok,message)=>{if(!ok)throw new CjUsPublishConflict(message);};
function inputRows(csv:string){
 assert(typeof csv==='string'&&Buffer.byteLength(csv,'utf8')<=160*1024,'Submit a small source-proof CSV.');
 const parsed=parseImportCsv(csv,{allowSupplierImageLinks:false});
 assert(parsed.rows.length>=1&&parsed.rows.length<=CJ_US_LIMIT,'Select 1–10 verified new CJ products.');
 const keys=new Set<string>();
 for(const row of parsed.rows){
  assert(!row.errors.length,`Row ${row.line}: ${row.errors.join('; ')}`);
  assert(row.global_market_scope==='us_only'&&row.status==='draft'&&row.statusSupplied&&row.global_market_evidence&&row.slug&&row.sku,'Every row requires explicit US-only draft status, exact slug/SKU and private source proof.');
  assert(!keys.has(row.sku)&&!keys.has(row.slug),'Duplicate source SKU or slug.');keys.add(row.sku);keys.add(row.slug);
 }
 return parsed.rows;
}
function execute(db:Database.Database,csv:string,user:string,now:number){
 const rows=inputRows(csv),maps=buildIdentityMaps(db),result=[];
 for(const row of rows){
  const placement=resolveTaxonomyPlacement(db,row.department,row.category,row.subcategory);
  assert(placement.categoryId&&!placement.warnings?.length,'Use exact existing catalogue taxonomy; no automatic placement.');
  const mediaProof=validateCjUsProof(row.global_market_evidence,{...row},now);
  assert(mediaProof.proof,`Row ${row.line}: ${mediaProof.errors.join('; ')}`);
  const errors=validateCjUsMedia(db,{...row},user,now);
  assert(!errors.length,`Row ${row.line}: ${errors.join('; ')}`);
  const inserted=insertProduct(db,row,user,maps,undefined,now);
  assert(inserted.ok&&!inserted.updated&&inserted.productId&&inserted.slug===row.slug,`Row ${row.line}: ${inserted.error||'not an exact new listing'}`);
  const saved=db.prepare('SELECT p.*,b.name AS brand FROM products p LEFT JOIN brands b ON p.brand_id=b.id WHERE p.id=?').get(inserted.productId) as Record<string,unknown>;
  assert(saved?.status==='draft'&&saved.global_market_scope==='us_only'&&saved.sku===row.sku,'Unexpected staged row.');
  const checked=validateCjUsMedia(db,{...saved,global_market_evidence:row.global_market_evidence},user,now);
  assert(!checked.length,`Row ${row.line}: ${checked.join('; ')}`);
  // The dedicated source/byte gates above replace only the generic-route block;
  // every other commercial, editorial and claim requirement remains mandatory.
  const required=validateProductPublish(saved,null).filter(error=>error!==MARKET_SCOPE_PUBLICATION_BLOCK);
  assert(!required.length,`Row ${row.line}: ${required.join('; ')}`);
  const observed=mediaProof.proof.provider_modified_at;
  const changed=db.prepare("UPDATE products SET status='published',availability='in_stock',price_updated_at=?,published_at=?,updated_at=? WHERE id=? AND status='draft' AND global_market_scope='us_only' AND deleted_at IS NULL").run(observed,new Date(now).toISOString(),new Date(now).toISOString(),inserted.productId);
  assert(changed.changes===1,'Scoped publication changed unexpectedly.');
  result.push({product_id:inserted.productId,sku:row.sku,slug:row.slug,name:row.name,market:'US only',merchant:row.global_store_label,category:row.category,subcategory:row.subcategory,brand:row.brand,source_price_usd:row.current_price,image:row.primary_image,source_observed_at:observed,source_retrieved_at:mediaProof.proof.source_retrieved_at,program_observed_at:mediaProof.proof.program_observed_at});
 }
 return result;
}
const token=(secret:string,user:string,revision:number,csv:string)=>createHmac('sha256',secret).update(JSON.stringify(['cj-us-publish-v1',user,revision,csv])).digest('hex');
export function previewCjUsPublish(db:Database.Database,csv:string,user:string,secret:string,now=Date.now()){
 const rev=getCatalogueRevision(db);assert(typeof rev==='number','Catalogue revision unavailable.');
 const rollback={};
 let products:ReturnType<typeof execute>|undefined;
 try{db.transaction(()=>{products=execute(db,csv,user,now);throw rollback;}).immediate();}
 catch(e){if(e!==rollback)throw e;}
 assert(products&&getCatalogueRevision(db)===rev,'Preview rollback could not be verified.');
 return {revision:rev,token:token(secret,user,rev,csv),products:products.map(({product_id: _id,...p})=>p)};
}
export function applyCjUsPublish(db:Database.Database,csv:string,user:string,secret:string,revision:number,supplied:string,writeRecovery:(manifest:string,batch:string)=>void,now=Date.now()){
 return db.transaction(()=>{
  assert(getCatalogueRevision(db)===revision,'Catalogue changed; preview again.');
  const expected=token(secret,user,revision,csv);
  assert(/^[a-f0-9]{64}$/.test(supplied)&&timingSafeEqual(Buffer.from(supplied,'hex'),Buffer.from(expected,'hex')),'Reviewed preview token does not match.');
  const products=execute(db,csv,user,now);
  const batch=expected.slice(0,32);
  const manifest=JSON.stringify({version:1,batch,revision,products,applied_at:new Date(now).toISOString()},null,2);
  writeRecovery(manifest,batch);
  return {batch,products};
 }).immediate();
}
