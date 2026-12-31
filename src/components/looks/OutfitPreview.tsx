'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {roleNames,outfitUrl,type Occasion,type Piece} from '@/lib/wardrobe';
import LiveReference from './LiveReference';
import {fittingFiles} from '@/lib/fitted-outfit';
import css from './Looks.module.css';

type Preview={mode:Occasion;pieces:Piece[]};
type LookData={anchor:Piece|null;male:boolean;looks:Preview[];fitted:string[]};
export default function OutfitPreview({slug}:{slug:string}){
  const section=useRef<HTMLElement>(null);
  const [missing,setMissing]=useState<string[]>([]);
  const [data,setData]=useState<LookData|null>(null);
  const [index,select]=useState(0);
  const [showModel,setShowModel]=useState(false);
  const [failed,fail]=useState(false);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    const start=async()=>{
      try{
        const res=await fetch('/api/looks?piece='+encodeURIComponent(slug),{signal:controller.signal,cache:'no-store'});
        if(!res.ok)throw Error();
        const body=await res.json();
        if(!Array.isArray(body?.looks))throw Error();
        if(!controller.signal.aborted)setData({anchor:body.anchor??null,male:body.male===true,looks:body.looks,fitted:body.fitted??[]});
      }catch{if(!controller.signal.aborted)fail(true);}
    };
    const observer=typeof IntersectionObserver!=='undefined'?new IntersectionObserver(entries=>{
      if(entries.some(x=>x.isIntersecting)){observer?.disconnect();void start();}
    },{rootMargin:'480px'}):undefined;
    if(observer&&section.current)observer.observe(section.current);else void start();
    return ()=>{observer?.disconnect();controller.abort();};
  },[slug,attempt]);
  const sets=data?.looks??null;
  const active=sets?.[index];
  if(sets&&!active)return null;
  const all=data?.anchor&&active?[data.anchor,...active.pieces]:[];
  const key=showModel&&data?fittingFiles(all,data.male,data.fitted).join('|'):'';
  return <section ref={section} className={css.mini} aria-label="Outfit suggestions">
    <div className={css.line}><h2>Complete the look</h2>
      <Link prefetch={false} href={outfitUrl(slug,active?.mode||'Everyday',active?.pieces.map(p=>p.slug))}>Edit and save this look ↗</Link>
    </div>
    {failed?<button type="button" onClick={()=>{fail(false);retry(n=>n+1);}}>Retry outfit suggestions</button>:active&&sets?<>
      <div className={css.tabs} role="group" aria-label="Outfit occasion">
        {sets.map((set,i)=><button key={set.mode} aria-pressed={index===i} onClick={()=>select(i)}>{set.mode}</button>)}
      </div>
      {data?.anchor&&<button type="button" aria-pressed={showModel} className={css.previewToggle} onClick={()=>setShowModel(v=>!v)}>{showModel?'Hide illustrative preview':'Optional illustrative 3D model'}</button>}
      {showModel&&data?.anchor&&<div className={css.tryOn} aria-label="3D outfit preview">
        <div className={css.tryOnCopy}>
          <h3>See the look in 3D</h3>
          <p>Rotate the model or choose another occasion. Open the atelier to swap pieces and save your look.</p>
          <Link prefetch={false} href={outfitUrl(data.anchor.slug,active.mode,active.pieces.map(p=>p.slug))+'&view=studio'}>Open the 3D atelier ↗</Link>
        </div>
        <div className={css.tryOnModel}><LiveReference key={key||'study'} all={all} male={data.male} available={data.fitted} compact/></div>
      </div>}
      <div className={css.shelf}>{active.pieces.map(p=><Link key={p.slug} href={'/product/'+p.slug} prefetch={false}>
        <div>{missing.includes(p.image)?<span className={css.unavailable}>Photo unavailable</span>:<img src={p.image} alt={p.name} loading="lazy" width="350" height="430" referrerPolicy="no-referrer" onError={()=>setMissing(prev=>[...prev,p.image])}/>}</div>
        <strong>{roleNames[p.role]}</strong><span>{p.name}</span>
      </Link>)}</div>
    </>:<p>Choosing pieces to wear with this item…</p>}
  </section>;
}
