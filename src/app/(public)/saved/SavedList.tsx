'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import ProductCard from '@/components/public/ProductCard';
import { clearSaved, getSaved, subscribeSaved, type SavedProduct } from '@/lib/wishlist';

/**
 * Client-side shortlist. Everything is read from localStorage after mount so
 * the server render stays deterministic (and empty); the empty state explains
 * the mechanics instead of pretending the list is loading forever.
 */
export default function SavedList() {
  const [items, setItems] = useState<SavedProduct[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const sync = () => {
      setItems(getSaved());
      setReady(true);
    };
    sync();
    return subscribeSaved(sync);
  }, []);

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

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <p className="text-sm text-ink-muted">
          {items.length} {items.length === 1 ? 'item' : 'items'} saved on this device
        </p>
        <button
          type="button"
          onClick={() => clearSaved()}
          className="text-xs text-ink-muted underline underline-offset-4 transition hover:text-accent"
        >
          Clear all
        </button>
      </div>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
        {items.map((item) => (
          /* The saved list mounts after <RevealObserver> has run, so these
             cards are never registered by it — they carry their own one-shot
             entrance instead and are visible even if no observer exists. */
          <div key={item.slug} className="card-in">
            <ProductCard
              product={{ slug: item.slug, name: item.name, brand_name: item.brand, primary_image: item.image }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
