import {NextResponse,type NextRequest} from 'next/server';
import {rateLimit,getClientIP} from '@/lib/rate-limit';
import {ensureDbReady} from '@/lib/init';
import getDb from '@/lib/db';
import {outfit,wardrobePieces} from '@/lib/outfits';
import {validSlug} from '@/lib/wardrobe';
import {resolveVisitorStore} from '@/lib/geo';

export const dynamic='force-dynamic';
export function GET(req:NextRequest){
  const slug=req.nextUrl.searchParams.get('piece');
  const ids=req.nextUrl.searchParams.get('wardrobe')?.split(',');
  if(ids&&(ids.length>24||!ids.every(validSlug)))return NextResponse.json({pieces:[]},{status:400});
  if(!ids&&!validSlug(slug))return NextResponse.json({looks:[]},{status:400});
  if(!rateLimit('looks:'+getClientIP(req),60,60000).allowed)return NextResponse.json({looks:[]},{status:429});
  ensureDbReady();
  if(ids)return NextResponse.json({pieces:wardrobePieces(getDb(),ids)},{headers:{'Cache-Control':'private, no-store'}});
  const data=outfit(getDb(),slug!,'Everyday',[],resolveVisitorStore(req.headers).store==='in');
  const looks=data?.ensembles.map(entry=>({mode:entry.mode,pieces:entry.slots.map(s=>s.options[0])})).filter(l=>l.pieces.length)??[];
  // The anchor and its audience travel with the looks so the image-model
  // preview can wear the whole selection without a second query.
  return NextResponse.json({anchor:data?.anchor??null,male:data?.male??false,looks},{headers:{'Cache-Control':'private, no-store'}});
}
