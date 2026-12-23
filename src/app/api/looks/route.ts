import {NextResponse,type NextRequest} from 'next/server';
import {rateLimit,getClientIP} from '@/lib/rate-limit';
import {ensureDbReady} from '@/lib/init';
import getDb from '@/lib/db';
import {outfit} from '@/lib/outfits';
import {validSlug} from '@/lib/wardrobe';
import {resolveVisitorStore} from '@/lib/geo';

export const dynamic='force-dynamic';
export function GET(req:NextRequest){
  const slug=req.nextUrl.searchParams.get('piece');
  if(!validSlug(slug))return NextResponse.json({looks:[]},{status:400});
  if(!rateLimit('looks:'+getClientIP(req),60,60000).allowed)return NextResponse.json({looks:[]},{status:429});
  ensureDbReady();
  const data=outfit(getDb(),slug,'Everyday',[],resolveVisitorStore(req.headers).store==='in');
  const looks=data?.ensembles.map(entry=>({mode:entry.mode,pieces:entry.slots.map(s=>s.options[0])})).filter(l=>l.pieces.length)??[];
  return NextResponse.json({looks},{headers:{'Cache-Control':'private, no-store'}});
}
