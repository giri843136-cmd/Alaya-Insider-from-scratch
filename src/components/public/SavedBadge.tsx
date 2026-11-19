'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getSaved, subscribeSaved } from '@/lib/wishlist';

/** Header affordance for locally saved products. Count is 0 until hydration. */
export default function SavedBadge({ className = '' }: { className?: string }) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    const sync = () => setCount(getSaved().length);
    sync();
    return subscribeSaved(sync);
  }, []);

  return (
    <Link
      href="/saved"
      aria-label={count > 0 ? `Saved items (${count})` : 'Saved items'}
      /* 2026-11-19 commerce chrome: the saved count sits in the orange bar and
         wears the count-beside-icon shape mass-market storefronts use. */
      className={`group relative inline-flex h-9 items-end gap-1 rounded border border-transparent px-1.5 text-[#1a1206] transition hover:border-[#1a1206]/40 ${className}`}
    >
      <span className="relative">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
        </svg>
        {count > 0 && (
          <span className="absolute -right-2 -top-2 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-forest px-1 text-[10px] font-bold leading-none text-white">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </span>
      <span className="pb-1 text-[12.5px] font-semibold leading-none">
        {count > 0 ? count : 'Saved'}
      </span>
    </Link>
  );
}
