'use client';
import dynamic from 'next/dynamic';
import {useCallback,useState} from 'react';
import {fittingFiles,heightFor} from '@/lib/fitted-outfit';
import {roleNames,type Piece} from '@/lib/wardrobe';
import ReferencePhoto from '../showroom/ReferencePhoto';
import css from './Looks.module.css';

const FittedView=dynamic(()=>import('./FittedView'),{ssr:false});

export default function LiveReference({all,male,available,photo,focus}:{
  all:Piece[];male:boolean;available:string[];photo:{image:string;title:string};focus:number;
}){
  // Parent keys this component on the full selection. Old async loads cannot paint a new look.
  const [files]=useState(()=>fittingFiles(all,male,available));
  const [ready,setReady]=useState(false);
  const show=useCallback(()=>setReady(true),[]);
  const item=all[focus];
  const title=all.map(p=>p.name).join(', ');
  const [broken,setBroken]=useState(false);
  return <>
    <div className={css.fitting} data-selection={all.map(p=>p.slug).join(',')}>
      {!ready&&<ReferencePhoto src={photo.image} title={photo.title} priority/>}
      {files.length>0&&<FittedView files={files} title={title} onReady={show}/>}
      {!ready&&item&&<a className={css.inset} href={'/product/'+item.slug}
        style={{top:Math.max(19,Math.min(81,heightFor(item.role)))+'%'}} aria-label={'View selected '+item.name}>
        {!broken&&<img src={item.image} alt={item.name} onError={()=>setBroken(true)} referrerPolicy="no-referrer"/>}
        <span>{broken?item.name:roleNames[item.role]}</span>
      </a>}
    </div>
    <span className={css.liveNote} role="status">{ready?'Fitted preview · '+title:
      (item?'Selected '+roleNames[item.role].toLowerCase()+' · '+item.name+'. ':'')+'The portrait shows a similar outfit. Product photos show your selections.'}</span>
  </>;
}
