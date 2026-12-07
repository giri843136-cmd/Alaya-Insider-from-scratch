/** @jest-environment jsdom */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import ExploreTogether from '@/components/public/ExploreTogether';
import { getSaved } from '@/lib/wishlist';
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

test('adds only selected category suggestions to the local list', async () => {
  localStorage.clear(); const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
  await act(async () => root.render(createElement(ExploreTogether, {items: [{slug:'first',name:'First'}, {slug:'second',name:'Second'}]})));
  const checks = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
  await act(async () => checks[1].click());
  await act(async () => container.querySelector<HTMLButtonElement>('button')!.click());
  expect(getSaved().map(item => item.slug)).toEqual(['first']);
  expect(container.textContent).toContain('Added to your saved list');
  await act(async () => root.unmount()); container.remove();
});

test('adds a long product slug without losing it', async () => {
  localStorage.clear(); const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
  const slug = 'long-product-name-'.repeat(8);
  await act(async () => root.render(createElement(ExploreTogether, {items: [{slug, name:'Long product'}]})));
  await act(async () => container.querySelector<HTMLButtonElement>('button')!.click());
  expect(getSaved()[0]?.slug).toBe(slug);
  await act(async () => root.unmount()); container.remove();
});
