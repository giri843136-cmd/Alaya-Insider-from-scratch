/** @jest-environment jsdom */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import DepartmentBannerCarousel from '@/components/public/DepartmentBannerCarousel';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

test('browses real department links without displaying inactive slides', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(createElement(DepartmentBannerCarousel, {}, [
    createElement('a', { href: '/category/fashion', key: 'f' }, 'Fashion'),
    createElement('a', { href: '/category/electronics', key: 'e' }, 'Electronics'),
  ])));
  const slides = container.querySelectorAll<HTMLElement>('[aria-roledescription="slide"]');
  expect(slides[0].hidden).toBe(false);
  expect(slides[1].hidden).toBe(true);
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Next department"]')!.click());
  expect(slides[0].hidden).toBe(true);
  expect(slides[1].hidden).toBe(false);
  expect(slides[1].querySelector('a')?.getAttribute('href')).toBe('/category/electronics');
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Show department 1"]')!.click());
  expect(slides[0].hidden).toBe(false);
  await act(async () => root.unmount());
  container.remove();
});

test('auto rotates and can be paused without changing its links', async () => {
  jest.useFakeTimers();
  const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
  await act(async () => root.render(createElement(DepartmentBannerCarousel, {}, [createElement('a', {href:'/category/a',key:'a'}, 'A'), createElement('a', {href:'/category/b',key:'b'}, 'B')])));
  const slides = container.querySelectorAll<HTMLElement>('[aria-roledescription="slide"]');
  await act(async () => { jest.advanceTimersByTime(7000); });
  expect(slides[1].hidden).toBe(false);
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Pause automatic rotation"]')!.click());
  await act(async () => { jest.advanceTimersByTime(14000); });
  expect(slides[1].hidden).toBe(false);
  await act(async () => root.unmount()); container.remove(); jest.useRealTimers();
});
