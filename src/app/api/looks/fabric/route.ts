import {NextResponse,type NextRequest} from 'next/server';
import sharp from 'sharp';
import {ensureDbReady} from '@/lib/init';
import getDb from '@/lib/db';
import {rateLimit,getClientIP} from '@/lib/rate-limit';
import {photoResolver} from '@/lib/supplier-photo-lookup';
import {isLinkedSupplierImage} from '@/lib/linked-supplier-images';
import {fetchRemoteImage} from '@/lib/image-intake';
import {readProductImage} from '@/lib/discovery/vector-index';
import {validSlug,describe,swatches,shadeOf,clothing,lower} from '@/lib/wardrobe';
import {dressLength,type DressLength} from '@/lib/dress-profile';
import {fabricSample} from '@/lib/fabric-sample';

export const dynamic='force-dynamic';
const cache=new Map<string,{until:number;length:DressLength|null;sample:Uint8Array|null}>();
let active=0;
function reply(sample:Uint8Array|null,source='',length:DressLength|null=null){
  // Only the verified catalogue URL can enable browser sampling. Supplier
  // CORS and the browser's image policy are still enforced independently.
  const direct=!sample&&source.startsWith('https://img.tatacliq.com/')&&source.length<=2048&&isLinkedSupplierImage(source);

  return new NextResponse(sample?new Uint8Array(sample):null,{status:sample?200:204,headers:{
    ...(length?{'X-Dress-Length':length}:{}),
    ...(direct?{'X-Atelier-Photo':encodeURIComponent(source)}:{}),
    'Content-Type':'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'
  }});
}
// Read published rows only. A client supplies a slug, never a URL or a path.
export async function GET(req:NextRequest){
  const slug=req.nextUrl.searchParams.get('item');
  if(!validSlug(slug)||!rateLimit('fabric:'+getClientIP(req),80,60000).allowed)return reply(null);
  ensureDbReady();
  const db=getDb();
  const query=db.prepare("SELECT slug,name,primary_image,gallery_images FROM products WHERE slug=? AND status='published' AND deleted_at IS NULL AND COALESCE(global_market_scope,'worldwide')<>'us_only'");
  const row=query.get(slug) as {slug:string;name:string;primary_image:string;gallery_images:string}|undefined;
  const role=row&&describe(row.name)?.role;
  if(!row||!role||!clothing.includes(role))return reply(null);
  const resolve=photoResolver(db);
  const source=resolve(row),shade=swatches[shadeOf(row.name)];
  if(!shade||!source)return reply(null);
  const key=JSON.stringify([slug,row.name,source]);
  const hit=cache.get(key);
  if(hit&&hit.until>Date.now())return reply(hit.sample,source,hit.length);
  if(active>=4)return reply(null,source);
  active++;
  let length:DressLength|null=null;
  let sample:Uint8Array|null=null;
  try{
    let bytes:Uint8Array|undefined;
    if(isLinkedSupplierImage(source)){
      const res=await fetchRemoteImage(source,{attempts:1,timeoutMs:4200,maxBytes:5242880,maxRedirects:0});
      if(res.ok)bytes=res.bytes;
    }else bytes=(await readProductImage(source))?.bytes;
    if(bytes&&bytes.length<=5242880){
      const rgb=await sharp(bytes,{limitInputPixels:24000000}).rotate().resize(256,256,{fit:'fill'})
        .flatten({background:'#ffffff'}).toColourspace('srgb').removeAlpha().raw().toBuffer();
      sample=fabricSample(rgb,shade,lower.includes(role));
      if(role==='dress')length=dressLength(rgb,sample);
    }
  }catch{/* Keep the procedural material on a failed decode. */}
  finally{active--;}
  const current=query.get(slug) as typeof row|undefined;
  if(!current||current.name!==row.name||resolve(current)!==source)return reply(null);
  if(cache.size>=256)cache.delete(cache.keys().next().value!);
  cache.set(key,{until:Date.now()+(sample?1800000:120000),length,sample});
  return reply(sample,source,length);
}
