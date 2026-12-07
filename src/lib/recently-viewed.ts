'use client';

export type RecentProduct = { slug: string; name: string; brand?: string; image?: string };
export const RECENT_KEY = 'alaya:recent:v1';
export const RECENT_EVENT = 'alaya:recent-changed';
const LIMIT = 12;

export function getRecent(): RecentProduct[] {
  if (typeof window === 'undefined') return [];
  try {
    const value = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(value) ? value.filter((p): p is RecentProduct =>
      p && typeof p.slug === 'string' && /^[a-z0-9-]{1,120}$/.test(p.slug) && typeof p.name === 'string').slice(0, LIMIT) : [];
  } catch { return []; }
}
export function recordRecent(product: RecentProduct) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify([product, ...getRecent().filter(p => p.slug !== product.slug)].slice(0, LIMIT)));
    window.dispatchEvent(new Event(RECENT_EVENT));
  } catch { /* Browsing remains usable when storage is unavailable. */ }
}
export function clearRecent() {
  try { localStorage.removeItem(RECENT_KEY); window.dispatchEvent(new Event(RECENT_EVENT)); } catch { /* storage disabled */ }
}
