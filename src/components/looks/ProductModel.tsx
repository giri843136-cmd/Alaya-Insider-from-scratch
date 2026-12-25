'use client';
import dynamic from 'next/dynamic';
import {useCallback,useState} from 'react';
const View=dynamic(()=>import('./FittedView'),{ssr:false});
export default function ProductModel({slug,title}:{slug:string;title:string}){
  const [files]=useState(()=>['/api/looks/asset?rig=products&item='+encodeURIComponent(slug)]);
  const [open,show]=useState(false);
  const [status,setStatus]=useState('Loading model…');
  const ready=useCallback(()=>setStatus('Drag to turn · Pinch to zoom'),[]);
  const failed=useCallback(()=>setStatus('3D unavailable. Use the product photos.'),[]);
  return <details onToggle={e=>show(e.currentTarget.open)} className="my-4 rounded-xl border border-line p-3">
    <summary className="cursor-pointer">View this product in 3D</summary>
    {open&&<div className="h-96 [&_canvas]:w-full [&_canvas]:h-full">
      <View files={files} title={title} male={false} onReady={ready} onFailure={failed}/>
    </div>}
    <small role="status">{status}</small>
  </details>;
}
