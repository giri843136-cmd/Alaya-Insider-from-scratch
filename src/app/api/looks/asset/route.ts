import {readFile} from 'node:fs/promises';
import {NextResponse,type NextRequest} from 'next/server';
import {ensureDbReady} from '@/lib/init';
import getDb from '@/lib/db';
import {atelierFile} from '@/lib/atelier-assets';
import {rateLimit,getClientIP} from '@/lib/rate-limit';

export const dynamic='force-dynamic';
export async function GET(req:NextRequest){
  const rig=req.nextUrl.searchParams.get('rig')||'';
  const item=req.nextUrl.searchParams.get('item')||'';
  const missing=()=>NextResponse.json({error:'Model unavailable'},{status:404});
  if(!rateLimit('atelier-files:'+getClientIP(req),180,60000).allowed)return NextResponse.json({error:'Please retry later'},{status:429});
  ensureDbReady();
  const file=atelierFile(rig,item);
  if(!file||item&&!getDb().prepare("SELECT 1 FROM products WHERE slug=? AND status='published' AND deleted_at IS NULL AND COALESCE(global_market_scope,'worldwide')<>'us_only'").get(item))return missing();
  try{
    const data=await readFile(file);
    if(data.toString('ascii',0,4)!=='glTF'||data.readUInt32LE(4)!==2||data.readUInt32LE(8)!==data.length||
      data.toString('ascii',16,20)!=='JSON')return missing();
    const scene=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)));
    if([...scene.buffers||[],...scene.images||[]].some(asset=>asset.uri))return missing();
    return new NextResponse(new Uint8Array(data),{headers:{'Content-Type':'model/gltf-binary','Cache-Control':'private, max-age=0, must-revalidate','X-Content-Type-Options':'nosniff'}});
  }catch{return missing();}
}
