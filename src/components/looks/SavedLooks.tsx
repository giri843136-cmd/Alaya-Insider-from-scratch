'use client';
import {useSyncExternalStore} from 'react';
import Link from 'next/link';
import {validSlug,occasionOf, outfitUrl,type Occasion} from '@/lib/wardrobe';
import styles from './Looks.module.css';

const key='alaya.looks.v1';
type Save={slug:string;mode:Occasion;name:string;picks:string[]};
function subscribe(notify:()=>void){
  window.addEventListener(key,notify);
  window.addEventListener('storage',notify);
  return ()=>{window.removeEventListener(key,notify);window.removeEventListener('storage',notify);};
}
function snapshot(){try{return localStorage.getItem(key)||'';}catch{return '';}}
function useLooks():Save[]{
  const raw=useSyncExternalStore(subscribe,snapshot,()=>'');
  try{
    const rows=JSON.parse(raw);
    return Array.isArray(rows)?rows.filter(s=>s && validSlug(s.slug) && typeof s.name==='string' &&
      occasionOf(s.mode)===s.mode && Array.isArray(s.picks)&&s.picks.length<=4&&s.picks.every(validSlug)).slice(0,40):[];
  }catch{return [];}
}
const id=(item:Save)=>outfitUrl(item.slug,item.mode,item.picks);
function store(next:Save[]){
  try{
    localStorage.setItem(key,JSON.stringify(next));
    window.dispatchEvent(new Event(key));
    return true;
  }catch{return false;}
}
export function SaveLook({value,feedback}:{value:Save;feedback:(s:string)=>void}){
  const all=useLooks();
  const saved=all.some(row=>id(row)===id(value));
  function toggle(){
    if(!saved && all.length>=40){feedback('Your 40 saved looks are full. Remove a look to save another.');return;}
    const next=saved?all.filter(row=>id(row)!==id(value)):[value,...all];
    feedback(store(next)?saved?'Removed from saved looks.':'Saved on this device. Find this outfit in Saved items.':'Storage is unavailable. Use Copy link to keep your look.');
  }
  return <button type="button" className={styles.save} aria-pressed={saved} onClick={toggle}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill={saved?'currentColor':'none'} stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M5 3h14v18l-7-5-7 5z"/></svg>
    {saved?'Saved':'Save look'}
  </button>;
}
export default function SavedLooks({showEmpty=false}:{showEmpty?:boolean}){
  const all=useLooks();
  if(!all.length&&!showEmpty)return null;
  return <section className={styles.library} id="saved-looks">
    <div className={styles.line}><h2>Saved looks</h2><Link prefetch={false} href="/looks">Build an outfit ↗</Link></div>
    {all.length?all.map(item=><div className={styles.record} key={id(item)}>
      <Link prefetch={false} href={id(item)}><span>{item.mode} · {item.picks.length+1} pieces</span>{item.name}</Link>
      <button aria-label={'Remove '+item.name+' from saved looks'} onClick={()=>store(all.filter(v=>id(v)!==id(item)))}>Remove</button>
    </div>):<p>Save an outfit to revisit the combination here. Individual hearts stay in your product list.</p>}
  </section>;
}
