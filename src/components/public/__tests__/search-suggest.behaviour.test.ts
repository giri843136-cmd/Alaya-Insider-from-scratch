/**
 * @jest-environment jsdom
 */
/**
 * BEHAVIOUR of the live autocomplete in a real DOM — 2026-11-26 owner request.
 *
 * The markup tests prove the ARIA contract and the engine tests prove the
 * ranking, but neither proves the thing the owner actually asked for: that a
 * customer typing into the header box sees the list appear at ONE character and
 * change at every keystroke, without pressing Enter. That needs a DOM, real
 * input events, the component's own timers, and the network it talks to — all
 * of which this file provides (jsdom + fake timers + a scripted fetch).
 *
 * What is pinned here:
 *   - one character → a list, before any server round-trip completes;
 *   - m → mu → muj → muji updates the list on every keystroke;
 *   - backspace to empty closes the panel;
 *   - selecting a brand or category row puts its words in the box and keeps
 *     suggesting (owner decision 2026-11-26), while a product row still opens
 *     the product and a phrase or the visitor's own query still searches;
 *   - Enter with nothing highlighted submits the form (no preventDefault);
 *   - Escape closes without submitting;
 *   - a slow answer to an older query can never overwrite a newer one;
 *   - a failed request keeps the last list on screen and says so plainly.
 */
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
// A single static import: resetting the module registry would hand the
// component a second copy of React and every hook call would see a null
// dispatcher. The component's one-shot catalogue cache is primed by the first
// test and deliberately reused by the rest — that is the real tab's state.
import SearchSuggest from '@/components/public/SearchSuggest';

const push = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: jest.fn(), prefetch: jest.fn(), back: jest.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

const catalog = {
  products: [
    { name: 'Muji Aroma Diffuser', slug: 'muji-aroma-diffuser', brand_name: 'Muji', category_name: 'Decor', department_slug: 'home-kitchen' },
    { name: 'Muji Cotton Bed Sheets', slug: 'muji-cotton-bed-sheets', brand_name: 'Muji', category_name: 'Decor', department_slug: 'home-kitchen' },
    { name: 'Le Creuset Dutch Oven', slug: 'le-creuset-dutch-oven', brand_name: 'Le Creuset', category_name: 'Kitchen', department_slug: 'home-kitchen' },
  ],
  brands: [{ name: 'Muji', slug: 'muji' }, { name: 'Le Creuset', slug: 'le-creuset' }],
  categories: [{ name: 'Home, Furniture & Kitchen', slug: 'home-kitchen', is_department: true }],
  collections: [],
  articles: [],
};

type Json = Record<string, unknown>;
const ok = (body: Json) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) } as unknown as Response);

function rows(label: string) {
  const short = label.length <= 2 ? `${label}…` : label;
  return { q: label, suggestions: [{ type: 'query', label: `${short} row`, sublabel: 'Search', href: `/search?q=${encodeURIComponent(label)}`, score: 5 }], didYouMean: null };
}

let container: HTMLDivElement;
let root: Root;
let fetchMock: jest.Mock;

async function mount() {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root.render(
      createElement(
        'form',
        { action: '/search', method: 'get', role: 'search' },
        createElement('select',{name:'dept'},
          createElement('option',{value:''},'All'),
          createElement('option',{value:'home-kitchen'},'Home, Furniture & Kitchen')),
        createElement(SearchSuggest, { idPrefix: 'hdr' }),
        createElement('button', { type: 'submit' }, 'Search'),
      ),
    );
  });
  return container.querySelector('input[name="q"]') as HTMLInputElement;
}

function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function key(input: HTMLInputElement, name: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
  act(() => {
    input.dispatchEvent(event);
  });
  return event;
}

const optionLabels = () =>
  Array.from(container.querySelectorAll('[role="option"]')).map((el) => el.textContent?.replace(/\s+/g, ' ').trim());

beforeEach(() => {
  jest.useFakeTimers();
  push.mockClear();
  fetchMock = jest.fn((url: string) => {
    if (url.includes('index=1')) return ok({ catalog });
    const q = new URL(url, 'http://localhost').searchParams.get('q') || '';
    return ok(rows(q));
  });
  (global as unknown as { fetch: jest.Mock }).fetch = fetchMock;
});

