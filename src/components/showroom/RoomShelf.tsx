'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import type {RoomPick} from '@/lib/room-picks';
import css from './Showroom.module.css';

export default function RoomShelf({room}:{room:string}){
  const [result,set]=useState<{title:string;items:RoomPick[]}>();
  useEffect(()=>{
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      void fetch('/api/products/room?room='+encodeURIComponent(room),{signal:controller.signal})
        .then(r=>r.ok?r.json():null)
        .then(v=>{if(!controller.signal.aborted&&Array.isArray(v?.items)&&v.items.length)set(v);})
        .catch(()=>{ /* The scene and guide remain usable without a shelf. */ });
    },250);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[room]);
  if(!result)return null;
  return <section className={css.shelf} aria-label="Related catalogue pieces">
    <h3>{result.title}</h3>
    <p>Related finds across the catalogue. Each opens its original listing.</p>
    <div>{result.items.map(item=><Link key={item.slug} prefetch={false} href={'/product/'+item.slug}>
      <img src={item.image} alt="" loading="lazy" width="220" height="240" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true;}}/>
      <small>{item.category}</small><span>{item.name}</span>
    </Link>)}</div>
  </section>;
}
