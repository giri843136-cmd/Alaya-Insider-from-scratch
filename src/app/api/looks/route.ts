import {fittingInventory} from '@/lib/atelier-assets';
import {NextResponse,type NextRequest} from 'next/server';
import {rateLimit,getClientIP} from '@/lib/rate-limit';
import {ensureDbReady} from '@/lib/init';
import getDb from '@/lib/db';
import {findFashion,outfit,wardrobePieces} from '@/lib/outfits';
import {occasionOf,validSlug} from '@/lib/wardrobe';
import {resolveVisitorStore} from '@/lib/geo';

export const dynamic='force-dynamic';
export function GET(req:NextRequest){
  const slug=req.nextUrl.searchParams.get('piece');
  const search=req.nextUrl.searchParams.get('search');
  if(search!==null){
    if(search.length>100||(slug!==null&&!validSlug(slug)))return NextResponse.json({pieces:[]},{status:400});
    if(!rateLimit('fashion-search:'+getClientIP(req),45,60000).allowed)return NextResponse.json({pieces:[]},{status:429});
    ensureDbReady();
    const pieces=findFashion(getDb(),search,slug||'',req.nextUrl.searchParams.get('slot')||'',
      occasionOf(req.nextUrl.searchParams.get('occasion')||''),resolveVisitorStore(req.headers).store==='in');
    const fitted=slug?fittingInventory(pieces.map(p=>p.slug),req.nextUrl.searchParams.get('rig')==='men'):[];
    return NextResponse.json({pieces,fitted},{headers:{'Cache-Control':'private, no-store'}});
  }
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
