'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {roleNames,outfitUrl,type Occasion,type Piece} from '@/lib/wardrobe';
import css from './Looks.module.css';

type Preview={mode:Occasion;pieces:Piece[]};
export default function OutfitPreview({slug}:{slug:string}){
  const section=useRef<HTMLElement>(null);
  const [sets,setSets]=useState<Preview[]|null>(null);
  const [index,select]=useState(0);
  const [failed,fail]=useState(false);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    const start=async()=>{
      try{
        const res=await fetch('/api/looks?piece='+encodeURIComponent(slug),{signal:controller.signal,cache:'no-store'});
        if(!res.ok)throw Error();
        const {looks}=await res.json();
        if(!Array.isArray(looks))throw Error();
        if(!controller.signal.aborted)setSets(looks);
      }catch{if(!controller.signal.aborted)fail(true);}
    };
    const observer=typeof IntersectionObserver!=='undefined'?new IntersectionObserver(entries=>{
      if(entries.some(x=>x.isIntersecting)){observer?.disconnect();void start();}
    },{rootMargin:'480px'}):undefined;
    if(observer&&section.current)observer.observe(section.current);else void start();
    return ()=>{observer?.disconnect();controller.abort();};
  },[slug,attempt]);
  const active=sets?.[index];
  if(sets&&!active)return null;
  return <section ref={section} className={css.mini} aria-label="Outfit suggestions">
    <div className={css.line}><h2>Complete the look</h2>
      <Link prefetch={false} href={outfitUrl(slug,active?.mode||'Everyday',active?.pieces.map(p=>p.slug))}>Edit and save this look ↗</Link>
    </div>
    {failed?<button type="button" onClick={()=>{fail(false);retry(n=>n+1);}}>Retry outfit suggestions</button>:active&&sets?<>
      <div className={css.tabs} role="group" aria-label="Outfit occasion">
        {sets.map((set,i)=><button key={set.mode} aria-pressed={index===i} onClick={()=>select(i)}>{set.mode}</button>)}
      </div>
      <div className={css.shelf}>{active.pieces.map(p=><Link key={p.slug} href={'/product/'+p.slug} prefetch={false}>
        <div><img src={p.image} alt={p.name} loading="lazy" width="350" height="430" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true;}}/></div>
        <strong>{roleNames[p.role]}</strong><span>{p.name}</span>
      </Link>)}</div>
    </>:<p>Choosing pieces to wear with this item…</p>}
  </section>;
}
