/** @jest-environment jsdom */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import ProductGallery from '@/components/public/ProductGallery';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement;
let root: Root;
const images = ['/api/uploads/one.webp', '/api/uploads/two.webp', '/api/uploads/three.webp'];

beforeEach(async () => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root.render(createElement(ProductGallery, { images, alt: 'Example product' })));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

const thumbnail = (n: number) => container.querySelector<HTMLButtonElement>(`button[aria-label="Show image ${n} of 3"]`)!;
const image = () => container.querySelector<HTMLImageElement>('.gallery-frame img')!;
const source = () => new URL(image().getAttribute('src')!, 'http://localhost').searchParams.get('url');

describe('product gallery interaction', () => {
  it('previews the real image on hover, keyboard focus, and click', async () => {
    expect(source()).toBe(images[0]);
    await act(async () => thumbnail(2).dispatchEvent(new MouseEvent('mouseover', { bubbles: true })));
    expect(source()).toBe(images[1]);
    expect(thumbnail(2).getAttribute('aria-pressed')).toBe('true');
    await act(async () => thumbnail(3).focus());
    expect(source()).toBe(images[2]);
    await act(async () => thumbnail(1).click());
    expect(source()).toBe(images[0]);
  });

  it('serves uploaded photos at responsive widths', () => {
    expect(image().getAttribute('srcset')).toContain('w=640');
    expect(source()).toBe(images[0]);
  });

  it('falls back to the original upload if the optimizer fails', async () => {
    await act(async () => image().dispatchEvent(new Event('error')));
    expect(image().getAttribute('src')).toBe(images[0]);
    expect(image().hasAttribute('srcset')).toBe(false);
    await act(async () => thumbnail(2).click());
    expect(source()).toBe(images[1]);
  });

  it('keeps focus in the viewer while navigating and restores its opener', async () => {
    const opener = container.querySelector<HTMLButtonElement>('button[aria-label="Zoom image"]')!;
    await act(async () => opener.click());
    const dialog = container.querySelector('[role="dialog"]')!;
    const close = dialog.querySelector<HTMLButtonElement>('button[aria-label="Close image viewer"]')!;
    expect(document.activeElement).toBe(close);
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })));
    expect(dialog.getAttribute('aria-label')).toContain('image 2 of 3');
    expect(document.activeElement).toBe(close);
    await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});
