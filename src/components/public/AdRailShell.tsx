'use client';

import {useSyncExternalStore} from 'react';
import {usePathname,useSearchParams} from 'next/navigation';
import Script from 'next/script';
import AdRail from './AdRail';
import {AD_RAIL_MEDIA,eligibleAdPage,type AdSettings} from '@/lib/adsense';

const subscribe=(callback:()=>void)=>{
  if(typeof window.matchMedia!=='function')return ()=>{};
  const query=window.matchMedia(AD_RAIL_MEDIA);
  query.addEventListener('change',callback);
  return ()=>query.removeEventListener('change',callback);
};
const current=()=>typeof window.matchMedia==='function'&&window.matchMedia(AD_RAIL_MEDIA).matches;
const server=()=>false;

export default function AdRailShell({config,nonce,children}:{config:AdSettings;nonce?:string;children:React.ReactNode}){
  const path=usePathname();
  const query=useSearchParams();
  const eligible=eligibleAdPage(path,query?.toString());
  const rails=eligible&&(config.active||config.preview);
  const wide=useSyncExternalStore(subscribe,current,server);
  // The shell space is decided by CSS before hydration. Request no ads on a
  // phone, short laptop, unconfigured site or preview. Never refresh ads on
  // scroll, visibility, countdown or a window resize.
  const loadAds=eligible&&config.active&&wide&&!config.preview;
  return <div id="top" className={rails?'ad-shell ad-shell--rails':undefined}>
    {loadAds&&<Script id="alaya-adsense" src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${config.client}`} nonce={nonce} crossOrigin="anonymous" strategy="afterInteractive" />}
    {rails&&<AdRail side="left" client={config.client} slot={config.active?config.left:undefined} preview={config.preview} canRequest={loadAds} />}
    <div className="ad-main">{children}</div>
    {rails&&<AdRail side="right" client={config.client} slot={config.active?config.right:undefined} preview={config.preview} canRequest={loadAds} />}
    {rails&&config.preview&&<div className="ad-preview-ribbon" role="note">Advertisement layout preview only · no advertisements requested · desktop ≥1440 × 760.</div>}
  </div>;
}
