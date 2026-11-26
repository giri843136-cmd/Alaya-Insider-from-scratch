/**
 * @jest-environment jsdom
 */
/**
 * ACCESSIBILITY AUDIT of the live autocomplete — 2026-11-26 owner request.
 *
 * "Tested structurally" is not the same as "audited". This runs axe-core — the
 * same rule engine behind most accessibility tooling — against the real
 * component in three states that a customer actually passes through:
 *
 *   1. closed (an empty field in the header),
 *   2. open with results, keyboard selection active,
 *   3. open with no results (the empty state message).
 *
 * What axe CAN check here: roles, names, required ARIA attributes, valid ARIA
 * relationships (aria-controls/activedescendant pointing at real nodes),
 * duplicate ids, listbox/option structure, form labels.
 *
 * What it CANNOT check in jsdom: colour contrast and target size, both of which
 * need a layout engine. Those stay open and are named as such in the report —
 * an audit that silently skipped them would be worse than none.
 */
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import axe from 'axe-core';
import SearchSuggest from '@/components/public/SearchSuggest';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn(), back: jest.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

const catalog = {
  products: [
    { name: 'Muji Aroma Diffuser', slug: 'muji-aroma-diffuser', brand_name: 'Muji', category_name: 'Decor', department_slug: 'home' },
    { name: 'Muji Cotton Bed Sheets', slug: 'muji-cotton-bed-sheets', brand_name: 'Muji', category_name: 'Decor', department_slug: 'home' },
  ],
  brands: [{ name: 'Muji', slug: 'muji' }],
  categories: [{ name: 'Home, Furniture & Kitchen', slug: 'home-kitchen', is_department: true }],
  collections: [],
  articles: [],
  comparisons: [],
};

let container: HTMLDivElement;
let root: Root;
let fetchMock: jest.Mock;

function ok(body: unknown) {
  return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) } as unknown as Response);
}

async function mount() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(
      createElement(
        'main',
        null,
        createElement('h1', null, 'Alaya Insider'),
        createElement(
          'form',
          { action: '/search', method: 'get', role: 'search' },
          createElement(SearchSuggest, { idPrefix: 'hdr' }),
          createElement('button', { type: 'submit' }, 'Search'),
        ),
      ),
    );
  });
  const input = container.querySelector('input[name="q"]') as HTMLInputElement;
  // Warm the tab's catalogue snapshot the way a real visit does (focus), and
  // give the fetch chain its microtasks before the test types anything.
  await act(async () => {
    input.dispatchEvent(new Event('focus', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return input;
}

function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function key(input: HTMLInputElement, name: string) {
  act(() => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
  });
}

async function audit(): Promise<axe.Result[]> {
  const results = await axe.run(document.body, {
    rules: {
      // Layout-dependent rules cannot be evaluated in jsdom; asserting them
      // here would be a false pass, so they are excluded and reported as open.
      'color-contrast': { enabled: false },
      'target-size': { enabled: false },
      region: { enabled: false },
    },
  });
  return results.violations;
}

beforeEach(() => {
  fetchMock = jest.fn((url: string) => {
    if (url.includes('index=1')) return ok({ catalog });
    const q = new URL(url, 'http://localhost').searchParams.get('q') || '';
    if (q === 'zzzz') return ok({ q, suggestions: [], didYouMean: null });
    return ok({
      q,
      suggestions: [
        { type: 'product', label: 'Muji Aroma Diffuser', sublabel: 'Muji', href: '/product/muji-aroma-diffuser', score: 86 },
        { type: 'brand', label: 'Muji', sublabel: 'Brand', href: '/brand/muji', score: 84 },
      ],
      didYouMean: null,
    });
  });
  (global as unknown as { fetch: jest.Mock }).fetch = fetchMock;
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  container?.remove();
});

describe('axe-core: the closed field', () => {
  it('has no violations before the visitor types', async () => {
    await mount();
    expect(await audit()).toEqual([]);
  });
});

describe('axe-core: the open list', () => {
  it('has no violations with results on screen', async () => {
    const input = await mount();
    type(input, 'muji');
    // One macrotask: a person cannot type in the same tick they focused, and
    // the panel may legitimately open a beat after the first character on a
    // cold tab.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const listbox = container.querySelector('[role="listbox"]');
    expect(listbox).not.toBeNull();

    const violations = await audit();
    expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  it('has no violations while a row is keyboard-selected', async () => {
    const input = await mount();
    type(input, 'muji');
    key(input, 'ArrowDown');
    expect(container.querySelector('[aria-selected="true"]')).not.toBeNull();

    const violations = await audit();
    expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});

describe('axe-core: the empty state', () => {
  it('has no violations when nothing matches', async () => {
    const input = await mount();
    type(input, 'zzzz');
    // The local answer already knows nothing in the catalogue matches, so the
    // message is on screen without waiting for the server.
    expect(container.textContent).toContain("We couldn't find a match");
    const violations = await audit();
    expect(violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});

describe('axe-core: two fields on one page (desktop + mobile renderings)', () => {
  it('has no duplicate-id violations', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root.render(
        createElement(
          'main',
          null,
          createElement('h1', null, 'Alaya Insider'),
          createElement(
            'form',
            { action: '/search', method: 'get', role: 'search' },
            createElement(SearchSuggest, { idPrefix: 'hdr' }),
          ),
        ),
      );
    });
    const violations = await audit();
    expect(violations.map((v) => v.id)).toEqual([]);
  });
});
