'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import ProductCard from '@/components/public/ProductCard';
import ShoppingListTools from '@/components/public/ShoppingListTools';
import { clearSaved, getSaved, subscribeSaved, type SavedProduct } from '@/lib/wishlist';

/**
 * Client-side shortlist. Everything is read from localStorage after mount so
 * the server render stays deterministic (and empty); the empty state explains
 * the mechanics instead of pretending the list is loading forever.
 */
export default function SavedList() {
  const [items, setItems] = useState<SavedProduct[]>([]);
  const [ready, setReady] = useState(false);
  // Slugs the catalogue no longer sells (archived/purged since they were
  // saved). The saved list lives in localStorage and outlives the products.
  const [drops,setDrops]=useState<string[]>([]);
  const [gone, setGone] = useState<string[]>([]);
  const [usOnly,setUsOnly]=useState<string[]>([]);

  useEffect(() => {
    const sync = () => {
      setItems(getSaved());
      setReady(true);
    };
    sync();
    return subscribeSaved(sync);
  }, []);

  /**
   * VERIFY THE SHORTLIST AGAINST THE CATALOGUE (2026-11-19 audit).
   * Before this, a product removed after being saved left a card that linked
   * to /product/<slug> → 404. One bounded request; a failure is silent (the
   * list still renders — an offline visitor keeps their list rather than
   * losing it to a failed check).
   */
  useEffect(() => {
    if (!ready || items.length === 0) return;
    const controller = new AbortController();
    const slugs = items.map((i) => i.slug).slice(0, 200);
    // Chunk long lists to keep the URL below common proxy limits. Only hide
    // items if every batch succeeded; a partial outage must not erase a list.
    const chunks = Array.from({ length: Math.ceil(slugs.length / 20) }, (_, i) => slugs.slice(i * 20, (i + 1) * 20));
    Promise.all(chunks.map((chunk) => fetch(`/api/products/available?watch=1&slugs=${encodeURIComponent(chunk.join(','))}`, {
      signal: controller.signal,
    }).then((res) => res.ok ? res.json() : null)))
      .then((batches) => {
        if (batches.some((data) => !data || !Array.isArray(data.slugs))) return;
        const live = new Set<string>(batches.flatMap((data) => data.slugs));
        if(controller.signal.aborted)return;
        setDrops(batches.flatMap(data=>Array.isArray(data.drops)?data.drops:[]));
        setGone(slugs.filter((slug) => !live.has(slug)));
        setUsOnly(batches.flatMap(data=>Array.isArray(data.usOnlySlugs)?data.usOnlySlugs:[]));
      })
      .catch(() => {});
    return () => controller.abort();
  }, [ready, items]);

  const visibleItems = gone.length ? items.filter((i) => !gone.includes(i.slug)) : items;

  if (!ready) {
    return (
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton aspect-[4/3] w-full rounded-[18px]" />)}
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="fade-in-up rounded-[18px] border border-cardline bg-white px-6 py-16 text-center">
        <span aria-hidden="true" className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-line bg-white text-plum">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
          </svg>
        </span>
        <p className="mt-5 text-[17px] font-semibold text-[#0f1111]">Nothing saved yet</p>
        <p className="mx-auto mt-2 max-w-sm text-sm text-ink-muted">
          Browse the catalogue and tap the heart on anything worth a second look. Your list stays private to this browser.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link href="/products" className="inline-flex items-center rounded-md bg-forest px-5 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-forest-deep">Browse products</Link>
          <Link href="/categories" className="inline-flex items-center rounded-md border border-cardline bg-white px-5 py-2.5 text-[13px] font-semibold text-[#0f1111] transition-colors hover:border-line-strong">Shop by department</Link>
        </div>
      </div>
    );
  }

  if (visibleItems.length === 0) {
    // Every saved product has left the catalogue: say that, do not show an
    // empty grid under a "3 items saved" count.
    return (
      <div className="fade-in-up rounded-[18px] border border-cardline bg-white px-6 py-16 text-center">
        <p className="text-[17px] font-semibold text-[#0f1111]">These products are no longer available</p>
        <p className="mx-auto mt-2 max-w-md text-sm text-ink-muted">
          These items have left the catalogue or are not offered in your current shopping region. They remain saved on this device.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => { clearSaved(); setGone([]); }}
            className="inline-flex items-center rounded-md border border-cardline bg-white px-5 py-2.5 text-[13px] font-semibold text-[#0f1111] transition-colors hover:border-line-strong"
          >
            Clear the list
          </button>
          <Link href="/products" className="inline-flex items-center rounded-md bg-forest px-5 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-forest-deep">
            Browse products
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div>
      {gone.length > 0 && (
        <p className="mb-4 rounded-md border border-line bg-paper px-3 py-2 text-[12.5px] text-ink-muted" role="status">
          {gone.length} saved {gone.length === 1 ? 'product is' : 'products are'} unavailable in your current shopping region or catalogue, and hidden from this view.
        </p>
      )}
      <div className="mb-6 flex items-center justify-between">
        <p className="text-sm text-ink-muted">
          {visibleItems.length} {visibleItems.length === 1 ? 'item' : 'items'} saved on this device
        </p>
        <button
          type="button"
          onClick={() => clearSaved()}
          className="text-xs text-ink-muted underline underline-offset-4 transition hover:text-accent"
        >
          Clear all
        </button>
      </div>
      <ShoppingListTools items={visibleItems} />
      <p className="mb-4 text-sm text-ink-muted">When you open this list, we check for price drops recorded in the past week and confirmed in your market within 24 hours. Check the final price at the retailer.</p>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
        {visibleItems.map((item) => (
          /* The saved list mounts after <RevealObserver> has run, so these
             cards are never registered by it — they carry their own one-shot
             entrance instead and are visible even if no observer exists. */
          <div key={item.slug} className="card-in">
            {drops.includes(item.slug)&&<p className="mb-2 rounded-lg bg-[#e4ecd9] px-3 py-2 text-sm font-medium" role="status">Price drop recorded this week</p>}
            <ProductCard
              product={{ slug: item.slug, name: item.name, brand_name: item.brand, primary_image: item.image,global_market_scope:usOnly.includes(item.slug)?'us_only':undefined }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
