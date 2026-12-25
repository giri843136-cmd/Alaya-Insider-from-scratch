import {NextRequest,NextResponse} from 'next/server';
import {verifyCronSecret} from '@/lib/cron-auth';
import {ensureDbReady} from '@/lib/init';
import getDb from '@/lib/db';
import {supplierSlice,validSubmission} from '@/lib/discovery/supplier-index';
import {LOCAL_IMAGE_MODEL} from '@/lib/discovery/provider';

export const runtime='nodejs';
export async function POST(req:NextRequest){
  if(!verifyCronSecret(req.headers))return NextResponse.json({error:'Unauthorized'},{status:401});
  if(process.env.DISABLE_PHOTO_SYNC==='1'||process.env.DB_BACKEND==='postgres')
    return NextResponse.json({disabled:true});
  const invalid=()=>NextResponse.json({error:'Invalid descriptor batch'},{status:400});
  if(Number(req.headers.get('content-length'))>400000)return invalid();
  const text=await req.text();
  if(text.length>400000)return invalid();
  let body;
  try{body=JSON.parse(text);}catch{return invalid();}
  if(!body||body.model!==LOCAL_IMAGE_MODEL||typeof body.after!=='string'||body.after.length>512||
     !Array.isArray(body.results)||body.results.length>64||!body.results.every(validSubmission))return invalid();
  ensureDbReady();
  return NextResponse.json(supplierSlice(getDb(),body.after,body.results),{headers:{'Cache-Control':'private, no-store'}});
}
