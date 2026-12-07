'use client';

import { useEffect, useState } from 'react';
import type { SavedProduct } from '@/lib/wishlist';

const KEY = 'alaya:list-quantities:v1';
type Quantities = Record<string, number>;
function readQuantities(): Quantities {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || '{}');
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
    return Object.fromEntries(Object.entries(data).filter(([slug, n]) => /^[a-z0-9-]{1,220}$/.test(slug) && Number.isInteger(n) && Number(n) >= 1 && Number(n) <= 99)) as Quantities;
  } catch { return {}; }
}
export default function ShoppingListTools({ items }: { items: SavedProduct[] }) {
  const [quantities, setQuantities] = useState<Quantities>({});
  const [message, setMessage] = useState('');
  useEffect(() => {
    const sync = () => setQuantities(readQuantities());
    sync();
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  function update(slug: string, value: string) {
    const next = { ...quantities, [slug]: Math.max(1, Math.min(99, Number(value) || 1)) };
    setQuantities(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { setMessage('Could not save quantities on this device.'); }
  }
  const text = () => ['My Alaya Insider shopping list', ...items.map(item => `${quantities[item.slug] || 1} × ${item.name} — ${window.location.origin}/product/${encodeURIComponent(item.slug)}`), '', 'Prices and availability are set by the retailer.'].join('\n');
  async function copy() {
    try { await navigator.clipboard.writeText(text()); setMessage('List copied.'); } catch { setMessage('Could not copy the list. Please check your browser permissions.'); }
  }
  return <section className="mb-8 rounded-xl border border-cardline bg-white p-5" aria-label="Shopping list">
    <h2 className="text-lg font-bold">Your shopping list</h2>
    <p className="mt-1 text-sm text-ink-muted">Choose quantities for planning. This is not a checkout; check prices and availability at the retailer. Your list stays on this device.</p>
    <ul className="mt-4 divide-y divide-cardline">{items.map(item => <li key={item.slug} className="flex items-center justify-between gap-4 py-2 text-sm"><span>{item.name}</span><label className="flex shrink-0 items-center gap-2">Qty <select aria-label={`Quantity for ${item.name}`} value={quantities[item.slug] || 1} onChange={e => update(item.slug, e.target.value)} className="rounded border border-cardline bg-white px-2 py-1">{Array.from({length: 99}, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select></label></li>)}</ul>
    <div className="mt-4 flex flex-wrap gap-3"><button type="button" onClick={copy} className="rounded-md bg-forest px-4 py-2 text-sm font-semibold text-white">Copy list</button><button type="button" onClick={() => { window.location.href = `mailto:?subject=${encodeURIComponent('My Alaya Insider shopping list')}&body=${encodeURIComponent(text())}`; }} className="rounded-md border border-cardline px-4 py-2 text-sm font-semibold">Email list</button></div>
    <p aria-live="polite" className="mt-2 text-sm text-ink-muted">{message}</p>
  </section>;
}
