'use client';
import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {mergeLooks,lookId,packLooks,unpackLooks,type SavedLook} from '@/lib/closet';
import {type Piece} from '@/lib/wardrobe';
import css from './Looks.module.css';

export async function loadPieces(slugs:string[],signal?:AbortSignal):Promise<Piece[]>{
  const items:Piece[]=[];
  const unique=Array.from(new Set(slugs));
  // Keep requests short enough for common reverse proxies.
  for(let i=0;i<unique.length;i+=12){
    const q=new URLSearchParams({wardrobe:unique.slice(i,i+12).join(',')});
    const response=await fetch('/api/looks?'+q,{signal,cache:'no-store'});
    if(!response.ok)throw Error('Unavailable');
    const {pieces}=await response.json();
    if(!Array.isArray(pieces))throw Error('Invalid response');
    items.push(...pieces);
  }
  return items;
}

function subscribe(cb:()=>void){
  window.addEventListener('hashchange',cb);
  return ()=>window.removeEventListener('hashchange',cb);
}
const snapshot=()=>location.hash.startsWith('#closet-v1=')?location.hash:'';
function dismiss(){
  history.replaceState(null,'',location.pathname+location.search+'#saved-looks');
  dispatchEvent(new Event('hashchange'));
}

function Receive({hash,save,all}:{hash:string;save:(rows:SavedLook[])=>boolean;all:SavedLook[]}){
  const ref=useRef<HTMLDivElement>(null);
  const keys=unpackLooks(hash);
  const [message,report]=useState('');
  const [busy,setBusy]=useState(false);
  const [preview,show]=useState<SavedLook[]>();
  const [done,finish]=useState(false);
  useEffect(()=>{ref.current?.scrollIntoView({block:'center'});},[]);
  async function check(){
    setBusy(true);
    try{
      const pieces=await loadPieces(keys.map(k=>k.slug));
      const rows=keys.flatMap(k=>{
        const p=pieces.find(x=>x.slug===k.slug);
        return p?[{...k,name:p.name}]:[];
      });
      show(rows);
      report(rows.length<keys.length?(keys.length-rows.length)+' starting pieces unavailable.':'');
    }catch{report('Could not check these pieces. Please try again.');}
    finally{setBusy(false);}
  }
  function add(){
    const {next,count,full}=mergeLooks(all,preview||[]);
    if(count&&!save(next)){report('Storage is blocked. Keep the original link and try again.');return;}
    finish(true);
    report((count?count+' saved on this device.':full?'No space for new looks.':'Already saved on this device.')+
      (full?' '+full+' left out. Remove a look to make space.':''));
  }
  return <div ref={ref} className={css.transfer}>
    <h3>{keys.length?'Incoming outfits':'Invalid transfer link'}</h3>
    {!done&&!!keys.length&&<p>Review {keys.length} {keys.length===1?'outfit':'outfits'} before adding to this device. Existing looks stay saved. Missing pieces may be replaced when opened.</p>}
    {!done&&preview?.map(p=><p key={lookId(p)}>{p.mode} · {p.name}</p>)}
    <div role="status">{message}</div>
    {!done&&!!keys.length&&!preview&&<button disabled={busy} onClick={check}>{busy?'Checking…':'Review looks'}</button>}
    {!done&&!!preview?.length&&<button onClick={add}>Add to saved looks</button>}
    <button onClick={dismiss}>{done?'Done':'Dismiss'}</button>
  </div>;
}

export default function Transfer({all,save}:{all:SavedLook[];save:(rows:SavedLook[])=>boolean}){
  const hash=useSyncExternalStore(subscribe,snapshot,()=>'');
  const [selected,choose]=useState<string[]|null>(null);
  const [notice,tell]=useState('');
  const [qr,draw]=useState('');
  const selectedLooks=all.filter(s=>selected?.includes(lookId(s)));
  const payload=packLooks(selectedLooks);
  const url=payload?location.origin+'/saved'+payload:'';
  useEffect(()=>{
    let cancelled=false;
    if(!url||url.length>1100)return;
    import('qrcode').then(q=>q.toDataURL(url,{width:460,margin:4,errorCorrectionLevel:'M'}))
      .then(image=>{if(!cancelled)draw(image);}).catch(()=>{if(!cancelled)tell('Use the transfer link instead.');});
    return ()=>{cancelled=true;};
  },[url]);
  function change(ids:string[]|null){choose(ids);tell('');draw('');}
  async function copy(){
    try{await navigator.clipboard.writeText(url);tell('Link copied. Open it on your other device.');}
    catch{tell('Select the link below and copy it manually.');}
  }
  if(hash)return <Receive key={hash} hash={hash} all={all} save={save}/>;
  if(!all.length)return null;
  if(!selected)return <button className={css.send} onClick={()=>change([lookId(all[0])])}>Transfer looks to another device ↗</button>;
  return <div className={css.transfer}>
    <h3>Take your outfits with you</h3>
    <p>Select looks, then scan the code or open the link on your other device. Anyone with the link can view this copy. Later changes stay on each device.</p>
    <button onClick={()=>change(selectedLooks.length===all.length?[]:all.map(lookId))}>{selectedLooks.length===all.length?'Clear selection':'Select all'}</button>
    <button onClick={()=>change(null)}>Close</button>
    <div className={css.checks}>{all.map(item=>{
      const key=lookId(item);
      return <label key={key}><input type="checkbox" checked={selected.includes(key)}
        onChange={e=>change(e.target.checked?[...selected,key]:selected.filter(x=>x!==key))}/>{item.mode} · {item.name}</label>;
    })}</div>
    {url&&<>{qr&&url.length<=1100&&<img width="260" height="260" src={qr} alt="Scan to open the selected outfits on another device"/>}
      {url.length>1100&&<p>Choose fewer looks for a QR code, or copy the full link.</p>}
      <button onClick={copy}>Copy transfer link ({selectedLooks.length})</button>
      <input className={css.copy} aria-label="Transfer link" readOnly value={url} onFocus={e=>e.target.select()}/>
    </>}
    <div role="status">{notice}</div>
  </div>;
}
