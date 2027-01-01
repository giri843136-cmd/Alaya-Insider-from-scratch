import { NextResponse } from 'next/server';
import { mkdirSync,openSync,closeSync,writeFileSync,readFileSync,fsyncSync,statfsSync } from 'node:fs';
import path from 'node:path';
import { getAuthUser } from '@/lib/auth';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { resolveDbLocation } from '@/lib/db-path';
import { applyPhotoHold,previewPhotoHold,PhotoConflict } from '@/lib/photo-hold';
import { invalidateContent } from '@/lib/revalidate';
import { invalidateSearchIndex } from '@/lib/search-index';

const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export async function POST(request:Request){
  const user=await getAuthUser();
  if(!user?.permissions.all)return reply({error:'Owner access required.'},403);
  if(!request.headers.get('content-type')?.startsWith('application/json') ||
    request.headers.get('x-alaya-photo-review')!=='1')return reply({error:'Use the photo review panel.'},400);
  const input=await request.json().catch(()=>null);
  const {action,batch='',token}=input||{};
  if(!['pilot','hold','undo'].includes(action)||typeof batch!=='string'||batch.length>48||
    (token!==undefined && !/^[a-f0-9]{64}$/.test(String(token))))return reply({error:'Invalid selection.'},400);
  try{
    if((process.env.DB_BACKEND||'sqlite').toLowerCase()!=='sqlite')return reply({error:'SQLite required.'},409);
    ensureDbReady();
    const db=getDb();
    if(!token)return reply(previewPhotoHold(db,action,batch,user.id));
    const loc=resolveDbLocation();
    if(!loc.external || loc.recovery!=='ok' || path.resolve(db.name)!==path.resolve(loc.path))
      return reply({error:'A healthy persistent database is required.'},409);
    const dir=path.join(path.dirname(loc.path),'private-photo-holds');
    mkdirSync(dir,{recursive:true,mode:0o700});
    const disk=statfsSync(dir);
    if(disk.bavail*disk.bsize<2*1024**3)return reply({error:'Insufficient free space for a safe update.'},409);
    const result=applyPhotoHold(db,action,batch,user.id,token,(manifest,id)=>{
      const file=path.join(dir,id+'.json');
      const fd=openSync(file,'wx',0o600);
      try{writeFileSync(fd,manifest);fsyncSync(fd);}finally{closeSync(fd);}
      if(readFileSync(file,'utf8')!==manifest)throw new Error('Recovery verification failed');
    });
    invalidateSearchIndex();
    invalidateContent('product');
    return reply(result);
  }catch(e){
    return e instanceof PhotoConflict?reply({error:e.message},409):reply({error:'Could not complete the operation. Refresh the preview before retrying.'},500);
  }
}
