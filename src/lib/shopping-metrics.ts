/** A deliberately small GA4 event contract. No query text, retailer URL,
 * visitor ID, name, email or impression inferred from a hidden item. */
export function shoppingSurface(path:unknown):string{
  if(typeof path!=='string')return 'other';
  if(path==='/')return 'home';
  const first=path.split('/')[1];
  return ['search','products','product','category','categories','brand','brands','journal','compare','collections','looks','showroom','saved','discover','buying-guides'].includes(first)?first:'other';
}
const boundedCount=(n:unknown):number|null=>{
  if(typeof n!=='string'&&typeof n!=='number')return null;
  if(typeof n==='string'&&!/^\d{1,6}$/.test(n))return null;
  const count=Number(n);
  return Number.isSafeInteger(count)&&count>=0&&count<=100000?count:null;
};
export function searchMetrics(data:{count:unknown;photos:unknown;scoped:unknown;fuzzy:unknown}){
  const count=boundedCount(data.count),photos=boundedCount(data.photos);
  if(count===null||photos===null||photos>count)return null;
  return {result_count:count,photo_result_count:photos,department_scoped:data.scoped==='1',close_matches:data.fuzzy==='1',has_products:count>0};
}
// The public catalogue deliberately omits internal DB IDs. Use a stable
// public slug-based funnel key across search results, product details, and
// actual outbound clicks. Keep long slugs within GA4 field length limits.
export function publicFunnelId(slug:unknown):string|null{
  if(typeof slug!=='string'||slug.length>220||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(slug))return null;
  if(slug.length<=80)return slug;
  let a=2166136261,b=0x9e3779b9;
  for(let i=0;i<slug.length;i++){const c=slug.charCodeAt(i);a=Math.imul(a^c,16777619);b=Math.imul(b^c,0x85ebca6b);}
  return slug.slice(0,60)+'-'+(a>>>0).toString(16).padStart(8,'0')+(b>>>0).toString(16).padStart(8,'0');
}
export function funnelIdFromProductPath(path:unknown):string|null{
  if(typeof path!=='string')return null;
  const match=/^\/product\/([a-z0-9-]+)\/?$/i.exec(path);
  return publicFunnelId(match?.[1]);
}
export function itemMetrics(slug:unknown,path:unknown){
  const id=publicFunnelId(slug);
  if(!id)return null;
  return {item_list_id:shoppingSurface(path),funnel_item_id:id,items:[{item_id:id}]};
}
/** A save or comparison the shopper made. Removals are not reported. */
export function recordListAction(action:'add_to_wishlist'|'add_to_compare',slug:unknown):boolean{
  if(typeof window==='undefined')return false;
  const data=itemMetrics(slug,window.location.pathname);
  return data?recordShoppingEvent(action,data):false;
}
/** A newsletter form the server accepted. Not a confirmed subscription, and never the address. */
export function recordNewsletterRequest(form:unknown):boolean{
  return recordShoppingEvent('newsletter_request',{form:typeof form==='string'&&/^[a-z0-9_-]{1,40}$/i.test(form)?form:'other'});
}
export function recordShoppingEvent(event:string,data:Record<string,unknown>):boolean{
  if(typeof window==='undefined')return false;
  try{
    if(window.localStorage.getItem('alaya.consent')!=='granted'||window.location.pathname.startsWith('/admin'))return false;
    const gtag=(window as Window&{gtag?:(...args:unknown[])=>void}).gtag;
    if(typeof gtag!=='function')return false;
    const {origin,pathname}=window.location;
    // Never include a search query or another site's URL parameters in these
    // events. Full acquisition reporting remains in GA4's own standard setup.
    gtag('event',event,{...data,page_location:origin+pathname,page_type:shoppingSurface(pathname)});
    return true;
  }catch{return false;}
}
