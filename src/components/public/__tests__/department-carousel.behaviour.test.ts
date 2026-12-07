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


test('preloads only adjacent responsive images after the current image loads', async () => {
  jest.useFakeTimers();
  const OriginalImage = window.Image;
  const warmed: Array<{src: string; srcset: string; sizes: string; fetchPriority: string}> = [];
  window.Image = jest.fn().mockImplementation(() => {
    const item = {src: '', srcset: '', sizes: '', fetchPriority: ''}; warmed.push(item); return item;
  }) as unknown as typeof Image;
  const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
  try {
    const slides = Array.from({length: 4}, (_, i) => createElement('a', {key: i},
      createElement('img', {src: `/banner-${i}.webp`, srcSet: `/banner-${i}-640.webp 640w`, sizes: '100vw', alt: ''})));
    await act(async () => root.render(createElement(DepartmentBannerCarousel, {}, slides)));
    await act(async () => { jest.advanceTimersByTime(1500); });
    expect(warmed).toHaveLength(0);
    await act(async () => container.querySelector('img')!.dispatchEvent(new Event('load')));
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(warmed.map(item => item.src)).toEqual(['/banner-1.webp', '/banner-3.webp']);
    expect(warmed[0]).toEqual({ src: '/banner-1.webp', srcset: '/banner-1-640.webp 640w', sizes: '100vw', fetchPriority: 'low' });
  } finally {
    await act(async () => root.unmount()); container.remove(); window.Image = OriginalImage; jest.useRealTimers();
  }
});


test('swipes horizontally without treating vertical scrolling or button touches as swipes', async () => {
  const container = document.createElement('div'); document.body.appendChild(container); const root = createRoot(container);
  try {
    await act(async () => root.render(createElement(DepartmentBannerCarousel, {}, [
      createElement('a', {href:'/category/a',key:'a'}, 'A'), createElement('a', {href:'/category/b',key:'b'}, 'B'),
    ])));
    const slides = container.querySelectorAll<HTMLElement>('[aria-roledescription="slide"]');
    const swipe = async (target: Element, x: number, y: number) => {
      const start = new Event('touchstart', {bubbles: true});
      Object.defineProperty(start, 'touches', {value: [{clientX: 200, clientY: 100}]});
      const end = new Event('touchend', {bubbles: true});
      Object.defineProperty(end, 'changedTouches', {value: [{clientX: x, clientY: y}]});
      await act(async () => { target.dispatchEvent(start); target.dispatchEvent(end); });
    };
    await swipe(slides[0].querySelector('a')!, 190, 220);
    expect(slides[0].hidden).toBe(false);
    await swipe(container.querySelector('[aria-label="Next department"]')!, 80, 100);
    expect(slides[0].hidden).toBe(false);
    await swipe(slides[0].querySelector('a')!, 80, 100);
    expect(slides[1].hidden).toBe(false);
    await swipe(slides[1].querySelector('a')!, 290, 100);
    expect(slides[0].hidden).toBe(false);
  } finally { await act(async () => root.unmount()); container.remove(); }
});
