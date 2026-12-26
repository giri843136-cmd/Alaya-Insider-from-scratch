'use client';

import {useEffect,useRef} from 'react';
declare global {interface Window {adsbygoogle?:unknown[]}}
const WIDTH = 160;
const HEIGHT = 600;

/** Fixed-size units outside the shopping column. Hidden on smaller viewports;
 * a hidden element is never pushed to the AdSense queue. */
export default function AdRail({side,client,slot,preview=false,canRequest=false}:{
  side:'left'|'right';client:string;slot?:string;preview?:boolean;canRequest?:boolean;
}){
  const pushed=useRef(false);
  useEffect(()=>{
    if(!canRequest||!slot||preview||pushed.current)return;
    try{
      window.adsbygoogle=window.adsbygoogle||[];
      window.adsbygoogle.push({});
      pushed.current=true;
    }catch{/* Ad blocking cannot interrupt shopping. */}
  },[canRequest,slot,preview]);
  if(!slot&&!preview)return null;
  return <aside className={`ad-rail ad-rail--${side}`} aria-label={`Advertisements, ${side} column`}>
    <div className="ad-rail__sticky">
      <div className="ad-rail__heading">Advertisements</div>
      {slot&&!preview?<ins className="adsbygoogle ad-rail__unit" style={{display:'block',width:WIDTH,height:HEIGHT}} data-ad-client={client} data-ad-slot={slot}/>
      :preview?<div className="ad-rail__placeholder" aria-hidden="true"><span className="ad-rail__label">Preview only</span><span className="ad-rail__size">{WIDTH} × {HEIGHT}</span></div>:null}
    </div>
  </aside>;
}
