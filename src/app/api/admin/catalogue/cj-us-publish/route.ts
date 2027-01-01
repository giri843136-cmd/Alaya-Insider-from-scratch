import {NextResponse} from 'next/server';
import {mkdirSync,openSync,closeSync,writeFileSync,readFileSync,fsyncSync,statfsSync,lstatSync} from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {getAuthUser} from '@/lib/auth';
import {getAuthSecret,assertUsableSessionSecret} from '@/lib/auth-secret';
import {ensureDbReady} from '@/lib/init';
import getDb from '@/lib/db';
import {resolveDbLocation} from '@/lib/db-path';
import {resolveMediaStorage} from '@/lib/media-storage';
import {openServedMedia} from '@/lib/media-serve';
import {parseImportCsv} from '@/lib/product-import';
import {validateCjUsProof} from '@/lib/cj-us-market-proof';
import {previewCjUsPublish,applyCjUsPublish,CjUsPublishConflict,CJ_US_CONFIRM} from '@/lib/cj-us-publish';
import {invalidateSearchIndex} from '@/lib/search-index';
import {invalidateIndex} from '@/lib/discovery/vector-index';
import {invalidateContent} from '@/lib/revalidate';
const reply=(body:object,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
async function decodeOriginals(csv:string){
 for(const row of parseImportCsv(csv).rows){
  const proof=validateCjUsProof(row.global_market_evidence,{...row});
  if(!proof.proof||!/^\/api\/uploads\/[a-f0-9-]{36}\.(jpg|png|webp)$/.test(row.primary_image))throw new CjUsPublishConflict('Invalid current source or local image.');
  const image=openServedMedia(row.primary_image.slice('/api/uploads/'.length));
  if(!image.ok||createHash('sha256').update(image.buffer).digest('hex')!==proof.proof.original_sha256)throw new CjUsPublishConflict('Staged original image changed.');
  try{
   const raster=sharp(image.buffer,{failOn:'warning',limitInputPixels:24_000_000}),m=await raster.metadata();
   if(!m.width||!m.height||m.width<64||m.height<64||!['jpeg','png','webp'].includes(m.format||'')||(m.pages??1)!==1)throw Error();
   await raster.resize(32,32,{fit:'fill'}).toBuffer();
  }catch{throw new CjUsPublishConflict('Staged original cannot be decoded as one bounded still image.');}
 }
}
export async function POST(request:Request){
 const user=await getAuthUser();
 if(!user?.permissions.all)return reply({error:'Owner access required.'},403);
 if(!request.headers.get('content-type')?.startsWith('application/json')||request.headers.get('x-alaya-cj-us-review')!=='1')return reply({error:'Use the reviewed US-only CJ import workflow.'},400);
 const reader=request.body?.getReader();if(!reader)return reply({error:'Missing review document.'},400);
 const chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>256*1024){await reader.cancel();return reply({error:'Review document too large.'},413);}chunks.push(value);}}
 catch{return reply({error:'Invalid review document.'},400);}
 let body;
 try{body=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return reply({error:'Invalid JSON.'},400);}
 if(!body||typeof body.csv!=='string'||!['preview','apply'].includes(body.action)||(body.action==='apply'&&(body.confirm!==CJ_US_CONFIRM||typeof body.token!=='string'||!Number.isSafeInteger(body.revision))))return reply({error:'Explicit preview and publication confirmation required.'},400);
 try{
  if((process.env.DB_BACKEND||'sqlite').toLowerCase()!=='sqlite')return reply({error:'Verified local SQLite publication only.'},409);
  await ensureDbReady();const db=getDb(),secret=getAuthSecret();assertUsableSessionSecret(secret);
  const preview=previewCjUsPublish(db,body.csv,user.id,secret);
  await decodeOriginals(body.csv);
  if(body.action==='preview')return reply(preview);
  const loc=resolveDbLocation();
  if(!loc.external||loc.recovery!=='ok'||path.resolve(db.name)!==path.resolve(loc.path)||!resolveMediaStorage().persistent)return reply({error:'Healthy persistent catalogue and media storage required.'},409);
  const dir=path.join(path.dirname(loc.path),'private-cj-us-imports');mkdirSync(dir,{recursive:true,mode:0o700});
  const stat=lstatSync(dir);if(!stat.isDirectory()||stat.isSymbolicLink()||(stat.mode&0o077)!==0)return reply({error:'Private import recovery directory required.'},409);
  const disk=statfsSync(dir);if(disk.bavail*disk.bsize<2*1024**3)return reply({error:'Insufficient recovery storage.'},409);
  const result=applyCjUsPublish(db,body.csv,user.id,secret,body.revision,body.token,(manifest,batch)=>{
   const file=path.join(dir,batch+'.json'),fd=openSync(file,'wx',0o600);
   try{writeFileSync(fd,manifest);fsyncSync(fd);}finally{closeSync(fd);}
   if(readFileSync(file,'utf8')!==manifest)throw Error('Recovery manifest verification failed.');
  });
  invalidateSearchIndex();invalidateIndex();invalidateContent('product');return reply(result);
 }catch(e){return e instanceof CjUsPublishConflict?reply({error:e.message},409):reply({error:'Could not complete verified scoped import. Refresh the preview.'},500);}
}
