import {safeOutboundUrl} from './outbound-url';

export type ShoppingLinks={
  india_active?:number|boolean; global_active?:number|boolean;
  india_affiliate_url?:string|null; us_affiliate_url?:string|null; global_affiliate_url?:string|null;
  global_store_label?:string|null;global_market_scope?:string|null;
};
// Bit 1 represents India, bit 2 the global storefront. Some local retailers
// occupy the second button in the admin and still only ship within India.
export function shoppingMarkets(row:ShoppingLinks){
  if(row.global_market_scope==='us_only')return row.global_active&&safeOutboundUrl(row.global_affiliate_url)?2:0;
  let markets=row.india_active && safeOutboundUrl(row.india_affiliate_url)?1:0;
  if(row.global_active && (safeOutboundUrl(row.us_affiliate_url)||safeOutboundUrl(row.global_affiliate_url))){
    markets|=/^(ajio|tata\s*cliq)$/i.test((row.global_store_label||'').trim())?1:2;
  }
  return markets;
}
