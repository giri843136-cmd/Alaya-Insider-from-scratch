import {NextResponse} from 'next/server';
import {getAuthUser} from '@/lib/auth';
import {ensureDbReady} from '@/lib/init';
import getDb from '@/lib/db';
import {catalogueGrowthWorklist,growthWorklistCsv} from '@/lib/catalogue-growth';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
export async function GET(request:Request){
  const user=await getAuthUser();
  if(!user||(!user.permissions.all&&!(user.permissions.products&&user.permissions.analytics)))return NextResponse.json({error:'Unauthorized'},{status:401,headers});
  const format=new URL(request.url).searchParams.get('format')||'json';
  if(!['json','csv'].includes(format))return NextResponse.json({error:'Invalid format'},{status:400,headers});
  try{
    ensureDbReady();
    const result=catalogueGrowthWorklist(getDb());
    if(format==='csv')return new NextResponse(growthWorklistCsv(result.rows),{headers:{...headers,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="alaya-growth-worklist.csv"'}});
    return NextResponse.json(result,{headers});
  }catch(err){console.error('Growth worklist failed',err);return NextResponse.json({error:'Unable to build growth worklist'},{status:500,headers});}
}
