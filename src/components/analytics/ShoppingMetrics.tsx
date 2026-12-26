'use client';

import {useEffect} from 'react';
import {usePathname} from 'next/navigation';
import {useReportWebVitals} from 'next/web-vitals';
import {itemMetrics,publicFunnelId,recordShoppingEvent,searchMetrics} from '@/lib/shopping-metrics';

function report(metric:Parameters<Parameters<typeof useReportWebVitals>[0]>[0]){
  if(['LCP','INP','CLS','TTFB'].includes(metric.name))
    recordShoppingEvent('web_vital',{metric_name:metric.name,metric_value:metric.value,rating:metric.rating});
}

export default function ShoppingMetrics(){
  const path=usePathname();
  useReportWebVitals(report);
  useEffect(()=>{
    if(!path||path.startsWith('/admin'))return;
    const seen=new Set<string>();
    const searches=new WeakSet<HTMLElement>();
    let frame=0;
    const inspect=()=>{
      document.querySelectorAll<HTMLElement>('[data-product-view]').forEach(element=>{
        const id=element.dataset.productView;
        const funnel=publicFunnelId(element.dataset.productFunnel);
        if(id&&/^[a-z0-9_-]{1,80}$/i.test(id)&&funnel&&!seen.has(id)&&
          recordShoppingEvent('view_item',{item_id:id,funnel_item_id:funnel,items:[{item_id:funnel}]}))seen.add(id);
      });
      document.querySelectorAll<HTMLElement>('[data-shopping-search]').forEach(element=>{
        if(searches.has(element))return;
        const data=searchMetrics({count:element.dataset.shoppingSearch,photos:element.dataset.shoppingPhotos,
          scoped:element.dataset.shoppingScoped,fuzzy:element.dataset.shoppingFuzzy});
        if(data&&recordShoppingEvent('shopping_search_results',data))searches.add(element);
      });
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;inspect();});};
    const watch=new MutationObserver(schedule);
    watch.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-product-view','data-product-funnel','data-shopping-search','data-shopping-photos','data-shopping-scoped','data-shopping-fuzzy']});
    // GA's script can arrive after the first product/SSR search is visible.
    // Only mark a view as reported once gtag actually receives the event.
    window.addEventListener('alaya-ga-ready',schedule);
    const timer=setTimeout(schedule,400);
    const click=(event:MouseEvent)=>{
      if(!event.isTrusted)return;
      const target=event.target;
      if(!(target instanceof Element))return;
      const anchor=target.closest('a[href]') as HTMLAnchorElement|null;
      const selection=anchor?.closest<HTMLElement>('[data-product-selection]');
      if(!anchor||!selection)return;
      try{
        const href=new URL(anchor.href,location.href);
        if(href.origin!==location.origin||!/^\/product\/[^/]+\/?$/.test(href.pathname))return;
        const selected=selection.dataset.productSelection;
        if(href.pathname.replace(/\/$/,'')!=='/product/'+selected)return;
        const data=itemMetrics(selected,path);
        if(data)recordShoppingEvent('select_item',data);
      }catch{/* Never impede navigation. */}
    };
    document.addEventListener('click',click,true);
    return ()=>{clearTimeout(timer);watch.disconnect();if(frame)cancelAnimationFrame(frame);
      window.removeEventListener('alaya-ga-ready',schedule);document.removeEventListener('click',click,true);};
  },[path]);
  return null;
}
