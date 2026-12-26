import type Database from 'better-sqlite3';
import {cataloguePhoto} from './catalogue-photo';
import {mpIdFromSlug} from './mp-id';
import {supplierPhotoId} from './supplier-photo-lookup';
import {expandImageList} from './product-gallery';
import {safeOutboundUrl} from './outbound-url';

export type PhotoEvidence='exact_marketplace_evidence'|'local_asset_review'|'permitted_link_review'|'needs_exact_photo';
export type GrowthRow={
  id:string;slug:string;name:string;department:string;departmentSlug:string;brand:string;
  photo:PhotoEvidence;editorialFields:number;seoFields:number;freshPrice:boolean;recentClicks:number;historicalClicks:number;
  destinationCount:number;nextAction:string;
};
type Category={id:string;slug:string;name:string;parent_id:string|null;sort_order:number};
type Product={
  id:string;slug:string;name:string;sku:string;brand_name:string;category_id:string;subcategory_id:string;
  primary_image:string;gallery_images:unknown;availability:string;price_updated_at:string;current_price:number;currency:string;
  why_we_recommend:string;buying_advice:string;test_method:string;cons:string;seo_title:string;seo_description:string;
  india_active:number;india_affiliate_url:string;global_active:number;global_affiliate_url:string;us_affiliate_url:string;additional_retailers:unknown;
  recent_clicks:number;click_count:number;
};
type Summary={published:number;stockExcluded:number;noDestination:number;unclassified:number;eligible:number;exactEvidence:number;localReview:number;permittedReview:number;photoGaps:number;freshPrice:number;editorialFieldsPresent:number;seoFieldsPresent:number};
const text=(v:unknown)=>typeof v==='string'?v.trim():'';
const local=(v:string)=>v.startsWith('/');
const photoRank:Record<PhotoEvidence,number>={exact_marketplace_evidence:3,local_asset_review:2,permitted_link_review:1,needs_exact_photo:0};
const count=(v:unknown)=>Math.max(0,Number(v)||0);

function destinations(row:Product):number{
  const urls=new Set<string>();
  const add=(url:unknown)=>{const value=safeOutboundUrl(url);if(value)urls.add(value);};
  if(row.india_active)add(row.india_affiliate_url);
  if(row.global_active)add(row.us_affiliate_url||row.global_affiliate_url);
  let extras:unknown=row.additional_retailers;
  if(typeof extras==='string')try{extras=JSON.parse(extras);}catch{extras=[];}
  if(Array.isArray(extras))for(const e of extras){
    if(e&&typeof e==='object'&&e.active!==false&&e.active!==0)add(e.url||e.affiliate_url);
  }
  return urls.size;
}

function evidence(row:Product,ids:Set<string>):PhotoEvidence{
  const expected=mpIdFromSlug(row.slug)||mpIdFromSlug(row.sku);
  const own=cataloguePhoto({slug:row.slug,primary_image:row.primary_image,gallery_images:row.gallery_images});
  if(expected){
    if(supplierPhotoId(own)===expected||ids.has(expected))return 'exact_marketplace_evidence';
    if(local(own))return 'local_asset_review';
    return 'needs_exact_photo';
  }
  if(local(own))return 'local_asset_review';
  if(own)return 'permitted_link_review';
  return 'needs_exact_photo';
}

function hasCons(raw:unknown):boolean{
  const s=text(raw);
  if(!s)return false;
  try{const a=JSON.parse(s);return Array.isArray(a)?a.some(v=>text(v).length>=10):text(a).length>=10;}
  catch{return s.length>=10;}
}

// This is a review queue, not a product rating or a prediction of sales.
// Prefer actual outbound clicks, then direct photo evidence and field coverage.
function priority(a:GrowthRow,b:GrowthRow){
  return b.recentClicks-a.recentClicks||photoRank[b.photo]-photoRank[a.photo]||
    b.editorialFields-a.editorialFields||b.seoFields-a.seoFields||
    Number(b.freshPrice)-Number(a.freshPrice)||b.historicalClicks-a.historicalClicks||
    a.slug.localeCompare(b.slug)||a.id.localeCompare(b.id);
}
function boundedInsert(pool:GrowthRow[],row:GrowthRow,limit:number){
  if(pool.length===limit&&priority(row,pool[pool.length-1])>=0)return;
  let lo=0,hi=pool.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(priority(row,pool[mid])<0)hi=mid;else lo=mid+1;}
  pool.splice(lo,0,row);if(pool.length>limit)pool.pop();
}

