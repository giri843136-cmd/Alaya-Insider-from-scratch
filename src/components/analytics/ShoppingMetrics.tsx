'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useReportWebVitals } from 'next/web-vitals';

function record(event:string, data:Record<string,unknown>){
  try {
    if(window.localStorage.getItem('alaya.consent')!=='granted'||window.location.pathname.startsWith('/admin'))return;
    const gtag=(window as Window & {gtag?:(...args:unknown[])=>void}).gtag;
    gtag?.('event',event,data);
  } catch { /* Optional analytics never affect the storefront. */ }
}

function report(metric:Parameters<Parameters<typeof useReportWebVitals>[0]>[0]){
  if(['LCP','INP','CLS','TTFB'].includes(metric.name))
    record('web_vital',{metric_name:metric.name,metric_value:metric.value,rating:metric.rating});
}

export default function ShoppingMetrics(){
  const path=usePathname();
  useReportWebVitals(report);
  useEffect(()=>{
    if(!path || path.startsWith('/admin'))return;
    const seen=new Set<string>();
    const inspect=()=>{
      document.querySelectorAll<HTMLElement>('[data-product-view]').forEach(element=>{
        const id=element.dataset.productView;
        if(id&&/^[a-z0-9_-]{1,80}$/i.test(id)&&!seen.has(id)){
          seen.add(id);
          record('view_item',{item_id:id,items:[{item_id:id}]});
        }
      });
    };
    const watch=new MutationObserver(inspect);
    watch.observe(document.body,{childList:true,subtree:true});
    const timer=setTimeout(inspect,400);
    return ()=>{clearTimeout(timer);watch.disconnect();};
  },[path]);
  return null;
}
