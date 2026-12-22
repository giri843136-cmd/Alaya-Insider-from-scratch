'use client';

/**
 * Saved items ("wishlist") — a purely local, account-free feature.
 *
 * This account-free shopping list stays in the browser. This module makes no
 * network requests, and the list is not shared across devices.
 *
 * Kept deliberately tiny: one key, one event, one shape. Every consumer reads
 * through these helpers so the header badge, the card hearts and /saved can
 * never disagree.
 */

export interface SavedProduct {
  slug: string;
  name: string;
  brand?: string;
  image?: string;
  savedAt: number;
}

export const SAVED_KEY = 'alaya:saved:v1';
export const SAVED_EVENT = 'alaya:saved-changed';

// Quota failures must not leave cards and badges showing different lists.
const temporary = new WeakMap<Window, SavedProduct[]>();
export function isSavedTemporary() {
  return typeof window !== 'undefined' && temporary.has(window);
}

function read(): SavedProduct[] {
  if (typeof window === 'undefined') return [];
  const snapshot = temporary.get(window);
  if (snapshot) return snapshot.slice();
  try {
    const raw = window.localStorage.getItem(SAVED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedProduct =>
        !!item && typeof item.slug === 'string' && typeof item.name === 'string',
    );
  } catch {
    return [];
  }
}

function write(items: SavedProduct[]): void {
  if (typeof window === 'undefined') return;
  items = items.slice(0, 200);
  try {
    window.localStorage.setItem(SAVED_KEY, JSON.stringify(items));
    temporary.delete(window);
  } catch {
    temporary.set(window, items);
  }
  window.dispatchEvent(new CustomEvent(SAVED_EVENT, { detail: items }));
}

export function getSaved(): SavedProduct[] {
  return read().sort((a, b) => b.savedAt - a.savedAt);
}

export function isSaved(slug: string): boolean {
  return read().some((item) => item.slug === slug);
}

export function toggleSaved(product: Omit<SavedProduct, 'savedAt'>): boolean {
  const items = read();
  const existing = items.findIndex((item) => item.slug === product.slug);
  if (existing >= 0) {
    items.splice(existing, 1);
    write(items);
    return false;
  }
  write([{ ...product, savedAt: Date.now() }, ...items]);
  return true;
}

export function clearSaved(): void {
  write([]);
}

/** Subscribe to changes from this tab (custom event) and other tabs (storage). */
export function subscribeSaved(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === SAVED_KEY) handler();
  };
  window.addEventListener(SAVED_EVENT, handler);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(SAVED_EVENT, handler);
    window.removeEventListener('storage', onStorage);
  };
}

/** Add a selection without silently removing existing items. */
export function mergeSaved(products: Array<Omit<SavedProduct, 'savedAt'>>): number {
  const existing = read();
  const seen = new Set(existing.map(item => item.slug));
  const fresh = products.filter(item => {
    if (!item || !/^[a-z0-9-]{1,220}$/.test(item.slug) || typeof item.name !== 'string' || seen.has(item.slug)) return false;
    seen.add(item.slug); return true;
  }).map(item => ({ ...item, savedAt: Date.now() }));
  const result = [...existing, ...fresh].slice(0, 200);
  write(result);
  return result.length;
}
