'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {type Piece, type Wardrobe, type Occasion, roleNames, clothing, swatches, outfitUrl} from '@/lib/wardrobe';
import {fittingFiles} from '@/lib/fitted-outfit';
import {looks,referenceFor} from '../showroom/catalogue-photos';
import LookModel from './LookModel';
import LiveReference from './LiveReference';
import FashionSearch from './FashionSearch';
import {personalPicks} from '@/lib/closet';
import {getRecent} from '@/lib/recently-viewed';
import {getSaved} from '@/lib/wishlist';
import PersonalRail from './PersonalRail';
import {SaveLook,useLooks} from './SavedLooks';
import css from './Looks.module.css';

function Picture({item,priority=false}:{item:Piece;priority?:boolean}){
  const [broken,setBroken]=useState(false);
  return broken?<span className={css.unavailable}>{roleNames[item.role]}<br/>Photo unavailable</span>:
    <img src={item.image} alt={item.name} referrerPolicy="no-referrer" loading={priority?'eager':'lazy'}
      decoding="async" width={420} height={530} onError={()=>setBroken(true)}/>;
}
function ChangeIcon(){return <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M4 8h15l-4-4M20 16H5l4 4"/></svg>;}
type Choices = Record<string,number[]>;
export default function LookBoard({data,initial,available=[],initialFocus}:{initialFocus?:string;data:Wardrobe;initial:Occasion;available?:string[]}){
  const {anchor,ensembles,market}=data;
  const [mode,changeMode]=useState(initial);
  const [choices,setChoices]=useState<Choices>({});
  const [pins,setPins]=useState<string[]>([]);
  const [edit,setEdit]=useState(-1);
  const modal=useRef<HTMLDialogElement>(null);
  const [message,tell]=useState('');
  const [link,setLink]=useState('');
  const [undo,setUndo]=useState<number[]|null>(null);
  // Search results join this board without navigating away and losing locks or undo.
  const [extras,addExtras]=useState<Record<string,Piece[]>>({});
  const basePlan=ensembles.find(p=>p.mode===mode)!;
  const plan={...basePlan,slots:basePlan.slots.map((s,i)=>({...s,options:[...s.options,...(extras[mode+i]||[])]}))};
  const preview=useRef<HTMLDivElement>(null);
  const current=plan.slots.map((_,i)=>choices[mode]?.[i]??0);
  const picks=plan.slots.map((s,i)=>s.options[current[i]]);
  const all=[anchor,...picks];
  const slugs=picks.map(p=>p.slug);
  const url=outfitUrl(anchor.slug,mode,slugs);
  const slot=plan.slots[edit];
  const colours=Array.from(new Set(all.map(p=>p.shade).filter(Boolean)));
  const [focus,focusOn]=useState(()=>Math.max(0,all.findIndex(p=>p.slug===initialFocus)));
  const [view,setView]=useState<'study'|'model'|'photos'>('study');
  const saved=useLooks();
  const base=all.find(p=>clothing.includes(p.role))??anchor;
  const look=referenceFor(base.role,data.male,base.name);
  const photo=looks[look];
  function personalise(){
    const hearts=getSaved(),recent=getRecent();
    if(!hearts.length&&!recent.length&&!saved.length){tell('Heart a favourite piece or save a look first.');return;}
    const next=personalPicks(plan.slots,current,locked,hearts,recent,saved);
    if(next.every((v,i)=>v===current[i])){tell('No closer match in the available options. Try a different occasion.');return;}
    update(next,'Matched your saves and recently viewed colours. Pinned pieces stayed in place.');
  }
  const canMix=plan.slots.some(s=>s.options.length>1);
  const locked=(i:number)=>pins.includes(mode+i);
  const canRemix=plan.slots.some((s,i)=>s.options.length>1&&!locked(i));
  function togglePin(i:number){
    const id=mode+i;
    setPins(prev=>prev.includes(id)?prev.filter(p=>p!==id):[...prev,id]);
    tell(locked(i)?'This piece will change on remix.':'This piece will stay when you remix.');
    setUndo(null);
  }
  useEffect(()=>{
    if(!slot || !modal.current)return;
    const dialog=modal.current;
    dialog.showModal();
    const old=document.body.style.overflow;document.body.style.overflow='hidden';
    return ()=>{dialog.close();document.body.style.overflow=old;};
  },[slot]);
  function update(next:number[],reason:string,back=false){
    const changed=next.findIndex((v,i)=>v!==current[i]);
    focusOn(changed<0?-1:changed+1);
    setUndo(back?null:current);
    setChoices(prev=>({...prev,[mode]:next}));
    setEdit(-1);tell(reason);setLink('');
    if(window.matchMedia('(max-width: 860px)').matches){
      requestAnimationFrame(()=>requestAnimationFrame(()=>preview.current?.scrollIntoView({
        block:'center',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'
      })));
    }
  }
  const [foundAssets,setFoundAssets]=useState<string[]>([]);
  const inventory=available.concat(foundAssets);
  function chooseFound(piece:Piece,assets:string[]){
    setFoundAssets(prev=>[...new Set([...prev,...assets])]);
    if(!slot)return;
    let index=slot.options.findIndex(p=>p.slug===piece.slug);
    if(index<0){
      index=slot.options.length;
      addExtras(prev=>({...prev,[mode+edit]:[...(prev[mode+edit]||[]),piece]}));
    }
    update(current.map((v,i)=>i===edit?index:v),'Selected '+piece.name+'.');
  }
  async function copy(){
    const value=new URL(url,window.location.origin).href;
    try{await navigator.clipboard.writeText(value);tell('Look link copied.');setLink('');}
    catch{setLink(value);tell('Select the link to copy it.');}
  }
  return <>
    <section className={css.board} aria-label="Outfit builder">
      <header className={css.intro}>
        <div className={css.kicker}>The outfit atelier</div>
        <h1>Complete the <em>look</em></h1>
        <p>One piece, four ways to wear it. Choose an occasion, then swap the details. {data.starters.length>0&&<a href="#start">Choose another piece ↓</a>}</p>
        <Link target="_blank" rel="noopener" prefetch={false} className={css.demoLink} href="/looks/maison-edit">Try on 81 looks <span>Maison Edit demo ↗</span></Link>
      </header>
      <div className={css.tabs} role="group" aria-label="Occasion">
        {ensembles.map(e=><button key={e.mode} type="button" aria-pressed={mode===e.mode}
          onClick={()=>{focusOn(0);changeMode(e.mode);setUndo(null);tell('');setLink('');}}>{e.mode}</button>)}
      </div>
      <div className={css.composition} ref={preview}>
        <div className={css.previewBar} role="group" aria-label="Preview mode">
          <button className={css.previewToggle} aria-pressed={view==='study'} onClick={()=>setView('study')}>3D style</button>
          <button className={css.previewToggle} aria-pressed={view==='model'} onClick={()=>setView('model')}>Model image</button>
          <button className={css.previewToggle} aria-pressed={view==='photos'} onClick={()=>setView('photos')}>Product photos</button>
        </div>
        {view!=='photos'?<><div className={css.styled}>
          {view==='model'?<>
            <div className={css.modelWrap}><LookModel pieces={all.filter(p=>!p.image.startsWith('/studio/photo-pending.svg'))} male={data.male} occasion={mode}/></div>
            <p className={css.liveNote}>Photo collage · Placement and scale are illustrative. Unverified photos are omitted.</p>
          </>:
          <LiveReference key={fittingFiles(all,data.male,inventory).join('|')||(data.male?'form':'bordeaux')}
            all={all} male={data.male} available={inventory} photo={photo} focus={focus}/>}
          <div className={css.miniStrip} aria-label="Selected pieces" role="group">
            {all.map((p,i)=>i>0?
              <button key={p.slug} type="button" aria-label={'Swap '+roleNames[p.role]} onClick={()=>setEdit(i-1)}>
                <Picture item={p}/><ChangeIcon/>
              </button>:
              <Link key={p.slug} prefetch={false} aria-label={'View '+p.name} href={'/product/'+p.slug}><Picture item={p}/></Link>)}
          </div>
        </div>

        </>:<div className={css.gallery} data-size={all.length}>
          {all.map((piece,i)=><div key={piece.slug} className={css.tile}>
            <Link href={'/product/'+piece.slug} prefetch={false} aria-label={'View '+piece.name}>
              <Picture item={piece} priority/>
              <span className={css.tag}>{i===0?'Your piece':roleNames[piece.role]}</span>
            </Link>
            {i>0&&<button type="button" aria-label={'Swap '+plan.slots[i-1].label} onClick={()=>setEdit(i-1)}><ChangeIcon/></button>}
          </div>)}
        </div>}
        <div className={css.caption}>
          <div className={css.palette} aria-label={'Outfit colours '+colours.join(', ')}>{colours.map(colour=><i key={colour} title={colour} style={{backgroundColor:swatches[colour]}}/>)}</div>
          <span>{market} · {all.length} {all.length===1?'piece':'pieces'}</span>
        </div>
      </div>
      <div className={css.details}>
        {plan.slots.length>0?<><p className={css.note}>{plan.note}</p>
          <div className={css.actions}>
            {canMix&&<button className={css.remix} disabled={!canRemix} onClick={()=>update(plan.slots.map((s,i)=>locked(i)?current[i]:(current[i]+1)%s.options.length),'Remixed the unpinned pieces.')}><ChangeIcon/>Remix</button>}
            <SaveLook value={{slug:anchor.slug,name:anchor.name,mode,picks:slugs}} feedback={tell}/>
            <button onClick={copy}>Copy link</button>
          </div>
          {canMix&&<div className={css.personalRow}><button type="button" className={css.personal} disabled={!canRemix} onClick={personalise}>Style for me</button>
            <span>Use my saves and recently viewed colours</span></div>}
          {link&&<input aria-label="Look link" readOnly value={link} onFocus={e=>e.currentTarget.select()} className={css.copy}/>}
          <div className={css.feedback} role="status">{message}{undo&&<button onClick={()=>update(undo,'Restored the previous combination.',true)}>Undo</button>}</div>
          {!data.restored&&<p>Some saved items are no longer available together. Showing current alternatives.</p>}
        </>:<p className={css.note}>No matching pieces in this market yet. Try a different starting piece below.</p>}
        <div className={css.line}><h2>Shop the pieces</h2><Link href="/saved#saved-looks">Saved looks ↗</Link></div>
        <ol className={css.list}>
          {all.map((p,i)=><li key={p.slug}>
            <Link href={'/product/'+p.slug} prefetch={false}>
              <span className={css.order}>0{i+1}</span><span><small>{roleNames[p.role]}</small>{p.name}</span>
            </Link>
            {i>0?
            <div className={css.controls}>
              <button type="button" aria-label={'Pin '+plan.slots[i-1].label+' for remix'} aria-pressed={locked(i-1)} onClick={()=>togglePin(i-1)}>{locked(i-1)?'Pinned':'Pin'}</button>
              <button type="button" onClick={()=>setEdit(i-1)} aria-label={'Change '+plan.slots[i-1].label}>Swap</button>
            </div>:
            <Link className={css.open} href={'/product/'+p.slug} prefetch={false}>View ↗</Link>}
          </li>)}
        </ol>
        <p className={css.disclosure}>Each item opens its own product page. Check size, stock and current price with the retailer. We may earn a commission.</p>
      </div>
    </section>
    <FashionSearch mode={mode}/>
    <PersonalRail skip={anchor.slug} mode={mode}/>
    {data.starters.length>0&&<section className={css.more} id="start">
      <div className={css.line}><h2>Start with another piece</h2><Link href="/products?category=fashion">All fashion ↗</Link></div>
      <div className={css.scroll}>{data.starters.map(p=><Link key={p.slug} href={outfitUrl(p.slug,mode)} prefetch={false}>
        <div><Picture item={p}/></div><strong>{roleNames[p.role]} ↗</strong><span>{p.name}</span>
      </Link>)}</div>
    </section>}
    {slot&&<dialog className={css.modal} ref={modal} onCancel={()=>setEdit(-1)}
      aria-label={'Swap '+slot.label} onClick={e=>{if(e.target===e.currentTarget)setEdit(-1);}}>
      <div>
        <div className={css.line}><h2>Choose {slot.label.toLowerCase()}</h2><button aria-label="Close options" onClick={()=>setEdit(-1)}>×</button></div>
        <p>Keep the rest of your look as it is.</p>
        <FashionSearch key={slot.label} mode={mode} anchor={anchor.slug} slot={slot.label}
          male={data.male} onPick={chooseFound} picks={slugs.filter((_,i)=>i!==edit)} exclude={all.map(p=>p.image)}/>
        <div className={css.alternatives}>{slot.options.map((p,index)=><button key={p.slug} aria-pressed={index===current[edit]} onClick={()=>{
          if(index===current[edit]){setEdit(-1);return;}
          update(current.map((v,i)=>i===edit?index:v),'Updated '+slot.label.toLowerCase()+'.');
        }}><div><Picture item={p}/></div><small>{index===current[edit]?'Selected':'Use this piece'}</small><span>{p.name}</span></button>)}</div>
      </div>
    </dialog>}
  </>;
}
