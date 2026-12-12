/** @jest-environment jsdom */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import ShoppingListTools from '@/components/public/ShoppingListTools';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

test('saves quantity and copies the list without inventing prices', async () => {
  localStorage.clear();
  const copy = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: copy } });
  const container = document.createElement('div'); document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(createElement(ShoppingListTools, { items: [{ slug: 'example', name: 'Example', savedAt: 1 }] })));
  const select = container.querySelector('select')!;
  await act(async () => { select.value = '3'; select.dispatchEvent(new Event('change', { bubbles: true })); });
  expect(JSON.parse(localStorage.getItem('alaya:list-quantities:v1')!)).toEqual({ example: 3 });
  await act(async () => { container.querySelector<HTMLButtonElement>('button')!.click(); });
  expect(copy).toHaveBeenCalledWith(expect.stringContaining('3 × Example'));
  expect(container.textContent).toContain('List copied.');
  await act(async () => root.unmount()); container.remove();
});
