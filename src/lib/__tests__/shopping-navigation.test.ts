/** @jest-environment jsdom */
import {act,createElement} from 'react';
import {createRoot} from 'react-dom/client';
import ShoppingMetrics from '@/components/analytics/ShoppingMetrics';
let mockPath='/search';
jest.mock('next/navigation',()=>({usePathname:()=>mockPath}));
jest.mock('next/web-vitals',()=>({useReportWebVitals:jest.fn()}));

test('a route transition cannot fire an incoming item view from the old search observer',async()=>{
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
  jest.useFakeTimers();
  localStorage.setItem('alaya.consent','granted');
  const gtag=jest.fn();
  (window as any).gtag=gtag;
  const node=document.createElement('div');
  document.body.append(node);
  const root=createRoot(node);
  history.replaceState({},'',mockPath);
  await act(async()=>root.render(createElement(ShoppingMetrics)));
  const item=document.createElement('div');
  item.dataset.productView='test-123';
  item.dataset.productFunnel='test';
  Object.defineProperty(item,'getClientRects',{value:()=>[{}]});
  history.replaceState({},'','/product/test');
  document.body.append(item);
  const inspect=async()=>act(async()=>{window.dispatchEvent(new Event('alaya-ga-ready'));jest.advanceTimersByTime(500);});
  try{
    await inspect();
    expect(gtag).not.toHaveBeenCalled();
    mockPath='/product/test';
    await act(async()=>root.render(createElement(ShoppingMetrics)));
    await inspect();await inspect();
    expect(gtag).toHaveBeenCalledTimes(1);
    expect(gtag).toHaveBeenCalledWith('event','view_item',expect.objectContaining({item_id:'test-123',funnel_item_id:'test',items:[{item_id:'test'}]}));
  }finally{
    await act(async()=>root.unmount());
    delete (window as any).gtag;
    localStorage.clear();item.remove();node.remove();jest.useRealTimers();
  }
});
