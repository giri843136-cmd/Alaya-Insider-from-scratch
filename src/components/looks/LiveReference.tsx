'use client';
import dynamic from 'next/dynamic';
import {useCallback,useState,useRef} from 'react';
import {fittingFiles,heightFor} from '@/lib/fitted-outfit';
import {roleNames,type Piece} from '@/lib/wardrobe';
import ReferencePhoto from '../showroom/ReferencePhoto';
import css from './Looks.module.css';

const FittedView=dynamic(()=>import('./FittedView'),{ssr:false});

export default function LiveReference({all,male,available,photo,focus}:{
  all:Piece[];male:boolean;available:string[];photo:{image:string;title:string};focus:number;
}){
  // Fitted files determine the key. The template scene survives swaps.
  const [files]=useState(()=>fittingFiles(all,male,available));
  const [ready,setReady]=useState(false);
  const show=useCallback(()=>setReady(true),[]);
  const item=all[focus];
  const title=all.map(p=>p.name).join(', ');
  const [broken,setBroken]=useState('');
  const [failed,fail]=useState(false);
  const fallback=useCallback(()=>{setReady(false);fail(true);},[]);
  const exact=files.length>0;
  const canvasRoot=useRef<HTMLDivElement>(null);
  const pending=item?.image.startsWith('/studio/photo-pending.svg');
  return <>
    <div ref={canvasRoot} className={css.fitting} data-selection={all.map(p=>p.slug).join(',')}>
      {ready&&<button type="button" className={css.resetCamera} onClick={()=>{
        canvasRoot.current?.querySelector('canvas')?.dispatchEvent(new KeyboardEvent('keydown',{key:'Home'}));
      }}>Reset view</button>}
      {!ready&&<ReferencePhoto src={photo.image} title={photo.title} priority/>}
      {!failed&&<FittedView files={files} male={male} stylePieces={exact?undefined:all}
        title={(exact?'Fitted preview':'Generated 3D outfit')+' · '+title} onReady={show} onFailure={fallback}/>}
      {(!ready||!exact)&&item&&<a className={css.inset} href={'/product/'+item.slug}
        style={{top:Math.max(19,Math.min(81,heightFor(item.role)))+'%'}} aria-label={'View selected '+item.name}>
        {broken!==item.image&&<img key={item.image} src={item.image} alt={item.name} onError={()=>setBroken(item.image)} referrerPolicy="no-referrer"/>}
        <span>{broken===item.image||pending?item.name:roleNames[item.role]}</span>
      </a>}
    </div>
    <span className={css.liveNote} role="status">
      {ready&&exact?'Fitted preview · '+title:<>
        <strong>{ready?(male?'3D display form':'Bordeaux · 3D style study'):'Style reference'}</strong>
        {item?' · '+item.name+'. ':''}
        {pending?'Photo pending verification. ':''}
        {ready?'Generated from product details and available fabric samples. Cut, print and fit are estimates. Drag to turn, pinch to zoom or double-click a detail.':
          'The portrait shows a similar outfit.'}
      </>}
    </span>
  </>;
}
