import { NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { buildPhotoEvidencePage, PHOTO_EVIDENCE_PAGE_LIMIT, PhotoEvidenceSnapshotChanged } from '@/lib/supplier-photo-evidence-snapshot';
import { PHOTO_REPAIR_FILTERS, photoRepairQueue, photoRepairCsv, type PhotoRepairFilter } from '@/lib/photo-repair-queue';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
export async function GET(request:Request){
  const user=await getAuthUser();
  if(!user||(!user.permissions.all&&!(user.permissions.products&&user.permissions.analytics))){
    return NextResponse.json({error:'Unauthorized'},{status:401,headers});
  }
  const params=new URL(request.url).searchParams;
  const filter=(params.get('filter')||'all') as PhotoRepairFilter;
  const page=Number(params.get('page')||1);
  const pageSize=Number(params.get('pageSize')||50);
  const format=params.get('format')||'json';
  if(!PHOTO_REPAIR_FILTERS.includes(filter)||!Number.isSafeInteger(page)||page<1||
    page>100000||!Number.isSafeInteger(pageSize)||pageSize<1||pageSize>100||
    !['json','csv','variant-evidence'].includes(format)){
    return NextResponse.json({error:'Invalid repair queue options'},{status:400,headers});
  }
  try{
    ensureDbReady();
    if(format==='variant-evidence'){
      if(filter!=='all')return NextResponse.json({error:'Variant evidence snapshot requires the all filter'},{status:400,headers});
      const after=params.get('after')??'';
      const rawRevision=params.get('revision');
      const capturedAt=params.get('capturedAt')??undefined;
      const limit=Number(params.get('evidenceLimit')??PHOTO_EVIDENCE_PAGE_LIMIT);
      const revision=rawRevision===null?undefined:Number(rawRevision);
      if(after.length>128||/[\u0000-\u001f\u007f]/.test(after)||!Number.isSafeInteger(limit)||limit<1||
        limit>PHOTO_EVIDENCE_PAGE_LIMIT||(rawRevision!==null&&(!/^\d+$/.test(rawRevision)||!Number.isSafeInteger(revision)))||
        (capturedAt!==undefined&&!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(capturedAt))||
        (Boolean(after)!==(revision!==undefined))||(Boolean(after)!==Boolean(capturedAt)))
        return NextResponse.json({error:'Invalid evidence page cursor or snapshot binding'},{status:400,headers});
      const result=buildPhotoEvidencePage(getDb(),{after,limit,revision,capturedAt});
      const body=JSON.stringify(result);
      if(Buffer.byteLength(body,'utf8')>4_000_000)
        return NextResponse.json({error:'Evidence page too large; request a smaller page.'},{status:413,headers});
      return new NextResponse(body,{headers:{...headers,'Content-Type':'application/json; charset=utf-8'}});
    }
    const result=photoRepairQueue(getDb(),{filter,page,pageSize,exportAll:format==='csv'});
    if(format==='csv')return new NextResponse(photoRepairCsv(result.items),{headers:{...headers,
      'Content-Type':'text/csv; charset=utf-8',
      'Content-Disposition':'attachment; filename="alaya-photo-repair-'+filter+'.csv"'}});
    return NextResponse.json(result,{headers});
  }catch(error){
    if(error instanceof PhotoEvidenceSnapshotChanged)return NextResponse.json({error:'Catalogue changed or evidence snapshot expired. Restart the complete export.'},{status:409,headers});
    console.error('Photo repair queue failed',error);
    return NextResponse.json({error:'Unable to scan catalogue photos'},{status:500,headers});
  }
}
