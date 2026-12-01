'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getCompare, subscribeCompare } from '@/lib/compare-basket';

/**
 * The header's comparison affordance. Replaces the bare "Compare" link whose
 * count nobody could see: the tray is the visitor's, so the chrome says how many
 * products are standing in it. Count is 0 until hydration — the same honesty the
 * saved badge keeps, because the tray lives only in the browser.
 */
export default function CompareBadge({ className = '' }: { className?: string }) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    const sync = () => setCount(getCompare().length);
    sync();
    return subscribeCompare(sync);
  }, []);

  return (
    <Link
      href="/compare"
      aria-label={count > 0 ? `Compare (${count} products)` : 'Compare products'}
      className={`group relative inline-flex h-9 items-end gap-1 rounded border border-transparent px-1.5 text-[#1a1206] transition hover:border-[#1a1206]/40 ${className}`}
    >
      <span className="relative">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M8 4v16M16 4v16M3 8h5M16 8h5M3 16h5M16 16h5" />
        </svg>
        {count > 0 && (
          <span className="absolute -right-2 -top-2 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-forest px-1 text-[10px] font-bold leading-none text-white">
            {count}
          </span>
        )}
      </span>
      <span className="pb-0.5 text-[12.5px] font-semibold leading-none" aria-hidden="true">
        Compare
      </span>
    </Link>
  );
}
