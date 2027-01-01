import {createHash} from 'node:crypto';
import {splitCsvRecords} from './product-import';
import { safeOutboundUrl } from './outbound-url';
/** The only explicitly reviewed CJ US source grant. No generic Shopify allowance. */
export const CJ_US_PROGRAM_ID='7889430';
export const CJ_US_PROOF_MAX_BYTES=8192;
export const CJ_SOURCE_HEADER_SHA256='3cbb0db1767aefe60b9bdbe8b0ec445498aabe908df6c206bfe9cee6f58e534d';
const hex=/^[a-f0-9]{64}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
type Row=Record<string,unknown>;
const keys=['version','program_id','source_product_id','source_title','merchant_url','tracking_url','image_url','currency','effective_price','availability','source_archive_sha256','source_header_sha256','source_row_sha256','source_record_base64','source_record_number','physical_line_end','source_retrieved_at','provider_modified_at','program_observed_at','source_last_updated','media_id','original_sha256','operator_attested'] as const;
export type CjUsProof=Record<(typeof keys)[number],unknown>;
function strictUrl(value:unknown):URL|null{
  if(typeof value!=='string'||value!==value.trim()||/%(?:2f|5c|2e)/i.test(value.split('?')[0])||value.includes('\\'))return null;
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash?u:null;}catch{return null;}
}
export function cjUsImageBasename(value:unknown):string|null{
  const u=strictUrl(value);
  if(!u||u.hostname!=='cdn.shopify.com'||!/^\/s\/files\/1\/1199\/8814\/(?:files|products)\/[^/]+\.(?:jpe?g|png|webp)$/i.test(u.pathname)||!/^($|\?v=\d+)$/.test(u.search))return null;
  try{const name=decodeURIComponent(u.pathname.split('/').pop()!);return name.length<=180&&!/[\\/]/.test(name)&&![...name].some(c=>c.charCodeAt(0)<32)?name:null;}catch{return null;}
}
function merchantUrl(value:unknown):boolean{
  const u=strictUrl(value);return !!u&&u.hostname==='abracadabranyc.com'&&/^\/products\/[A-Za-z0-9_-]+\/?$/.test(u.pathname)&&/^($|\?variant=\d+)$/.test(u.search);
}
function timestamp(v:unknown):number|null{
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(v))return null;
  const t=Date.parse(v);return Number.isFinite(t)?t:null;
}
// Conservative programme-specific source screen: regulated/adult/violent or rental products stay out.
const titleRestricted=/\b(?:weapons?|knives|knife|swords?|daggers?|guns?|rifles?|pistols?|axes?|hatchets?|machetes?|scythes?|chainsaws?|blades?|bullets?|harpoons?|whips?|batons?|ammunition|airsoft|bb gun|bow and arrow|crossbows?|grenades?|bombs?|explosives?|fireworks?|igniters?|pyrotechnics?|taser|stun gun|pepper spray|brass knuckles|razor|razors|nunchucks?|lightsabers?|fighting stick|karambit|air rifle|dagger|smoke cartridges?|rental|rentals|rent(?:ed|ing)?|sexy|nude|naked|erotic|lingerie|stripper|striptease|dildo|vibrator|sexual|sex toy|porn|drug|drugs|marijuana|cannabis|weed|thc|cbd|cocaine|steroid|cigarette|tobacco|smoking|vape|vaping|alcohol|beer drinking|drinking games?|beer bong|bottle opener|shot glass|wine opener|gift cards?|gratuity|tips|blood(?:y|shed)?|gore|gory|severed|dismembered|disfigured|mutilated|graphic violence|choke|choking hazard|scalpel|poison|poisoned|toxic chemical|medication|medical device|prescription|adult only|18\+|sex|adult novelty|naughty|fucking|fuck|pussy|boob(?:s|ies)?|genital|kill(?:er|ing|ed)?|suicide|suicidal|self harm)\b/i;
const descriptionRestricted=/\b(?:weapon(?:s)?|knife|knives|swords?|daggers?|guns?|rifles?|pistols?|axe|hatchet|machete|scythe|chainsaw|razor|bullet|harpoon|whip|baton|grenade|bomb|explosive|firework|igniter|pyrotechnic|ammunition|airsoft|stun gun|lightsaber|rental|rentals|sexy|nude|naked|erotic|stripper|dildo|vibrator|porn|marijuana|cannabis|weed|thc|cbd|cocaine|tobacco|vaping|drinking games?|gift cards?|bloody|gore|gory|severed|dismembered|mutilated|graphic violence|scalpel|poisoned|prescription|adult only|adult novelty|sexual|sex toy|suicide|self harm)\b/i;
function literalRecord(p:CjUsProof,row:Row):boolean{
  if(p.source_header_sha256!==CJ_SOURCE_HEADER_SHA256||typeof p.source_record_base64!=='string'||
    p.source_record_base64.length>5500||!/^([A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(p.source_record_base64)||
    typeof p.physical_line_end!=='number'||!Number.isSafeInteger(p.physical_line_end)||p.physical_line_end<Number(p.source_record_number))return false;
  try{
    const bytes=Buffer.from(p.source_record_base64,'base64');
    if(!bytes.length||bytes.length>4096||bytes.toString('base64')!==p.source_record_base64||createHash('sha256').update(bytes).digest('hex')!==p.source_row_sha256)return false;
    const raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    if(!raw.endsWith('\n'))return false;
    const record=splitCsvRecords(raw);
    if(record.length!==1||record[0].malformed||record[0].cells.length!==87)return false;
    const c=record[0].cells;
    if(titleRestricted.test([c[5],c[23],c[24]].join(' '))||descriptionRestricted.test(c[6])||/\b(?:18\s*\+|must be (?:over |at least )?18)\b/i.test(c[5]+' '+c[6]))return false;
    if(c[0]!=='Abracadabra NYC'||strictUrl(c[1])?.hostname!=='abracadabranyc.com'||c[2]!=='Shopify Feed via ExportFeed'||c[3]!==p.source_last_updated||c[4]!==p.source_product_id||c[5]!==p.source_title||
      c[6].trim().length<25||c[7]!==p.tracking_url||c[9]!==p.image_url||c[12]!=='in_stock'||c[14]!==''||c[17]!==''||!c[25]||!c[42]||
      (row.brand!==undefined&&row.brand!==c[25])||['true','yes','1'].includes(c[30].trim().toLowerCase())||!/^\d+\.\d{2} USD$/.test(c[15])||
      (c[16]&&!/^\d+\.\d{2} USD$/.test(c[16])))return false;
    const price=Number(c[15].split(' ')[0]),sale=c[16]?Number(c[16].split(' ')[0]):null;
    return price>0&&(sale===null||(sale>0&&sale<price))&&(sale??price)===p.effective_price;
  }catch{return false;}
}
const normalizeTitle=(v:unknown)=>typeof v==='string'?v:'';
/** Validates source assertion and exact row binding; cannot establish provider authenticity alone. */
export function validateCjUsProof(raw:unknown,row:Row,now=Date.now()):{proof:CjUsProof|null;errors:string[]}{
  const errors:string[]=[];
  if(typeof raw!=='string'||new TextEncoder().encode(raw).length>CJ_US_PROOF_MAX_BYTES)return {proof:null,errors:['A bounded private CJ source proof is required.']};
  let p:CjUsProof;
  try{p=JSON.parse(raw);if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length!==keys.length||keys.some(k=>!Object.hasOwn(p,k)))throw Error();}catch{return {proof:null,errors:['Invalid CJ source proof format.']};}
  if(p.version!=='alaya-cj-us-source-v1'||p.program_id!==CJ_US_PROGRAM_ID||typeof p.source_product_id!=='string'||!/^\d{1,30}$/.test(p.source_product_id)||row.sku!==`CJ-${CJ_US_PROGRAM_ID}-${p.source_product_id}`)errors.push('CJ programme and namespaced literal product identity do not match.');
  if(typeof p.source_title!=='string'||!normalizeTitle(p.source_title)||normalizeTitle(p.source_title)!==normalizeTitle(row.name))errors.push('CJ literal source title does not match.');
  if(row.global_affiliate_network!=='CJ Affiliate'||row.global_store_label!=='Abracadabra NYC')errors.push('CJ merchant and network label must match the reviewed programme.');
  if(!merchantUrl(p.merchant_url)||!cjUsImageBasename(p.image_url))errors.push('CJ source merchant or exact authorised image path is outside the reviewed grant.');
  const tracking=strictUrl(p.tracking_url);
  if(!tracking||!['www.dpbolvw.net','www.anrdoezrs.net','www.jdoqocy.com','www.kqzyfj.com','www.tkqlhce.com'].includes(tracking.hostname)||!/^\/click-101934675-\d+$/.test(tracking.pathname)||Array.from(tracking.searchParams.keys()).length!==1||tracking.searchParams.getAll('url').length!==1||tracking.searchParams.get('url')!==p.merchant_url||strictUrl(p.merchant_url)?.searchParams.get('variant')!==p.source_product_id||safeOutboundUrl(p.tracking_url)!==safeOutboundUrl(row.global_affiliate_url)||!safeOutboundUrl(p.tracking_url))errors.push('CJ literal tracking destination does not match.');
  if(p.availability!=='in_stock'||p.currency!=='USD'||row.currency!=='USD'||typeof p.effective_price!=='number'||!Number.isFinite(p.effective_price)||p.effective_price<=0||p.effective_price!==Number(row.current_price))errors.push('CJ source stock, currency or exact effective price does not match.');
  if(![p.source_archive_sha256,p.source_row_sha256,p.original_sha256].every(h=>typeof h==='string'&&hex.test(h))||typeof p.source_record_number!=='number'||!Number.isSafeInteger(p.source_record_number)||p.source_record_number<2)errors.push('CJ archive, exact source row and original image digest evidence is required.');
  if(!literalRecord(p,row))errors.push('Exact raw source record bytes, header schema, SHA256 and literal bound fields are required.');
  const retrieved=timestamp(p.source_retrieved_at),modified=timestamp(p.provider_modified_at),observed=timestamp(p.program_observed_at),item=timestamp(p.source_last_updated);
  const fresh=(t:number|null)=>t!==null&&t<=now+5*60_000&&t>=now-24*60*60_000;
  if(!fresh(retrieved)||!fresh(modified)||!fresh(observed)||item===null||item>now+5*60_000||modified!>retrieved!+5*60_000||item!>retrieved!+5*60_000)errors.push('Fresh CJ archive, provider and programme observations and a non-future source item timestamp are required.');
  if(typeof p.media_id!=='string'||!uuid.test(p.media_id)||p.operator_attested!==true)errors.push('Exact authorised local original media and reviewed source attestation required.');
  return {proof:errors.length?null:p,errors};
}
