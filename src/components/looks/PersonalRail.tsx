'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {getSaved,subscribeSaved} from '@/lib/wishlist';
import {getRecent,RECENT_EVENT} from '@/lib/recently-viewed';
import {validSlug,outfitUrl,type Piece,type Occasion} from '@/lib/wardrobe';
import {loadPieces} from './Transfer';
import css from './Looks.module.css';

export default function PersonalRail({skip='',mode='Everyday'}:{skip?:string;mode?:Occasion}){
  const [items,set]=useState<Piece[]>([]);
  useEffect(()=>{
    let controller:AbortController;
    const refresh=()=>{
      controller?.abort();
      const next=new AbortController();
      controller=next;
      const ids=[...getSaved().slice(0,8),...getRecent().slice(0,8)].filter(v=>v.slug!==skip&&validSlug(v.slug)).map(v=>v.slug);
      if(!ids.length){set([]);return;}
      void loadPieces(ids,next.signal).then(rows=>{if(!next.signal.aborted)set(rows.slice(0,8));})
        .catch(()=>{if(!next.signal.aborted)set([]);});
    };
    refresh();
    const off=subscribeSaved(refresh);
    window.addEventListener(RECENT_EVENT,refresh);
    return ()=>{controller.abort();off();window.removeEventListener(RECENT_EVENT,refresh);};
  },[skip]);
  if(!items.length)return null;
  return <section className={css.library} aria-label="Your wardrobe">
    <div className={css.line}><h2>Style your favourites</h2><Link href="/looks" prefetch={false}>Outfit builder ↗</Link></div>
    <p>Start with a piece you saved or viewed on this device.</p>
    <div className={css.scroll}>{items.map(item=><Link key={item.slug} href={outfitUrl(item.slug,mode)} prefetch={false}>
      <div><img src={item.image} width={320} height={410} loading="lazy" alt="" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true;}}/></div>
      <strong>Style this piece ↗</strong><span>{item.name}</span>
    </Link>)}</div>
  </section>;
}
