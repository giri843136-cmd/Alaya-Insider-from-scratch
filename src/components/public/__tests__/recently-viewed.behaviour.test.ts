/** @jest-environment jsdom */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import RecentlyViewed, { RecordProductView } from '@/components/public/RecentlyViewed';
import { getRecent, recordRecent } from '@/lib/recently-viewed';
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
jest.mock('@/components/public/ProductCard', () => ({__esModule:true, default: ({product}: {product: {name:string}}) => createElement('p', {}, product.name)}));

test('records a visit, hides removed products and clears recent history', async () => {
  localStorage.clear();
  global.fetch = jest.fn(async (url) => ({ok:true, json: async () => String(url).includes('/available') ? {slugs:['live']} : {products: [{slug:'related', name:'Related'}]}})) as any;
  const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
  await act(async () => root.render(createElement(RecordProductView, {product:{slug:'live', name:'Live'}})));
  expect(getRecent()[0].slug).toBe('live');
  recordRecent({slug:'removed', name:'Removed'});
  await act(async () => root.render(createElement(RecentlyViewed)));
  expect(container.textContent).toContain('Live'); expect(container.textContent).toContain('Related'); expect(container.textContent).not.toContain('Removed');
  await act(async () => container.querySelector<HTMLButtonElement>('button')!.click());
  expect(getRecent()).toEqual([]); expect(container.textContent).not.toContain('Live');
  await act(async () => root.unmount()); container.remove();
});
