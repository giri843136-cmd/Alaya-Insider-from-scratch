/**
 * @jest-environment jsdom
 */
/**
 * GUARD — the suggestion panel must not be inside anything that clips it.
 *
 * Owner, 2026-11-27, for the third time: "its not working". The API answered, the
 * engine ranked correctly, the live region announced "8 suggestions for B", the
 * DOM tests passed — and the visitor saw NOTHING, because the search form carried
 * `overflow-hidden` (to round three children into one pill) and the panel is
 * absolutely positioned inside a wrapper INSIDE that form. Overflow clips any
 * absolutely positioned descendant whose containing block lies inside the
 * clipping box, so the entire dropdown was painted into a 40-pixel band and
 * discarded.
 *
 * jsdom has no layout, so no amount of DOM-level assertion could have caught it.
 * What jsdom CAN do is read the class list of every ancestor — and the clipping
 * that ate the dropdown was a class. That is this test, and it is the test that
 * was missing.
 */
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn(), back: jest.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

const CATALOG = {
  products: [
    { name: 'Bang & Olufsen Beoplay EX', slug: 'beoplay-ex', brand_name: 'Bang & Olufsen', category_name: 'Audio', department_slug: 'electronics' },
  ],
  brands: [{ name: 'Bang & Olufsen', slug: 'bang-olufsen' }],
  categories: [
    { name: 'Beauty & Personal Care', slug: 'beauty', parent_name: null, is_department: true },
    { name: 'Bags', slug: 'bags', parent_name: 'fashion', is_department: false },
  ],
  collections: [],
  articles: [],
  comparisons: [],
};

beforeEach(() => {
  (globalThis as unknown as { fetch: unknown }).fetch = jest.fn((input: unknown) =>
    Promise.resolve({
      ok: true,
      json: async () =>
        String(input).includes('index=1')
          ? { catalog: CATALOG }
          : { q: 'b', suggestions: [
              { type: 'category', label: 'Beauty & Personal Care', sublabel: 'Department', href: '/category/beauty', score: 78 },
              { type: 'category', label: 'Bags', sublabel: 'Category', href: '/category/bags', score: 74 },
              { type: 'brand', label: 'Bang & Olufsen', sublabel: 'Brand', href: '/brand/bang-olufsen', score: 80 },
              { type: 'product', label: 'Bang & Olufsen Beoplay EX', sublabel: 'Bang & Olufsen', href: '/product/beoplay-ex', score: 86 },
            ], didYouMean: null },
    }),
  );
});

/** Any of these on an ancestor shrinks the dropdown's paint area. */
const CLIPPING = /(^|\s)(overflow-hidden|overflow-clip|overflow-auto|overflow-scroll|overflow-x-(auto|hidden|scroll|clip)|overflow-y-(auto|hidden|scroll|clip))(\s|$)/;

it('no ancestor of the dropdown clips it — checked on the REAL header', async () => {
  // A static import would evaluate Header's module graph once; fine here.
  const Header = (await import('@/components/public/Header')).default;
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root: Root = createRoot(host);
  await act(async () => {
    root.render(createElement(Header, {}));
  });

  const input = host.querySelector('input[name="q"]') as HTMLInputElement;
  expect(input).not.toBeNull();

  await act(async () => {
    input.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    setter.call(input, 'b');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 250));
  });

  const listbox = host.querySelector('[role="listbox"]');
  expect(listbox).not.toBeNull();

  // The panel must be positioned, or it is just a block in the form's flow.
  expect((listbox as HTMLElement).closest('[data-search-suggest]')?.className).toMatch(/\babsolute\b|\bfixed\b/);

  // Walk only the ANCESTORS ABOVE the panel. Inside it, `overflow-y-auto` on
  // the <ul> is the internal scroll and `overflow-hidden` is the panel's own
  // rounded box — both are the design, not the bug.
  const panel = (listbox as HTMLElement).closest('[data-search-suggest]') as HTMLElement;
  const offenders: string[] = [];
  let node: HTMLElement | null = panel?.parentElement ?? null;
  while (node && node !== document.body) {
    const cls = node.className;
    if (typeof cls === 'string' && CLIPPING.test(cls)) {
      offenders.push(`<${node.tagName.toLowerCase()} class="${cls}">`);
    }
    node = node.parentElement;
  }
  expect(offenders).toEqual([]);

  // And specifically: the search form itself must not clip.
  const form = (listbox as HTMLElement).closest('form');
  expect(form).not.toBeNull();
  expect(CLIPPING.test(form!.className)).toBe(false);

  root.unmount();
  host.remove();
});
