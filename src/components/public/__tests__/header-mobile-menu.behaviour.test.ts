/** @jest-environment jsdom */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import Header from '@/components/public/Header';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn(), back: jest.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

test('the All rail button opens the department drawer on mobile and Escape closes it', async () => {
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() }) });
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => root.render(createElement(Header, { navDepartments: [{ name: 'Fashion', slug: 'fashion', is_live: true }] })));
  await act(async () => container.querySelector<HTMLButtonElement>('#department-trigger')!.click());
  expect(container.querySelector('[aria-label="Mobile departments"]')).not.toBeNull();
  expect(container.querySelector('[aria-label="Mobile departments"] a')?.getAttribute('href')).toBe('/category/fashion');
  await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
  expect(container.querySelector('[aria-label="Mobile departments"]')).toBeNull();
  await act(async () => root.unmount());
  container.remove();
});
