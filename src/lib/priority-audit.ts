import type Database from 'better-sqlite3';
import {cataloguePhoto} from './catalogue-photo';
import {mpIdFromSlug,mpIdFromUrl,imageMatchesSlug} from './mp-id';
import {shoppingMarkets} from './shopping-markets';

type Links = {global_market_scope?:string;global_store_label:string;global_active:number;india_active:number;global_affiliate_url:string;us_affiliate_url:string;india_affiliate_url:string};
export function activeMarkets(p:Links){
  const markets=shoppingMarkets(p);
  return [markets&1?'IN':'',markets&2?(p.global_market_scope==='us_only'?'US only':'Global'):''].filter(Boolean);
}
type Row=Links & {id:string;name:string;slug:string;primary_image:string;gallery_images:string;
  current_price:number;currency:string;price_updated_at:string;availability:string;click_count:number;view_count:number;
  sync_status:string;checked_at:string;sku:string};
function recent(stamp:string,now:number){
  const value=(stamp||'').trim().replace(' ','T');
  const time=Date.parse(/(?:Z|[+-]\d\d:\d\d)$/i.test(value)?value:value+'Z');
  return time<=now && time>=now-86400000;
}
export function priorityAudit(db:Database.Database,now=Date.now()){
  const products=db.prepare(`WITH ranked AS (
    SELECT id,name,slug,sku,primary_image,gallery_images,current_price,currency,price_updated_at,
      availability,click_count,view_count,global_store_label,global_market_scope,global_active,india_active,global_affiliate_url,india_affiliate_url,us_affiliate_url
    FROM products WHERE status='published' AND deleted_at IS NULL
    ORDER BY COALESCE(click_count,0) DESC,COALESCE(view_count,0) DESC,is_editors_pick DESC,is_featured DESC,id LIMIT 500
  ) SELECT r.*,
    (SELECT m.last_result FROM product_market_sync m WHERE m.product_id=r.id ORDER BY m.checked_at DESC,m.source LIMIT 1) AS sync_status,
    (SELECT MAX(m.checked_at) FROM product_market_sync m WHERE m.product_id=r.id) AS checked_at
    FROM ranked r ORDER BY COALESCE(r.click_count,0) DESC,COALESCE(r.view_count,0) DESC,r.id`).all() as Row[];
  const totals:Record<string,number>={};
  const items=products.map(p=>{
    const flags:string[]=[];
    const markets=activeMarkets(p);
    const photo=cataloguePhoto(p);
    if(!imageMatchesSlug(p.primary_image,p.slug))flags.push('Photo conflict');
    if(!photo)flags.push('Missing photo');
    else if(!mpIdFromSlug(p.slug)||mpIdFromSlug(p.slug)!==mpIdFromUrl(photo))flags.push('Check photo identity');
    if(!markets.length)flags.push('No usable destination');
    if(p.sync_status==='failed'||p.sync_status==='unavailable')flags.push('Supplier check failed');
    if(p.availability==='out_of_stock')flags.push('Out of stock');
    else if(p.availability!=='in_stock'||p.sync_status!=='ok'||!recent(p.checked_at,now))flags.push('Confirm stock');
    if(!(p.current_price>0)||!['INR','USD'].includes(p.currency)||!recent(p.price_updated_at,now))flags.push('Refresh price');
    if(!p.sku?.trim())flags.push('Check variant');
    for(const f of flags)totals[f]=(totals[f]||0)+1;
    return {id:p.id,name:p.name,slug:p.slug,clicks:p.click_count,views:p.view_count,markets,flags};
  });
  const queries=db.prepare(`SELECT LOWER(TRIM(query)) AS term, COUNT(*) AS attempts,
    SUM(CASE WHEN results_count=0 THEN 1 ELSE 0 END) AS misses
    FROM search_logs WHERE created_at>=datetime('now','-30 days')
    AND query NOT LIKE '%[redacted]%' AND TRIM(query)<>''
    GROUP BY LOWER(TRIM(query)) ORDER BY COUNT(*) DESC,LOWER(TRIM(query)) LIMIT 300`).all() as {term:string;attempts:number;misses:number}[];
  const history={terms:queries.length,attempts:queries.reduce((n,r)=>n+Number(r.attempts),0),
    misses:queries.reduce((n,r)=>n+Number(r.misses),0)};
  return {items,totals,history,queries};
}
