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
    record('web_vital',{metric_name:metric.name,metric_value:metric.value,rating:metric.rating,viewport:window.innerWidth<768?'mobile':'desktop',page_group:window.location.pathname.match(/^\/(product|search|products|buying-guides|collections|looks|compare)(?:\/|$)/)?.[1]||'other'});
}

export default function ShoppingMetrics(){
  const path=usePathname();
  useReportWebVitals(report);
  useEffect(()=>{
    if(!path || path.startsWith('/admin'))return;
    const seen=new Set<string>();
    const lists=new WeakSet<Element>();
    function select(e:MouseEvent){
      if(!(e.target instanceof Element))return;
      const card=e.target.closest('a[href^="/product/"]')?.closest<HTMLElement>('#search-results [data-catalogue-id]');
      const id=card?.dataset.catalogueId;
      if(id&&/^[a-z0-9_-]{1,80}$/i.test(id))record('select_item',{item_list_id:'search',items:[{item_id:id}]});
    }
    document.addEventListener('click',select,true);
    const inspect=()=>{
      const list=document.querySelector<HTMLElement>('#search-results [data-search-count]');
      if(list&&!lists.has(list)){
        lists.add(list);
        const items=Array.from(list.querySelectorAll<HTMLElement>('[data-catalogue-id]'))
          .map(el=>el.dataset.catalogueId).filter(id=>id&&/^[a-z0-9_-]{1,80}$/i.test(id)).slice(0,24).map(item_id=>({item_id}));
        record('view_item_list',{item_list_id:'search',result_count:Number(list.dataset.searchCount),budget_currency:list.dataset.searchBudget||'none',items});
      }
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
    return ()=>{clearTimeout(timer);watch.disconnect();document.removeEventListener('click',select,true);};
  },[path]);
  return null;
}