/** Scan published catalogue once per view, read only. Retain at most 500
 * candidates per department, then balance the shortlist across departments.
 * No retailer network call, raw click record, price value, URL or user ID. */
export function catalogueGrowthWorklist(db:Database.Database,limit=500,now=Date.now()){
  const cap=Math.max(1,Math.min(500,Math.floor(limit)||500));
  const run=()=>{
    const categories=db.prepare('SELECT id,slug,name,parent_id,sort_order FROM categories ORDER BY sort_order,id').all() as Category[];
    const byId=new Map(categories.map(c=>[c.id,c]));
    const roots=categories.filter(c=>!c.parent_id&&c.slug!=='__parked-legacy__');
    const rootById=new Map<string,Category|undefined>();
    function department(id:string):Category|undefined{
      if(rootById.has(id))return rootById.get(id);
      const seen=new Set<string>();let current=byId.get(id);
      while(current?.parent_id){if(seen.has(current.id)){current=undefined;break;}seen.add(current.id);current=byId.get(current.parent_id);}
      if(current?.slug==='__parked-legacy__')current=undefined;
      rootById.set(id,current);return current;
    }
    const pools=new Map(roots.map(c=>[c.id,[] as GrowthRow[]]));
    const coverage=new Map(roots.map(c=>[c.id,{department:c.name,slug:c.slug,eligible:0,selected:0}]));
    const ids=new Set<string>();
    const source=db.prepare(`SELECT primary_image,gallery_images FROM products
      WHERE status='published' AND deleted_at IS NULL
      AND (primary_image LIKE 'https://img.tatacliq.com/%' OR gallery_images LIKE '%https://img.tatacliq.com/%')`);
    for(const row of (typeof source.iterate==='function'?source.iterate():source.all()) as Iterable<{primary_image:string;gallery_images:unknown}>){
      for(const url of [row.primary_image||'',...expandImageList(row.gallery_images)]){
        const id=supplierPhotoId(url);if(id)ids.add(id);
      }
    }
    const summary:Summary={published:0,stockExcluded:0,noDestination:0,unclassified:0,eligible:0,exactEvidence:0,localReview:0,permittedReview:0,photoGaps:0,freshPrice:0,editorialFieldsPresent:0,seoFieldsPresent:0};
    const statement=db.prepare(`WITH clicks AS (
      SELECT product_id,COUNT(*) AS recent_clicks FROM affiliate_clicks
      WHERE clicked_at>=? AND clicked_at<=? GROUP BY product_id
      )
      SELECT p.id,p.slug,p.name,p.sku,p.category_id,p.subcategory_id,b.name AS brand_name,
      p.primary_image,p.gallery_images,p.availability,p.price_updated_at,p.current_price,p.currency,
      p.why_we_recommend,p.buying_advice,p.test_method,p.cons,p.seo_title,p.seo_description,
      p.india_active,p.india_affiliate_url,p.global_active,p.global_affiliate_url,p.us_affiliate_url,p.additional_retailers,
      COALESCE(clicks.recent_clicks,0) AS recent_clicks,p.click_count
      FROM products p LEFT JOIN brands b ON b.id=p.brand_id LEFT JOIN clicks ON clicks.product_id=p.id
      WHERE p.status='published' AND p.deleted_at IS NULL`);
    const limitStamp=(t:number)=>new Date(t).toISOString().slice(0,19).replace('T',' ');
    const from=limitStamp(now-30*86400000),until=limitStamp(now);
    for(const p of (typeof statement.iterate==='function'?statement.iterate(from,until):statement.all(from,until)) as Iterable<Product>){
      summary.published++;
      if(p.availability==='out_of_stock'){summary.stockExcluded++;continue;}
      const destinationCount=destinations(p);if(!destinationCount){summary.noDestination++;continue;}
      const root=department(p.category_id||p.subcategory_id);if(!root||!pools.has(root.id)){summary.unclassified++;continue;}
      summary.eligible++;coverage.get(root.id)!.eligible++;
      const photo=evidence(p,ids);
      if(photo==='exact_marketplace_evidence')summary.exactEvidence++;
      else if(photo==='local_asset_review')summary.localReview++;
      else if(photo==='permitted_link_review')summary.permittedReview++;
      else summary.photoGaps++;
      const editorialFields=[text(p.why_we_recommend).length>=40,text(p.buying_advice).length>=40,text(p.test_method).length>=20,hasCons(p.cons)].filter(Boolean).length;
      const seoFields=[text(p.seo_title).length>=10,text(p.seo_description).length>=40].filter(Boolean).length;
      if(editorialFields===4)summary.editorialFieldsPresent++;
      if(seoFields===2)summary.seoFieldsPresent++;
      const stamp=Date.parse(text(p.price_updated_at).replace(' ','T')+(/^[0-9-]+[T ][0-9:.]+$/.test(text(p.price_updated_at))?'Z':''));
      const freshPrice=Number(p.current_price)>0&&['INR','USD'].includes(text(p.currency).toUpperCase())&&Number.isFinite(stamp)&&stamp<=now&&stamp>=now-86400000;
      if(freshPrice)summary.freshPrice++;
      const nextAction=photo==='needs_exact_photo'?'Obtain matching supplier photo':photo!=='exact_marketplace_evidence'?'Verify photo depicts exact product':
        editorialFields<4?'Research original buying advice and limitations':seoFields<2?'Write accurate title and description':
        !freshPrice?'Verify retailer price and availability':'Review editorial claims and retailer destination';
      boundedInsert(pools.get(root.id)!,{id:p.id,slug:p.slug,name:p.name,department:root.name,departmentSlug:root.slug,brand:p.brand_name||'',photo,editorialFields,seoFields,freshPrice,recentClicks:count(p.recent_clicks),historicalClicks:count(p.click_count),destinationCount,nextAction},cap);
    }
    const rows:GrowthRow[]=[];
    // First prioritize proven interest across departments (up to 10% of the
    // queue). The rest is round-robin, not 500 fashion items by default.
    const clicked=[...pools.values()].flat().filter(p=>p.recentClicks>0).sort(priority).slice(0,Math.ceil(cap/10));
    const seen=new Set<string>();
    function select(row:GrowthRow){if(seen.has(row.id)||rows.length>=cap)return;seen.add(row.id);rows.push(row);const root=roots.find(x=>x.slug===row.departmentSlug);if(root)coverage.get(root.id)!.selected++;}
    clicked.forEach(select);
    for(let offset=0;offset<cap&&rows.length<cap;offset++){
      let found=false;
      for(const root of roots){const row=pools.get(root.id)?.[offset];if(row){found=true;select(row);}}
      if(!found)break;
    }
    return {summary,departments:[...coverage.values()],rows,limit:cap};
  };
  return db.transaction(run)();
}

const csvCell=(value:unknown)=>{
  const s=String(value??'');
  return '"'+(/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(s)?"'"+s:s).replace(/"/g,'""')+'"';
};
export function growthWorklistCsv(rows:GrowthRow[]){
  const header=['priority','product_id','slug','product_name','department','brand','photo_evidence','editorial_fields_present_of_4','seo_fields_present_of_2','price_checked_last_24h','retailer_destinations_configured','outbound_clicks_30d','next_action'];
  const body=rows.map((r,i)=>[i+1,r.id,r.slug,r.name,r.department,r.brand,r.photo,r.editorialFields,r.seoFields,r.freshPrice?'yes':'no',r.destinationCount,r.recentClicks,r.nextAction].map(csvCell).join(','));
  return '\uFEFF'+header.join(',')+'\r\n'+body.join('\r\n')+(body.length?'\r\n':'');
}
