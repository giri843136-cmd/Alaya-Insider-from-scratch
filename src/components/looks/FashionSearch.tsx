'use client';
import {useRef,useState} from 'react';
import Link from 'next/link';
import {outfitUrl,type Occasion,type Piece} from '@/lib/wardrobe';
import css from './Looks.module.css';

export default function FashionSearch({mode,anchor,slot,picks=[],exclude=[]}:{
  mode:Occasion;anchor?:string;slot?:string;picks?:string[];exclude?:string[];
}){
  const [found,setFound]=useState<Piece[]>([]);
  const [note,setNote]=useState('');
  const pending=useRef<AbortController|null>(null);
  function reset(){pending.current?.abort();setFound([]);setNote('');}
  return <div className={css.find}>
    <form onSubmit={async e=>{
      e.preventDefault();reset();
      const search=String(new FormData(e.currentTarget).get('term')||'').trim();
      if(search.length<2){setNote('Enter at least two characters.');return;}
      const controller=new AbortController();pending.current=controller;
      const url=new URLSearchParams({search,occasion:mode});
      if(anchor&&slot){url.set('piece',anchor);url.set('slot',slot);}
      setNote('Searching…');
      try{
        const res=await fetch('/api/looks?'+url,{signal:controller.signal,cache:'no-store'});
        if(!res.ok)throw Error();
        const {pieces}:{pieces:Piece[]}=await res.json();
        if(controller.signal.aborted)return;
        const options=pieces.filter(p=>!exclude.includes(p.image));
        setFound(options);setNote(options.length?'':'No matching pieces. Try a different name.');
      }catch{if(!controller.signal.aborted)setNote('Search unavailable. Try again shortly.');}
    }}>
      <input name="term" aria-label={'Search '+(slot||'fashion')} placeholder={slot?'Search more '+slot.toLowerCase():'Find a starting piece by name'} onChange={reset} required minLength={2} maxLength={100}/>
      <button>Search</button>
    </form>
    <span role="status">{note}</span>
    {found.map(p=><Link key={p.slug} prefetch={false} href={anchor?outfitUrl(anchor,mode,[...picks,p.slug])+"&focus="+encodeURIComponent(p.slug):outfitUrl(p.slug,mode)}>
      <img width={44} height={48} src={p.image} alt="" referrerPolicy="no-referrer"/>{p.name}
    </Link>)}
  </div>;
}