afterEach(async () => {
  await act(async () => {
    root?.unmount();
  });
  container?.remove();
  jest.useRealTimers();
});

describe('one character is enough — in the DOM, not just the engine', () => {
  it('shows real product rows on the very first keystroke', async () => {
    const input = await mount();
    await act(async () => {
      input.dispatchEvent(new Event('focus', { bubbles: true }));
      await Promise.resolve();
    });

    type(input, 'm');
    // This is the COLD-tab path (the catalogue snapshot had not arrived when
    // the first character was typed): the engine runs as soon as the snapshot
    // lands, with no further keystroke and no timer.
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    const labels = optionLabels();
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.join(' ')).toContain('Muji Aroma Diffuser');
    expect(container.querySelector('[role="listbox"]')).not.toBeNull();
    // Still no timer advance: this is not the debounced server answer.
    expect(fetchMock.mock.calls.filter(([u]) => String(u).includes('q=m'))).toHaveLength(0);
  });

  it('on a warm tab the list is on screen synchronously — no await at all', async () => {
    const input = await mount();
    await act(async () => {
      input.dispatchEvent(new Event('focus', { bubbles: true }));
      await Promise.resolve();
    });
    // Snapshot is already primed by the previous test in this file (same module,
    // same tab). Typing must paint within the same synchronous turn.
    type(input, 'le');
    expect(optionLabels().join(' ')).toContain('Le Creuset');
  });

  it('rewrites the list on every keystroke: m → mu → muj → muji', async () => {
    const input = await mount();
    await act(async () => {
      input.dispatchEvent(new Event('focus', { bubbles: true }));
      await Promise.resolve();
    });

    type(input, 'm');
    expect(optionLabels().join(' ')).toContain('Muji');

    type(input, 'mu');
    expect(optionLabels().join(' ')).toContain('Muji');

    type(input, 'muj');
    expect(optionLabels().join(' ')).toContain('Muji');

    type(input, 'muji');
    // "muji" is an exact brand, so the brand row leads.
    expect(optionLabels()[0]).toContain('Muji');

    // ...and the server was asked for a fresh answer, 180ms after the last key.
    await act(async () => {
      jest.advanceTimersByTime(180);
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('q=muji'), expect.anything());
  });

  it('closes the panel when the field is cleared', async () => {
    const input = await mount();
    await act(async () => {
      input.dispatchEvent(new Event('focus', { bubbles: true }));
      await Promise.resolve();
    });
    type(input, 'muji');
    expect(container.querySelector('[role="listbox"]')).not.toBeNull();

    type(input, '');
    expect(container.querySelector('[role="listbox"]')).toBeNull();
    expect(optionLabels()).toHaveLength(0);
  });
});

