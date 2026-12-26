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
export function itemMetrics(id:unknown,path:unknown){
  if(typeof id!=='string'||!/^[a-z0-9_-]{1,80}$/i.test(id))return null;
  return {item_list_id:shoppingSurface(path),items:[{item_id:id}]};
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
