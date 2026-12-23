import {NextResponse,type NextRequest} from 'next/server';
import {getClientIP,rateLimit} from '@/lib/rate-limit';
import {resolveVisitorStore} from '@/lib/geo';
import {ensureDbReady} from '@/lib/init';
import getDb from '@/lib/db';
import {roomPicks} from '@/lib/room-picks';

export const dynamic='force-dynamic';
export function GET(req:NextRequest){
  if(!rateLimit('room-picks:'+getClientIP(req),45,60000).allowed)return NextResponse.json({items:[]},{status:429});
  ensureDbReady();
  const result=roomPicks(getDb(),req.nextUrl.searchParams.get('room')||'',resolveVisitorStore(req.headers).store==='in');
  return NextResponse.json(result||{items:[]},{status:result?200:400,headers:{'Cache-Control':'private, max-age=60'}});
}
