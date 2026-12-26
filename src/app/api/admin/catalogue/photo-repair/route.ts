import { NextResponse } from 'next/server';
import { getAuthUser } from '@/lib/auth';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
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
    !['json','csv'].includes(format)){
    return NextResponse.json({error:'Invalid repair queue options'},{status:400,headers});
  }
  try{
    ensureDbReady();
    const result=photoRepairQueue(getDb(),{filter,page,pageSize,exportAll:format==='csv'});
    if(format==='csv')return new NextResponse(photoRepairCsv(result.items),{headers:{...headers,
      'Content-Type':'text/csv; charset=utf-8',
      'Content-Disposition':'attachment; filename="alaya-photo-repair-'+filter+'.csv"'}});
    return NextResponse.json(result,{headers});
  }catch(error){
    console.error('Photo repair queue failed',error);
    return NextResponse.json({error:'Unable to scan catalogue photos'},{status:500,headers});
  }
}
