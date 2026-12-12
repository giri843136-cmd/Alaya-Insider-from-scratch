/**
 * COMPARISON IS THE SHOPPER'S OWN (owner, 2026-11-30).
 *
 * "comparison that should be completely user choice what ever the user want to
 * compare the product he can compare side by side."
 *
 * Two halves are pinned here:
 *   1. the tray — behaviour, in a stubbed browser store (four seats, order kept,
 *      the fifth refused with a reason, toggle removes, clear empties);
 *   2. the wiring — the resolve endpoint answers for ANY published product and
 *      leaks no commercial field, and the surfaces that let a shopper fill the
 *      tray are actually mounted (card, product page, header, /compare).
 */
import fs from 'fs';
import path from 'path';

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');
/** Code without its commentary — the comments say what the code must NOT do. */
const code = (rel: string) =>
  read(rel)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

// ── a browser, small enough to reason about ────────────────────────────────
type Listener = (event: any) => void;
const listeners: Record<string, Listener[]> = {};
const store = new Map<string, string>();

(global as any).CustomEvent = class CustomEvent {
  type: string;
  init: any;
  constructor(type: string, init: any) {
    this.type = type;
    this.init = init;
  }
};

(global as any).window = {
  localStorage: {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
  addEventListener: (type: string, fn: Listener) => {
    (listeners[type] = listeners[type] || []).push(fn);
  },
  removeEventListener: (type: string, fn: Listener) => {
    listeners[type] = (listeners[type] || []).filter((f) => f !== fn);
  },
  dispatchEvent: (event: any) => {
    (listeners[event.type] || []).forEach((fn) => fn(event));
    return true;
  },
};

// eslint-disable-next-line @typescript-eslint/no-var-requires
const basket = require('@/lib/compare-basket') as typeof import('../../compare-basket');

const item = (slug: string, name = slug) => ({ slug, name });

describe('the compare tray — the shopper decides who stands side by side', () => {
  beforeEach(() => basket.clearCompare());

  test('any product can be added, in the order the shopper chose', () => {
    expect(basket.addToCompare(item('alpha-pram'))).toEqual({ ok: true, added: true });
    expect(basket.addToCompare(item('beta-crib'))).toEqual({ ok: true, added: true });
    expect(basket.addToCompare(item('gamma-monitor'))).toEqual({ ok: true, added: true });
    expect(basket.getCompare().map((i) => i.slug)).toEqual(['alpha-pram', 'beta-crib', 'gamma-monitor']);
  });

  test('the fifth is refused with a reason, and nothing is silently dropped', () => {
    for (let i = 0; i < basket.COMPARE_LIMIT; i += 1) {
      expect(basket.addToCompare(item(`p${i}`)).ok).toBe(true);
    }
    expect(basket.addToCompare(item('one-too-many'))).toEqual({ ok: false, reason: 'full' });
    expect(basket.getCompare()).toHaveLength(basket.COMPARE_LIMIT);
    expect(basket.getCompare().some((i) => i.slug === 'one-too-many')).toBe(false);
  });

  test('adding the same product twice does not duplicate a column', () => {
    basket.addToCompare(item('alpha-pram'));
    expect(basket.addToCompare(item('alpha-pram'))).toEqual({ ok: true, added: false });
    expect(basket.getCompare()).toHaveLength(1);
  });

  test('the card control is a toggle: in, then out', () => {
    expect(basket.toggleCompare(item('alpha-pram'))).toEqual({ ok: true, added: true });
    expect(basket.isComparing('alpha-pram')).toBe(true);
    expect(basket.toggleCompare(item('alpha-pram'))).toEqual({ ok: true, added: false });
    expect(basket.isComparing('alpha-pram')).toBe(false);
  });

  test('one product is removed without touching the others; clear empties it', () => {
    basket.addToCompare(item('alpha-pram'));
    basket.addToCompare(item('beta-crib'));
    basket.removeFromCompare('alpha-pram');
    expect(basket.getCompare().map((i) => i.slug)).toEqual(['beta-crib']);
    basket.clearCompare();
    expect(basket.getCompare()).toEqual([]);
  });

  test('the tray is local: one localStorage key, no network in the store', () => {
    expect(basket.COMPARE_KEY).toBe('alaya:compare:v1');
    const source = read('src/lib/compare-basket.ts');
    expect(source).not.toMatch(/\bfetch\s*\(/);
    expect(source).not.toMatch(/XMLHttpRequest/);
  });
});

describe('the endpoint that resolves the tray', () => {
  const route = code('src/app/api/compare/products/route.ts');

  test('answers for any published product and nothing else', () => {
    expect(route).toContain("p.status = 'published' AND p.deleted_at IS NULL");
    // the cap is shared with the tray, not re-invented here
    expect(route).toContain('COMPARE_MAX_PRODUCTS');
    expect(read('src/lib/compare-fields.ts')).toContain('COMPARE_MAX_PRODUCTS = 4');
  });

  test('leaks no commercial field — no price, no rating, no tracking, no affiliate URL', () => {
    for (const forbidden of ['current_price', 'previous_price', 'rating', 'review_count', 'affiliate_url', 'tracking_id']) {
      expect(route).not.toContain(forbidden);
    }
  });

  test('keeps the tray order, never the scan order', () => {
    expect(route).toContain('slugs');
    expect(route).toMatch(/\.map\(\(slug\) => bySlug\.get\(slug\)\)/);
  });

  test('it never reads or writes an editorial comparisons row', () => {
    expect(route).not.toContain('comparisons');
  });
});

describe('the shopper can actually reach it', () => {
  test('a product card carries the compare control', () => {
    const card = read('src/components/public/ProductCard.tsx');
    expect(card).toContain("import CompareButton from './CompareButton'");
    expect(card).toContain('<CompareButton');
  });

  test('the product page carries it too', () => {
    const pdp = read('src/app/(public)/product/[slug]/page.tsx');
    expect(pdp).toContain("import CompareButton from '@/components/public/CompareButton'");
    expect(pdp).toContain('<CompareButton');
  });

  test('the header badge shows how many are in the tray', () => {
    const header = read('src/components/public/Header.tsx');
    expect(header).toContain("import CompareBadge from './CompareBadge'");
    expect(header).toContain('<CompareBadge');
    expect(read('src/components/public/CompareBadge.tsx')).toContain('getCompare().length');
  });

  test('/compare renders the board AND keeps the published comparisons', () => {
    const page = read('src/app/(public)/compare/page.tsx');
    expect(page).toContain("import CompareBoard from '@/components/public/CompareBoard'");
    expect(page).toContain('<CompareBoard />');
    expect(page).toContain("FROM comparisons WHERE status = 'published'");
    expect(page).toContain('Published comparisons');
  });
});
