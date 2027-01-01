'use client';

import { useEffect, useState } from 'react';
import ProductCard from './ProductCard';
import { clearRecent, getRecent, recordRecent, RECENT_EVENT, RECENT_KEY, type RecentProduct } from '@/lib/recently-viewed';

export function RecordProductView({ product }: { product: RecentProduct }) {
  useEffect(() => { recordRecent(product); }, [product.slug, product.name, product.brand, product.image]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export default function RecentlyViewed() {
  const [items, setItems] = useState<(RecentProduct&{global_market_scope?:string})[]>([]);
  const [suggestions, setSuggestions] = useState<Array<{slug: string; name: string; primary_image: string | null; brand_name: string | null; category_name: string | null}>>([]);
  useEffect(() => {
    let controller: AbortController | undefined;
    let generation = 0;
    const update = () => {
      controller?.abort();
      const currentGeneration = ++generation;
      const recent = getRecent();
      if (!recent.length) { setItems([]); setSuggestions([]); return; }
      controller = new AbortController();
      fetch(`/api/products/recommendations?slugs=${encodeURIComponent(recent.map(p => p.slug).join(','))}`, { signal: controller.signal })
        .then(res => res.ok ? res.json() : null)
        .then(data => { if (generation === currentGeneration && Array.isArray(data?.products)) setSuggestions(data.products); })
        .catch(() => {});
      fetch(`/api/products/available?slugs=${encodeURIComponent(recent.map(p => p.slug).join(','))}`, { signal: controller.signal })
        .then(res => res.ok ? res.json() : null)
        .then(data => { if (generation === currentGeneration && Array.isArray(data?.slugs)) { const live = new Set(data.slugs); const scoped=new Set(Array.isArray(data.usOnlySlugs)?data.usOnlySlugs:[]);setItems(recent.filter(p=>live.has(p.slug)).slice(0,8).map(p=>({...p,global_market_scope:scoped.has(p.slug)?'us_only':undefined}))); } })
        .catch(() => {});
    };
    const storage = (e: StorageEvent) => { if (e.key === RECENT_KEY) update(); };
    update();
    window.addEventListener(RECENT_EVENT, update);
    window.addEventListener('storage', storage);
    return () => { generation++; controller?.abort(); window.removeEventListener(RECENT_EVENT, update); window.removeEventListener('storage', storage); };
  }, []);
  if (!items.length) return null;
  return <><section className="container-page py-8" aria-label="Recently viewed products">
    <div className="mb-4 flex items-end justify-between gap-4"><div><h2 className="text-xl font-bold">Recently viewed</h2><p className="text-sm text-ink-muted">Your history is stored on this device; recent products are used to request suggestions.</p></div><button type="button" onClick={clearRecent} className="text-sm underline">Clear history</button></div>
    <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{items.map(item => <div key={item.slug} className="card-in"><ProductCard product={{ ...item, primary_image: item.image, brand_name: item.brand }} /></div>)}</div>
  </section>{suggestions.length > 0 && <section className="container-page pb-8" aria-label="Suggestions based on your browsing"><h2 className="text-xl font-bold">More to explore</h2><p className="mb-4 text-sm text-ink-muted">From categories you recently viewed.</p><div className="grid grid-cols-2 gap-4 md:grid-cols-4">{suggestions.map(item => <div key={item.slug} className="card-in"><ProductCard product={item} /></div>)}</div></section>}</>;
}
