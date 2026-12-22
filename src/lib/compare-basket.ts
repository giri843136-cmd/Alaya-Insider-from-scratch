'use client';

import { COMPARE_MAX_PRODUCTS } from './compare-fields';

/**
 * The shopper's own comparison tray.
 *
 * Owner, 2026-11-30: "comparison that should be completely user choice what ever
 * the user want to compare the product he can compare side by side." Until now
 * comparisons were editorial only — an admin-authored row of product ids, and
 * the shopper could not add anything. This is the shopper's half: pick any
 * products from anywhere on the site and see them side by side.
 *
 * Same shape as the saved-items store (src/lib/wishlist.ts), for the same
 * reason: this is an affiliate catalogue with no cart and no customer account,
 * so the browser is the whole store. One key, one event, one reader — every
 * consumer (card control, product page, header badge, /compare board) reads
 * through these helpers and can never disagree.
 *
 * The cap is a reading limit, not a permission one: four columns is as many as
 * a phone-width table can hold without becoming a spreadsheet. The fifth
 * request is refused with a reason, never silently swallowed.
 */

export interface CompareItem {
  slug: string;
  name: string;
  brand?: string;
  image?: string;
  addedAt: number;
}

export const COMPARE_KEY = 'alaya:compare:v1';
export const COMPARE_EVENT = 'alaya:compare-changed';

/** How many products can stand side by side (shared with the resolve endpoint). */
export const COMPARE_LIMIT = COMPARE_MAX_PRODUCTS;

export type AddResult = { ok: true; added: boolean } | { ok: false; reason: 'full' };

// Quota failures must not leave cards and badges showing different lists.
const temporary = new WeakMap<Window, CompareItem[]>();
export function isCompareTemporary() {
  return typeof window !== 'undefined' && temporary.has(window);
}

function read(): CompareItem[] {
  if (typeof window === 'undefined') return [];
  const snapshot = temporary.get(window);
  if (snapshot) return snapshot.slice();
  try {
    const raw = window.localStorage.getItem(COMPARE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is CompareItem =>
          !!item && typeof item.slug === 'string' && typeof item.name === 'string',
      )
      .slice(0, COMPARE_LIMIT);
  } catch {
    return [];
  }
}

function write(items: CompareItem[]): void {
  if (typeof window === 'undefined') return;
  items = items.slice(0, COMPARE_LIMIT);
  try {
    window.localStorage.setItem(COMPARE_KEY, JSON.stringify(items));
    temporary.delete(window);
  } catch {
    temporary.set(window, items);
  }
  window.dispatchEvent(new CustomEvent(COMPARE_EVENT, { detail: items }));
}

export function getCompare(): CompareItem[] {
  return read();
}

export function isComparing(slug: string): boolean {
  return read().some((item) => item.slug === slug);
}

/** Add if absent. Returns why it did nothing rather than pretending it worked. */
export function addToCompare(product: Omit<CompareItem, 'addedAt'>): AddResult {
  const items = read();
  const existing = items.find((item) => item.slug === product.slug);
  if (existing) return { ok: true, added: false };
  if (items.length >= COMPARE_LIMIT) return { ok: false, reason: 'full' };
  write([...items, { ...product, addedAt: Date.now() }]);
  return { ok: true, added: true };
}

export function removeFromCompare(slug: string): void {
  write(read().filter((item) => item.slug !== slug));
}

/** The card/product-page control: add when out, remove when in. */
export function toggleCompare(product: Omit<CompareItem, 'addedAt'>): AddResult {
  if (isComparing(product.slug)) {
    removeFromCompare(product.slug);
    return { ok: true, added: false };
  }
  return addToCompare(product);
}

export function clearCompare(): void {
  write([]);
}

/** Subscribe to changes from this tab (custom event) and other tabs (storage). */
export function subscribeCompare(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === COMPARE_KEY) handler();
  };
  const onLocal = () => handler();
  window.addEventListener('storage', onStorage);
  window.addEventListener(COMPARE_EVENT, onLocal);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(COMPARE_EVENT, onLocal);
  };
}