describe('keyboard', () => {
  it('ArrowDown then Enter on a category row keeps the visitor typing, not navigating', async () => {
    // Owner decision 2026-11-26: "put it in the box as a keyword and keep
    // suggesting". The highlighted row is the department, the box says "hom".
    const input = await mount();
    await act(async () => {
      input.dispatchEvent(new Event('focus', { bubbles: true }));
      await Promise.resolve();
    });
    type(input, 'hom');

    key(input, 'ArrowDown');
    expect(container.querySelector('[aria-selected="true"]')).not.toBeNull();
    key(input, 'Enter');

    expect(input.value).toBe('Home, Furniture & Kitchen');
    expect(push).not.toHaveBeenCalled();
    // The panel is still open, refining around the chosen words.
    expect(container.querySelector('[role="listbox"]')).not.toBeNull();
  });

  it('selecting that row a second time runs the search', async () => {
    const input = await mount();
    await act(async () => {
      input.dispatchEvent(new Event('focus', { bubbles: true }));
      await Promise.resolve();
    });
    type(input, 'muji');

    key(input, 'ArrowDown');
    key(input, 'Enter');

    // The box already holds this word, so the only useful thing left is the
    // search itself — never a dead click.
    expect(String(push.mock.calls[0][0])).toMatch(/^\/search\?q=Muji/);
  });

  it('a product row still opens the product page', async () => {
    const input = await mount();
    await act(async () => {
      input.dispatchEvent(new Event('focus', { bubbles: true }));
      await Promise.resolve();
    });
    type(input, 'muji aroma');

    const productRow = Array.from(container.querySelectorAll('[role="option"]')).find((el) =>
      (el.textContent || '').includes('Muji Aroma Diffuser'),
    ) as HTMLElement;
    expect(productRow).toBeTruthy();
    await act(async () => {
      productRow.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      await Promise.resolve();
    });

    expect(String(push.mock.calls[0][0])).toBe('/product/muji-aroma-diffuser');
  });

  it('clicking a category row fills the box and keeps the list up', async () => {
    const input = await mount();
    await act(async () => {
      input.dispatchEvent(new Event('focus', { bubbles: true }));
      await Promise.resolve();
    });
    type(input, 'hom');

    const category = Array.from(container.querySelectorAll('[role="option"]')).find((el) =>
      (el.textContent || '').includes('Home, Furniture & Kitchen'),
    ) as HTMLElement;
    expect(category).toBeTruthy();
    await act(async () => {
      category.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      await Promise.resolve();
    });

    expect(input.value).toBe('Home, Furniture & Kitchen');
    expect(push).not.toHaveBeenCalled();
    expect(container.querySelector('[role="listbox"]')).not.toBeNull();
  });

  it('Enter with nothing highlighted submits the form instead of hijacking it', async () => {
    const input = await mount();
    await act(async () => {
      input.dispatchEvent(new Event('focus', { bubbles: true }));
      await Promise.resolve();
    });
    type(input, 'muji');

    const event = key(input, 'Enter');
    expect(event.defaultPrevented).toBe(false);
    expect(push).not.toHaveBeenCalled();
    // The typed text is what will be submitted.
    expect(input.name).toBe('q');
    expect(input.value).toBe('muji');
  });

  it('Escape closes the list and leaves the text alone', async () => {
    const input = await mount();
    await act(async () => {
      input.dispatchEvent(new Event('focus', { bubbles: true }));
      await Promise.resolve();
    });
    type(input, 'muji');
    key(input, 'Escape');
    expect(container.querySelector('[role="listbox"]')).toBeNull();
    expect(input.value).toBe('muji');
    expect(push).not.toHaveBeenCalled();
  });

  it('says "1 suggestion", not "1 suggestions", when only one row comes back', async () => {
    // A screen reader reads the live region verbatim, so pluralising with a
    // blanket "s" is audible — and it is exactly the kind of thing a human
    // pass is supposed to catch. Both announcement paths share one helper.
    const input = await mount();
    fetchMock.mockImplementation((url: string) => {
      if (String(url).includes('index=1')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            Promise.resolve({
              catalog: { products: [], brands: [], categories: [], collections: [], articles: [], comparisons: [] },
            }),
        } as unknown as Response);
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            q: 'zz',
            suggestions: [{ type: 'brand', label: 'Zz', sublabel: 'Brand', href: '/brand/zz', score: 84 }],
            didYouMean: null,
          }),
      } as unknown as Response);
    });
    await act(async () => {
      input.dispatchEvent(new Event('focus', { bubbles: true }));
      await Promise.resolve();
    });
    type(input, 'zz');
    // The local list paints first with its own "search this" row; the server
    // answer arrives after the debounce and is what carries the single real
    // match — so the clock has to move, not just the microtask queue.
    for (let i = 0; i < 4; i += 1) {
      await act(async () => {
        jest.advanceTimersByTime(200);
        await Promise.resolve();
      });
    }
    const status = container.querySelector('[role="status"]');
    expect(status?.textContent).toBe('1 suggestion for zz');
  });

  it('announces the row count to assistive tech', async () => {
    const input = await mount();
    await act(async () => {
      input.dispatchEvent(new Event('focus', { bubbles: true }));
      await Promise.resolve();
    });
    type(input, 'm');
    const status = container.querySelector('[role="status"]');
    expect(status?.textContent).toMatch(/suggestions? for m/);
  });
});

