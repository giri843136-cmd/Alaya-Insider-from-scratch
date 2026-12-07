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

test('auto rotates and selecting a dot stops rotation without a pause button', async () => {
  jest.useFakeTimers();
  const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
  await act(async () => root.render(createElement(DepartmentBannerCarousel, {}, [createElement('a', {href:'/category/a',key:'a'}, 'A'), createElement('a', {href:'/category/b',key:'b'}, 'B')])));
  const slides = container.querySelectorAll<HTMLElement>('[aria-roledescription="slide"]');
  await act(async () => { jest.advanceTimersByTime(7000); });
  expect(slides[1].hidden).toBe(false);
  expect(container.querySelector('[aria-label="Pause automatic rotation"]')).toBeNull();
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Show department 2"]')!.click());
  await act(async () => { jest.advanceTimersByTime(14000); });
  expect(slides[1].hidden).toBe(false);
  await act(async () => root.unmount()); container.remove(); jest.useRealTimers();
});


test('all fifteen department banners can be selected and wrap around', async () => {
  const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
  const links = Array.from({length: 15}, (_, i) => createElement('a', {href: `/category/${i}`, key: i}, `Department ${i}`));
  await act(async () => root.render(createElement(DepartmentBannerCarousel, {}, links)));
  const slides = container.querySelectorAll<HTMLElement>('[aria-roledescription="slide"]');
  expect(slides).toHaveLength(15);
  expect(container.querySelectorAll('[aria-label^="Show department "]')).toHaveLength(15);
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Show department 15"]')!.click());
  expect(slides[14].hidden).toBe(false); expect(slides[14].querySelector('a')?.getAttribute('href')).toBe('/category/14');
  await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Next department"]')!.click());
  expect(slides[0].hidden).toBe(false);
  await act(async () => root.unmount()); container.remove();
});
