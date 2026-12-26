'use client';

import {useEffect,useRef} from 'react';
import {usePathname} from 'next/navigation';
import {useReportWebVitals} from 'next/web-vitals';
import {itemMetrics,publicFunnelId,recordShoppingEvent,searchMetrics} from '@/lib/shopping-metrics';

function report(metric:Parameters<Parameters<typeof useReportWebVitals>[0]>[0]){
  if(['LCP','INP','CLS','TTFB'].includes(metric.name))
    recordShoppingEvent('web_vital',{metric_name:metric.name,metric_value:metric.value,rating:metric.rating,viewport:window.innerWidth<768?'mobile':'desktop'});
}

export default function ShoppingMetrics(){
  const path=usePathname();
  // Public search responses omit internal IDs. Carry the selected path in
  // memory only and resolve it against the destination on same-tab navigation.
  const pending=useRef<{from:string;to:string;until:number}|null>(null);
  useReportWebVitals(report);
  useEffect(()=>{
    if(!path||path.startsWith('/admin'))return;
    const seen=new Set<string>();
    const searches=new WeakSet<HTMLElement>();
    let frame=0;
    const inspect=()=>{
      // Next can commit the incoming DOM before disposing the previous
      // route's observer. Only the destination observer may log its view.
      if(location.pathname!==path)return;
      if(path.startsWith('/product/'))document.querySelectorAll<HTMLElement>('[data-product-view]').forEach(element=>{
        if(!element.getClientRects().length)return;
        const id=element.dataset.productView;
        const funnel=publicFunnelId(element.dataset.productFunnel);
        const selected=pending.current;
        if(selected && selected.to===path.replace(/\/$/,'') && path===location.pathname && selected.to==='/product/'+element.dataset.productFunnel){
          const data=itemMetrics(element.dataset.productFunnel,selected.from);
          if(selected.until<Date.now() || (data&&recordShoppingEvent('select_item',data)))pending.current=null;
        }
        if(id&&/^[a-z0-9_-]{1,80}$/i.test(id)&&funnel&&!seen.has(id)&&
          recordShoppingEvent('view_item',{item_id:id,funnel_item_id:funnel,items:[{item_id:funnel}]}))seen.add(id);
      });
      if(path!=='/search')return;
      document.querySelectorAll<HTMLElement>('[data-shopping-search]').forEach(element=>{
        if(searches.has(element))return;
        const data=searchMetrics({count:element.dataset.shoppingSearch,photos:element.dataset.shoppingPhotos,
          scoped:element.dataset.shoppingScoped,fuzzy:element.dataset.shoppingFuzzy});
        const currency=element.dataset.shoppingBudget;
        if(data&&recordShoppingEvent('shopping_search_results',{...data,budget_currency:currency==='INR'||currency==='USD'?currency:'none'}))searches.add(element);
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
        const destination=href.pathname.replace(/\/$/,'');
        pending.current=null;
        if(selected&&destination!=='/product/'+selected)return;
        const data=itemMetrics(selected,path);
        if(data&&recordShoppingEvent('select_item',data))return;
        if(!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey&&event.button===0&&
          anchor.target!=='_blank'&&localStorage.getItem('alaya.consent')==='granted'){
          pending.current={from:path,to:destination,until:Date.now()+15000};
        }
      }catch{/* Never impede navigation. */}
    };
    document.addEventListener('click',click,true);
    return ()=>{clearTimeout(timer);watch.disconnect();if(frame)cancelAnimationFrame(frame);
      window.removeEventListener('alaya-ga-ready',schedule);document.removeEventListener('click',click,true);};
  },[path]);
  return null;
}
