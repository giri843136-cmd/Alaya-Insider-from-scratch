import { safeOutboundUrl } from './outbound-url';
/** The only explicitly reviewed CJ US source grant. No generic Shopify allowance. */
export const CJ_US_PROGRAM_ID='7889430';
export const CJ_US_PROOF_MAX_BYTES=8192;
const hex=/^[a-f0-9]{64}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
type Row=Record<string,unknown>;
const keys=['version','program_id','source_product_id','source_title','merchant_url','tracking_url','image_url','currency','effective_price','availability','source_archive_sha256','source_row_sha256','source_record_number','source_retrieved_at','provider_modified_at','program_observed_at','source_last_updated','media_id','original_sha256','operator_attested'] as const;
export type CjUsProof=Record<(typeof keys)[number],unknown>;
function strictUrl(value:unknown):URL|null{
  if(typeof value!=='string'||value!==value.trim()||/%(?:2f|5c|2e)/i.test(value)||value.includes('\\'))return null;
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash?u:null;}catch{return null;}
}
export function cjUsImageBasename(value:unknown):string|null{
  const u=strictUrl(value);
  if(!u||u.hostname!=='cdn.shopify.com'||!/^\/s\/files\/1\/1199\/8814\/(?:files|products)\/[^/]+\.(?:jpe?g|png|webp)$/i.test(u.pathname)||!/^($|\?v=\d+)$/.test(u.search))return null;
  try{const name=decodeURIComponent(u.pathname.split('/').pop()!);return name.length<=180&&!/[\\/]/.test(name)&&![...name].some(c=>c.charCodeAt(0)<32)?name:null;}catch{return null;}
}
function merchantUrl(value:unknown):boolean{
  const u=strictUrl(value);return !!u&&['abracadabranyc.com','www.abracadabranyc.com'].includes(u.hostname)&&/^\/products\/[A-Za-z0-9_-]+\/?$/.test(u.pathname)&&/^($|\?variant=\d+)$/.test(u.search);
}
function timestamp(v:unknown):number|null{
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(v))return null;
  const t=Date.parse(v);return Number.isFinite(t)?t:null;
}
const normalizeTitle=(v:unknown)=>typeof v==='string'?v.trim().replace(/\s+/g,' '):'';
/** Validates source assertion and exact row binding; cannot establish provider authenticity alone. */
export function validateCjUsProof(raw:unknown,row:Row,now=Date.now()):{proof:CjUsProof|null;errors:string[]}{
  const errors:string[]=[];
  if(typeof raw!=='string'||new TextEncoder().encode(raw).length>CJ_US_PROOF_MAX_BYTES)return {proof:null,errors:['A bounded private CJ source proof is required.']};
  let p:CjUsProof;
  try{p=JSON.parse(raw);if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length!==keys.length||keys.some(k=>!Object.hasOwn(p,k)))throw Error();}catch{return {proof:null,errors:['Invalid CJ source proof format.']};}
  if(p.version!=='alaya-cj-us-source-v1'||p.program_id!==CJ_US_PROGRAM_ID||typeof p.source_product_id!=='string'||!/^\d{1,30}$/.test(p.source_product_id)||row.sku!==`CJ-${CJ_US_PROGRAM_ID}-${p.source_product_id}`)errors.push('CJ programme and namespaced literal product identity do not match.');
  if(typeof p.source_title!=='string'||!normalizeTitle(p.source_title)||normalizeTitle(p.source_title)!==normalizeTitle(row.name))errors.push('CJ literal source title does not match.');
  if(!merchantUrl(p.merchant_url)||!cjUsImageBasename(p.image_url))errors.push('CJ source merchant or exact authorised image path is outside the reviewed grant.');
  const tracking=strictUrl(p.tracking_url);
  if(!tracking||!['www.dpbolvw.net','dpbolvw.net','www.anrdoezrs.net','anrdoezrs.net','www.jdoqocy.com','jdoqocy.com','www.kqzyfj.com','kqzyfj.com','www.tkqlhce.com','tkqlhce.com'].includes(tracking.hostname)||safeOutboundUrl(p.tracking_url)!==safeOutboundUrl(row.global_affiliate_url)||!safeOutboundUrl(p.tracking_url))errors.push('CJ literal tracking destination does not match.');
  if(p.availability!=='in_stock'||p.currency!=='USD'||row.currency!=='USD'||typeof p.effective_price!=='number'||!Number.isFinite(p.effective_price)||p.effective_price<=0||p.effective_price!==Number(row.current_price))errors.push('CJ source stock, currency or exact effective price does not match.');
  if(![p.source_archive_sha256,p.source_row_sha256,p.original_sha256].every(h=>typeof h==='string'&&hex.test(h))||typeof p.source_record_number!=='number'||!Number.isSafeInteger(p.source_record_number)||p.source_record_number<1)errors.push('CJ archive, exact source row and original image digest evidence is required.');
  const retrieved=timestamp(p.source_retrieved_at),modified=timestamp(p.provider_modified_at),observed=timestamp(p.program_observed_at),item=timestamp(p.source_last_updated);
  const fresh=(t:number|null)=>t!==null&&t<=now+5*60_000&&t>=now-24*60*60_000;
  if(!fresh(retrieved)||!fresh(modified)||!fresh(observed)||item===null||item>now+5*60_000||modified!>retrieved!+5*60_000||item!>retrieved!+5*60_000)errors.push('Fresh CJ archive, provider and programme observations and a non-future source item timestamp are required.');
  if(typeof p.media_id!=='string'||!uuid.test(p.media_id)||p.operator_attested!==true)errors.push('Exact authorised local original media and reviewed source attestation required.');
  return {proof:errors.length?null:p,errors};
}
