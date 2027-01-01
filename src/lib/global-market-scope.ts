import {safeOutboundUrl} from './outbound-url';
/** Explicit merchant fulfilment market; never derive from currency or generic 'us' storefront. */
export type GlobalMarketScope='worldwide'|'us_only';
export const MARKET_SCOPE_PUBLICATION_BLOCK='US-only merchant listings cannot be published by the generic editor or importer; use the dedicated verified source review.';
export function globalMarketScope(value:unknown):GlobalMarketScope|null{
  if(value===undefined||value===null||value==='')return 'worldwide';
  return value==='worldwide'||value==='us_only'?value:null;
}
type ScopeRow=Record<string,unknown>;
const active=(v:unknown)=>v===true||v===1;
const disabled=(v:unknown)=>v===false||v===0;
const present=(v:unknown)=>typeof v==='string'&&v.trim().length>0;
export function globalScopeErrors(row:ScopeRow):string[]{
  const scope=globalMarketScope(row.global_market_scope);
  if(!scope)return ['Global market scope must be worldwide or us_only.'];
  if(scope!=='us_only')return typeof row.sku==='string'&&/^CJ-7889430-/i.test(row.sku)?['Reviewed CJ programme SKU requires explicit US-only market scope.']:[];
  const errors:string[]=[];
  if(row.status==='published')errors.push(MARKET_SCOPE_PUBLICATION_BLOCK);
  if(!active(row.global_active)||!safeOutboundUrl(row.global_affiliate_url).startsWith('https://')||!present(row.global_store_label)||!present(row.global_affiliate_network))
    errors.push('US-only requires an active Global merchant destination the verified merchant store name and affiliate network.');
  if(!disabled(row.india_active)||[row.india_affiliate_url,row.india_asin,row.us_asin,row.us_affiliate_url,row.affiliate_url].some(present))
    errors.push('US-only merchant scope requires India inactive and India, Amazon US and legacy affiliate fields blank. Use Global merchant URL only.');
  if(present(row.sync_source))errors.push('US-only merchant scope does not support legacy retailer sync adapters.');
  if(present(row.canonical_url))errors.push('US-only merchant listings use their own canonical; leave the retailer canonical override blank.');
  if(String(row.currency??'').toUpperCase()!=='USD')errors.push('US-only merchant scope requires explicit USD currency.');
  // Extra destinations are not part of this narrow staged merchant workflow.
  let extras=row.additional_retailers;
  if(typeof extras==='string'){try{extras=JSON.parse(extras);}catch{return [...errors,'US-only additional retailer list must be empty.'];}}
  if(extras!=null&&(!Array.isArray(extras)||extras.length!==0))errors.push('US-only additional retailer list must be empty.');
  return errors;
}

/** Default geo is a presentation preference, never evidence of serviceability. */
export function detectedCountry(geo:{country?:string;method?:string}):string|null{
  const c=String(geo.country??'').toUpperCase();
  return ['test-header','cf-ipcountry','maxmind'].includes(geo.method??'')&&/^[A-Z]{2}$/.test(c)&&!['ZZ','XX'].includes(c)?c:null;
}
export function usOnlyVisible(scope:unknown,country:string|null|undefined):boolean{
  return scope!=='us_only'||!country||country==='US';
}
/** Fixed SQL identifiers only; no request input is interpolated. Unknown/US sees explicit, labeled US-only records. */
export function regionalCatalogueSql(country:string|null|undefined,alias:'p'|''='p'):string{
  return usOnlyVisible('us_only',country)?'':` AND COALESCE(${alias?'p.':''}global_market_scope,'worldwide')<>'us_only'`;
}
export function marketPriceCurrency(country:string|null|undefined):'INR'|'USD'|null{
  return country==='IN'?'INR':country==='US'?'USD':null;
}
