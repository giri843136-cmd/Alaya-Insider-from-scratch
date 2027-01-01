import type Database from 'better-sqlite3';
import {regionalCatalogueSql} from './global-market-scope';
import {shoppingMarkets,type ShoppingLinks} from './shopping-markets';

// Return slugs only. Both observations must belong to the same supplier
// ledger and the latest synced offer must agree with the product.
export function recentDrops(db:Database.Database,slugs:string[],store:'in'|'us',now=Date.now(),country?:string|null){
  if(!slugs.length)return [];
  const rows=db.prepare(`SELECT p.slug,p.india_active,p.global_active,p.india_affiliate_url,
    p.us_affiliate_url,p.global_affiliate_url,p.global_store_label,p.global_market_scope,m.checked_at,m.changed_at
    FROM products p JOIN product_market_sync m ON m.product_id=p.id
    WHERE p.slug IN (${slugs.map(()=>'?').join(',')}) AND p.status='published' AND p.deleted_at IS NULL${regionalCatalogueSql(country)}
    AND p.availability='in_stock' AND m.last_availability='in_stock' AND m.last_result='ok'
    AND m.currency=? AND p.currency=m.currency AND p.current_price=m.last_price
    AND m.previous_price>m.last_price AND m.last_price>0`).all(...slugs,store==='in'?'INR':'USD') as
      Array<ShoppingLinks & {slug:string;checked_at:string;changed_at:string}>;
  return [...new Set(rows.filter(r=>{
    const checked=Date.parse(r.checked_at),changed=Date.parse(r.changed_at);
    return checked<=now && checked>=now-86400000 && changed<=checked && changed>=now-7*86400000 &&
      (shoppingMarkets(r)&(store==='in'?1:2));
  }).map(r=>r.slug))];
}
