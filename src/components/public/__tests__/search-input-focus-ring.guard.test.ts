/**
 * @jest-environment jsdom
 */
/**
 * GUARD — no black rectangle around the search input, but focus stays visible.
 *
 * Owner, 2026-11-27: "when I click inside the website's search input, an unwanted
 * black rectangular outline appears". The cause was not a search style at all:
 * `globals.css` draws a site-wide focus ring
 *
 *     *:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px }
 *
 * with `--accent: #2d2b3d` — black — and `@tailwind utilities` is line 3 while
 * that rule is line ~795, so the input's `outline-none` (same specificity, earlier
 * in the cascade) lost to it. Text inputs match `:focus-visible` even on a mouse
 * click, so every click on the box painted a black rectangle.
 *
 * The fix is one utility whose `:focus-visible` raises its specificity above the
 * global rule (0,2,0 vs 0,1,0) — scoped to this input, nothing global removed.
 *
 * Pinned here:
 *   1. the input carries the scoped suppressor;
 *   2. the visible indicator that remains — the pill's forest focus ring — is
 *      still on the form (keyboard users are not left without one);
 *   3. the global focus ring still exists for the rest of the site;
 *   4. the search box's design classes are untouched (no resize, no restyle).
 */
import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import fs from 'node:fs';
import path from 'node:path';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn(), back: jest.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

const globals = fs.readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8');

let input: HTMLInputElement;
let form: HTMLFormElement;

beforeAll(async () => {
  (globalThis as unknown as { fetch: unknown }).fetch = jest.fn(() =>
    Promise.resolve({ ok: true, json: async () => ({ suggestions: [], didYouMean: null, catalog: { products: [], brands: [], categories: [], collections: [], articles: [], comparisons: [] } }) }),
  );
  const Header = (await import('@/components/public/Header')).default;
  const host = document.createElement('div');
  document.body.appendChild(host);
  const root: Root = createRoot(host);
  await act(async () => {
    root.render(createElement(Header, {}));
  });
  input = host.querySelector('input[name="q"]') as HTMLInputElement;
  form = input.closest('form') as HTMLFormElement;
});

describe('the black focus rectangle', () => {
  it('the input suppresses the site-wide accent outline, by specificity', () => {
    expect(input.className).toContain('focus-visible:outline-none');
    // The plain utility is still there — belt and braces for older cascade order.
    expect(input.className).toContain('outline-none');
  });

  it('the site-wide focus ring still exists for everything else', () => {
    expect(globals).toMatch(/\*:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--accent\)/);
  });

  it('keyboard users still get a visible indicator: the pill keeps its forest ring', () => {
    expect(form.className).toContain('focus-within:ring-2');
    expect(form.className).toContain('focus-within:ring-forest/60');
  });

  it('the search box itself is not restyled, resized or reshaped', () => {
    // What the visitor sees must be exactly what it was: white field, same size,
    // same type, same placeholder colour, same department scope and green button.
    for (const cls of ['h-10', 'w-full', 'bg-white', 'px-3', 'text-[13.5px]', 'text-[#0f1111]']) {
      expect(input.className).toContain(cls);
    }
    expect(form.className).toContain('rounded-md');
    expect(form.querySelector('select[name="dept"]')).not.toBeNull();
    expect(form.querySelector('button[type="submit"]')).not.toBeNull();
    // And the clipping fix from PR #114 still holds.
    expect(form.className).not.toContain('overflow-hidden');
  });
});
