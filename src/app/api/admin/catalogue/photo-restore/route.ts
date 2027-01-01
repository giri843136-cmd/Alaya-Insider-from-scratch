import {previewRecycle,recycleChunk} from '@/lib/photo-recycle';
import { NextResponse } from 'next/server';
import { mkdirSync,openSync,closeSync,writeFileSync,readFileSync,fsyncSync,statfsSync,lstatSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {openServedMedia} from '@/lib/media-serve';
import { getAuthUser } from '@/lib/auth';
import { getAuthSecret,assertUsableSessionSecret } from '@/lib/auth-secret';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { resolveDbLocation } from '@/lib/db-path';
import { resolveMediaStorage } from '@/lib/media-storage';
import { previewPhotoRestore,applyPhotoRestore,PhotoRestoreConflict,parseHoldEvidence,heldPhotoRestoreSnapshot } from '@/lib/photo-restore';
import { invalidateContent } from '@/lib/revalidate';
import { invalidateSearchIndex } from '@/lib/search-index';

const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
function loadHold(db:ReturnType<typeof getDb>,batch:unknown){
  if(typeof batch!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(batch))
    throw new PhotoRestoreConflict('Invalid hold batch UUID.');
  const loc=resolveDbLocation();
  if(!loc.external || loc.recovery!=='ok' || path.resolve(db.name)!==path.resolve(loc.path))
    throw new PhotoRestoreConflict('A healthy persistent database is required.');
  const dir=path.join(path.dirname(loc.path),'private-photo-holds'),file=path.join(dir,batch+'.json');
  try{
    const d=lstatSync(dir),s=lstatSync(file);
    if(!d.isDirectory()||d.isSymbolicLink()||!s.isFile()||s.isSymbolicLink()||s.size<1||s.size>32*1024*1024||
      (s.mode&0o077)!==0)throw new Error('Invalid private hold storage');
    return parseHoldEvidence(readFileSync(file,'utf8'),batch);
  }catch{throw new PhotoRestoreConflict('Private original hold manifest unavailable or invalid. No held draft can be restored.');}
}
export async function GET(request:Request){
  const user=await getAuthUser();
  if(!user?.permissions.all)return reply({error:'Owner access required.'},403);
  try{
    if((process.env.DB_BACKEND||'sqlite').toLowerCase()!=='sqlite')return reply({error:'SQLite required.'},409);
    const params=new URL(request.url).searchParams;
    const batch=params.get('hold_batch'), ids=(params.get('ids')||'').split(',');
    if(ids.length>10||ids.some(id=>id.length!==36))return reply({error:'Select 1–10 exact held product UUIDs.'},400);
    ensureDbReady();
    const db=getDb();
    return reply(heldPhotoRestoreSnapshot(db,loadHold(db,batch),ids));
  }catch(e){return e instanceof PhotoRestoreConflict?reply({error:e.message},409):reply({error:'Could not verify held draft evidence.'},500);}
}
async function validateDecodedPhotos(entries:ReturnType<typeof previewPhotoRestore>['entries']){
  // All paths and expected original hashes already passed the DB preview.
  // Decode one at a time with a bounded pixel count; apply rechecks original
  // bytes and state inside the immediate transaction after asynchronous decode.
  for(const e of entries){
    const media=openServedMedia(e.new_primary.slice('/api/uploads/'.length));
    if(!media.ok || createHash('sha256').update(media.buffer).digest('hex')!==e.original_sha256)
      throw new PhotoRestoreConflict('Staged original changed.');
    try{
      const image=sharp(media.buffer,{failOn:'warning',limitInputPixels:24_000_000});
      const meta=await image.metadata();
      if(!meta.width||!meta.height||meta.width<64||meta.height<64||!['jpeg','png','webp'].includes(meta.format||'')||(meta.pages??1)!==1)
        throw new Error('Invalid dimensions or format');
      await image.resize(32,32,{fit:'fill'}).toBuffer();
    }catch{throw new PhotoRestoreConflict('Original photo cannot be decoded as a bounded still raster.');}
  }
}
export async function POST(request:Request){
  const user=await getAuthUser();
  if(!user?.permissions.all)return reply({error:'Owner access required.'},403);
  if(!request.headers.get('content-type')?.startsWith('application/json') ||
    request.headers.get('x-alaya-photo-restore')!=='1')return reply({error:'Use the photo restore review workflow.'},400);
  // A bounded JSON body, even with transfer encoding instead of Content-Length.
  const reader=request.body?.getReader();
  if(!reader)return reply({error:'Missing review document.'},400);
  let size=0;
  const parts:Uint8Array[]=[];
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;
      if(size>256*1024){await reader.cancel();return reply({error:'Review document too large.'},413);}
      parts.push(value);}
  }catch{return reply({error:'Invalid review document.'},400);}
  let input;
  try{input=JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{return reply({error:'Invalid JSON.'},400);}
  if(!input || !['preview','apply','previewRecycle','recycle'].includes(input.action) ||
    (input.action==='recycle' && (typeof input.token!=='string'||input.confirm!=='RECYCLE UNCHANGED DRAFTS')) ||
    (input.action==='apply' && (typeof input.token!=='string'||input.confirm!=='RESTORE REVIEWED ORIGINALS')))
    return reply({error:'Explicit preview and apply confirmation required.'},400);
  try{
    if((process.env.DB_BACKEND||'sqlite').toLowerCase()!=='sqlite')return reply({error:'SQLite required.'},409);
    ensureDbReady();
    const db=getDb();
    const secret=getAuthSecret();
    assertUsableSessionSecret(secret);
    const hold=input.hold_batch===undefined?undefined:loadHold(db,input.hold_batch);
    const recycle=input.action==='recycle'||input.action==='previewRecycle';
    if(recycle){
      if(!hold)return reply({error:'An original hold batch is required.'},400);
      if(input.action==='previewRecycle')return reply(previewRecycle(db,hold,user.id,secret));
    }else{
    const preview=previewPhotoRestore(db,input,user.id,secret,hold);
    await validateDecodedPhotos(preview.entries);
    if(input.action==='preview')return reply(preview);
    }
    const loc=resolveDbLocation();
    if(!loc.external || loc.recovery!=='ok' || path.resolve(db.name)!==path.resolve(loc.path) || !resolveMediaStorage().persistent)
      return reply({error:'A healthy persistent database and media store are required.'},409);
    const dir=path.join(path.dirname(loc.path),'private-photo-restores');
    mkdirSync(dir,{recursive:true,mode:0o700});
    const disk=statfsSync(dir);
    if(disk.bavail*disk.bsize<2*1024**3)return reply({error:'Insufficient free space for a safe update.'},409);
    const save=(manifest:string,id:string)=>{
      const file=path.join(dir,id+'.json');
      const fd=openSync(file,'wx',0o600);
      try{writeFileSync(fd,manifest);fsyncSync(fd);}finally{closeSync(fd);}
      if(readFileSync(file,'utf8')!==manifest)throw new Error('Recovery verification failed');
    };
    const result=recycle&&hold
      ? recycleChunk(db,hold,user.id,secret,input.offset,input.token,save)
      : applyPhotoRestore(db,input,user.id,secret,input.token,save,input.hold_batch===undefined?undefined:loadHold(db,input.hold_batch));
    invalidateSearchIndex();
    invalidateContent('product');
    return reply(result);
  }catch(e){
    return e instanceof PhotoRestoreConflict?reply({error:e.message},409):reply({error:'Could not complete photo review. Refresh the preview.'},500);
  }
}

