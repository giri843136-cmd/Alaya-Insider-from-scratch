/** @jest-environment jsdom */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import SavedList from './SavedList';
import { SAVED_KEY } from '@/lib/wishlist';
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
jest.mock('@/components/public/ProductCard', () => ({__esModule:true, default: ({product}: {product: {name:string}}) => createElement('p', {}, product.name)}));
jest.mock('@/components/public/ShoppingListTools', () => ({__esModule:true, default: () => null}));

test('checks long saved lists in bounded batches without hiding live items', async () => {
  const items = Array.from({length: 41}, (_, i) => ({slug:`${'long-product-name-'.repeat(8)}${i}`, name:`Item ${i}`, savedAt:i}));
  localStorage.clear(); localStorage.setItem(SAVED_KEY, JSON.stringify(items));
  const fetchMock = jest.fn(async (url: string) => ({ok:true,json: async () => ({slugs: new URL(url,'http://localhost').searchParams.get('slugs')!.split(',')})}));
  global.fetch = fetchMock as any;
  const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
  await act(async () => root.render(createElement(SavedList)));
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(container.textContent).toContain('41 items saved');
  expect(container.textContent).toContain('Item 0');
  await act(async () => root.unmount()); container.remove();
});
