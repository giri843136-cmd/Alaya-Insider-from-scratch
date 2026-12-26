'use client';
import dynamic from 'next/dynamic';
import {Component,useCallback,useEffect,useRef,useState,type ReactNode} from 'react';
import {fittingFiles} from '@/lib/fitted-outfit';
import {type Piece} from '@/lib/wardrobe';
import css from './Looks.module.css';

const FittedView=dynamic(()=>import('./FittedView'),{ssr:false});

// Keep the rest of the shop usable even if a cached page loses its WebGL chunk.
class ViewerBoundary extends Component<{children:ReactNode;fail:()=>void}>{
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  componentDidCatch(){this.props.fail();}
  render(){return this.state.failed?null:this.props.children;}
}

export default function LiveReference({all,male,available,compact=false}:{
  all:Piece[];male:boolean;available:string[];compact?:boolean;
}){
  // The parent keys by the complete rig. A generated scene survives piece swaps.
  const [files]=useState(()=>fittingFiles(all,male,available));
  const [status,setStatus]=useState<'loading'|'ready'|'failed'>('loading');
  const [attempt,retry]=useState(0);
  const show=useCallback(()=>setStatus('ready'),[]);
  const fallback=useCallback(()=>setStatus('failed'),[]);
  const title=all.map(p=>p.name).join(', ');
  const exact=files.length>0;
  const canvasRoot=useRef<HTMLDivElement>(null);
  const [broken,setBroken]=useState<string[]>([]);
  const photo=all.find(p=>p.image&&!broken.includes(p.image)&&!p.image.includes('photo-pending.svg'));
  useEffect(()=>{
    if(status!=='loading')return;
    const timer=setTimeout(fallback,60000);
    return ()=>clearTimeout(timer);
  },[status,fallback,attempt]);
  return <>
    <div ref={canvasRoot} className={css.fitting} data-selection={all.map(p=>p.slug).join(',')} aria-busy={status==='loading'}>
      {status==='ready'&&<button type="button" className={css.resetCamera} onClick={()=>{
        canvasRoot.current?.querySelector('canvas')?.dispatchEvent(new KeyboardEvent('keydown',{key:'Home'}));
      }}>Reset view</button>}
      {status==='loading'&&<div className={css.loading3d} role="status"><span/>Loading 3D model…</div>}
      {status==='failed'?<div className={css.failed3d}>
        {photo&&<img src={photo.image} alt={photo.name} referrerPolicy="no-referrer" onError={()=>setBroken(old=>[...old,photo.image])}/>}
        <p role="status">3D couldn’t load. Check that WebGL is enabled.</p>
        <button type="button" onClick={()=>{retry(n=>n+1);setStatus('loading');}}>Retry 3D</button>
      </div>:<ViewerBoundary key={attempt} fail={fallback}>
        <FittedView files={files} male={male} lite={compact||attempt>0} stylePieces={exact?undefined:all}
          title={(exact?'Fitted preview':'Generated 3D outfit')+' · '+title} onReady={show} onFailure={fallback}/>
      </ViewerBoundary>}
    </div>
    {status==='ready'&&<span className={css.liveNote}>
      Drag to rotate · Pinch to zoom · Double-click for detail
      {!exact&&<small>Generated preview. Cut, print and fit are estimates.</small>}
    </span>}
  </>;
}
