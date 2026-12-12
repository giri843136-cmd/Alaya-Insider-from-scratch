/**
 * MARKUP CONTRACT for the header autocomplete — 2026-11-26 owner request.
 *
 * There is no browser in CI, so what is pinned here is everything a browser
 * would have to agree with before the widget can work at all: the combobox
 * semantics, the fact that the header still owns two independent inputs inside
 * two real GET /search forms, and that the ids the ARIA wiring points at are
 * unique per input (the header renders this component twice, once for desktop
 * and once for the mobile row).
 *
 * It also pins the promise that the customer's existing search still works if
 * every byte of this new component were deleted: the form, method, action,
 * department scope and submit button are all unchanged.
 */
import fs from 'fs';
import path from 'path';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import Header from '@/components/public/Header';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn(), back: jest.fn() }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));

const html = renderToString(
  createElement(Header, { navDepartments: [{ name: 'Electronics & Computing', slug: 'electronics', is_live: true }] }),
);

describe('the header search is still a search form', () => {
  it('keeps two GET /search forms (desktop and mobile)', () => {
    expect(html.match(/action="\/search"/g)).toHaveLength(2);
    expect(html.match(/name="q"/g)).toHaveLength(2);
    expect(html.match(/name="dept"/g)).toHaveLength(2);
  });

  it('keeps the department scope options and the submit button', () => {
    expect(html).toContain('<option');
    expect(html).toContain('type="submit"');
  });

  it('still labels the input for screen readers', () => {
    expect(html).toContain('Search products, brands and guides');
  });
});

describe('combobox semantics', () => {
  it('marks each input as an autocomplete combobox', () => {
    expect(html.match(/role="combobox"/g)).toHaveLength(2);
    expect(html.match(/aria-autocomplete="list"/g)).toHaveLength(2);
  });

  it('starts collapsed, so nothing is announced before the visitor types', () => {
    // The header's menu buttons also carry aria-expanded; only the comboboxes
    // are asserted here.
    const comboboxes = [...html.matchAll(/role="combobox"[^>]*aria-expanded="(true|false)"/g)].map((m) => m[1]);
    expect(comboboxes).toEqual(['false', 'false']);
  });

  it('describes the arrow-key behaviour to screen readers', () => {
    expect(html).toContain('Suggestions update as you type');
  });

  it('has one polite live region per input', () => {
    expect(html.match(/role="status"/g)).toHaveLength(2);
    expect(html).toContain('aria-live="polite"');
  });

  it('gives the two inputs distinct ids and points each at its own listbox', () => {
    const helpIds = [...html.matchAll(/id="((?:hdr|mob)-suggest-help)"/g)].map((m) => m[1]);
    expect(helpIds.sort()).toEqual(['hdr-suggest-help', 'mob-suggest-help']);
    const described = [...html.matchAll(/aria-describedby="([^"]+)"/g)].map((m) => m[1]);
    expect(described.sort()).toEqual(['hdr-suggest-help', 'mob-suggest-help']);
    const controls = [...html.matchAll(/aria-controls="([^"]+)"/g)].map((m) => m[1]);
    // The header's department panel has its own aria-controls; only the two
    // suggestion listboxes are asserted.
    expect(controls.filter((c) => c.includes('suggest-list')).sort()).toEqual(['hdr-suggest-list', 'mob-suggest-list']);
  });

  it('renders no suggestion list until the visitor interacts', () => {
    expect(html).not.toContain('data-search-suggest');
    expect(html).not.toContain('role="listbox"');
  });
});

describe('the panel cannot widen the header (overflow guard)', () => {
  // No browser here, so the guarantee is structural: the popup is absolutely
  // positioned inside the field's own min-w-0 wrapper and is never wider than
  // it, rows wrap instead of stretching, the type label refuses to shrink, and
  // a long list scrolls inside a capped box rather than pushing the page.
  const source = fs.readFileSync(
    path.join(process.cwd(), 'src/components/public/SearchSuggest.tsx'),
    'utf8',
  );

  it('anchors the popup to the field and lets the field shrink', () => {
    expect(source).toContain('className="relative min-w-0 flex-1"');
    expect(source).toContain('absolute left-0 right-0');
  });

  it('wraps long labels and pins the type label', () => {
    expect(source).toContain('break-words');
    expect(source).toContain('min-w-0 flex-1');
    expect(source).toContain('shrink-0');
  });

  it('caps the list height and scrolls it', () => {
    expect(source).toContain('max-h-[70vh]');
    expect(source).toContain('overflow-y-auto');
  });

  it('keeps 44px touch targets and respects reduced motion', () => {
    expect(source).toContain('min-h-[44px]');
    expect(source).toContain('motion-reduce:animate-none');
  });

  it('constrains the input itself so it can never demand more than the bar', () => {
    expect(source).toContain('w-full min-w-0');
  });
});

describe('the second header field is not a duplicate landmark', () => {
  /**
   * The header renders the search form twice (desktop row, mobile row). Only one
   * is ever displayed, but both live in the DOM, so an unlabelled pair is two
   * `search` landmarks with the same name — axe reports `landmark-unique`, and a
   * screen-reader user is offered two identical "search" regions. Each form
   * therefore carries its own name, and the mobile field asks a phone for the
   * right keyboard.
   */
  const header = fs.readFileSync(path.join(process.cwd(), 'src/components/public/Header.tsx'), 'utf8');
  const field = fs.readFileSync(path.join(process.cwd(), 'src/components/public/SearchSuggest.tsx'), 'utf8');

  it('names both search landmarks differently', () => {
    expect(header).toContain("aria-label={idPrefix === 'mob' ? 'Site search (mobile)' : 'Site search'}");
  });

  it('asks a phone for a search keyboard and no autocorrect', () => {
    expect(field).toContain('inputMode="search"');
    expect(field).toContain('enterKeyHint="search"');
    expect(field).toContain('autoCapitalize="none"');
    expect(field).toContain('autoCorrect="off"');
    expect(field).toContain('spellCheck={false}');
  });
});