describe('async safety', () => {
  it('a late answer to an older query never overwrites a newer one', async () => {
    const input = await mount();
    await act(async () => {
      input.dispatchEvent(new Event('focus', { bubbles: true }));
      await Promise.resolve();
    });

    // Each server answer is held open so the test controls the order.
    const pending: Array<{ q: string; resolve: (v: Response) => void }> = [];
    fetchMock.mockImplementation((url: string) => {
      if (url.includes('index=1')) return ok({ catalog });
      const q = new URL(url, 'http://localhost').searchParams.get('q') || '';
      return new Promise<Response>((resolve) => pending.push({ q, resolve: (v) => resolve(v) }));
    });

    type(input, 'le');
    await act(async () => {
      jest.advanceTimersByTime(180);
    });
    type(input, 'le c');
    await act(async () => {
      jest.advanceTimersByTime(180);
    });

    expect(pending.map((p) => p.q)).toEqual(['le', 'le c']);

    // The NEWER request answers first, then the older one arrives late.
    await act(async () => {
      pending[1].resolve({ ok: true, status: 200, json: () => Promise.resolve(rows('le c')) } as unknown as Response);
      await Promise.resolve();
    });
    await act(async () => {
      pending[0].resolve({ ok: true, status: 200, json: () => Promise.resolve(rows('le')) } as unknown as Response);
      await Promise.resolve();
    });

    expect(optionLabels().join(' ')).toContain('le c row');
    expect(optionLabels().join(' ')).not.toContain('le row');
  });

  it('a failed request keeps the last list and says what happened', async () => {
    const input = await mount();
    await act(async () => {
      input.dispatchEvent(new Event('focus', { bubbles: true }));
      await Promise.resolve();
    });

    type(input, 'muji');
    const before = optionLabels();
    expect(before.length).toBeGreaterThan(0);

    fetchMock.mockImplementation((url: string) =>
      url.includes('index=1') ? ok({ catalog }) : Promise.reject(new Error('network down')),
    );

    await act(async () => {
      jest.advanceTimersByTime(180);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.textContent).toContain("We're having trouble loading suggestions");
    // The visitor can still see what they were shown, and still submit.
    expect(optionLabels().length).toBeGreaterThan(0);
    expect(key(input, 'Enter').defaultPrevented).toBe(false);
  });

  it('types one request per settled keystroke, not one per keystroke', async () => {
    const input = await mount();
    await act(async () => {
      input.dispatchEvent(new Event('focus', { bubbles: true }));
      await Promise.resolve();
    });
    const before = fetchMock.mock.calls.length;

    type(input, 'm');
    type(input, 'mu');
    type(input, 'muj');
    type(input, 'muji');
    await act(async () => {
      jest.advanceTimersByTime(180);
      await Promise.resolve();
    });

    const queryCalls = fetchMock.mock.calls.slice(before).filter(([url]) => String(url).includes('q='));
    expect(queryCalls).toHaveLength(1);
  });
});

describe('live storefront lifecycle glitches',()=>{
  it('refreshes the same typed query immediately when the department changes',async()=>{
    const input=await mount();
    type(input,'muji');
    const scope=container.querySelector('select[name="dept"]') as HTMLSelectElement;
    await act(async()=>{
      scope.value='home-kitchen';
      scope.dispatchEvent(new Event('change',{bubbles:true}));
      await Promise.resolve();
    });
    expect(fetchMock.mock.calls.some(([url])=>String(url).includes('q=muji')&&String(url).includes('dept=home-kitchen'))).toBe(true);
  });
  it('closes the list when keyboard focus leaves the combobox',async()=>{
    const input=await mount();
    type(input,'muji');
    expect(optionLabels().length).toBeGreaterThan(0);
    const button=container.querySelector('button[type="submit"]') as HTMLButtonElement;
    act(()=>{input.dispatchEvent(new FocusEvent('focusout',{bubbles:true,relatedTarget:button}));});
    expect(container.querySelector('[role="listbox"]')).toBeNull();
  });
});
