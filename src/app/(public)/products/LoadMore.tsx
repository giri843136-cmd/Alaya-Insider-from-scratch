'use client';
import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';

// "Load more" for /products: fetches the next page from the same
// /api/products implementation the server grid uses and appends lightweight
// cards below it, instead of forcing a full page reload for every batch.
// Numbered pagination remains below for deep links and crawlers.
export default function LoadMore({ baseQuery, initialPage, totalPages, limit }: {
  baseQuery: string;
  initialPage: number;
  totalPages: number;
  limit: number;
}) {
  const [extra, setExtra] = useState<any[]>([]);
  const [page, setPage] = useState(initialPage);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (page >= totalPages) return null;
  const load = async () => {
    setBusy(true);
    setError(false);
    try {
      const res = await fetch(`/api/products?${baseQuery}&page=${page + 1}&limit=${limit}`);
      if (!res.ok) throw new Error('unavailable');
      const data = await res.json();
      setExtra((prev) => [...prev, ...(data.products || [])]);
      setPage(page + 1);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-10">
      {extra.length > 0 && (
        <div className="grid grid-cols-1 gap-5 product-grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 xl:gap-6">
          {extra.map((p: any) => (
            <Link key={p.slug} href={`/product/${p.slug}`} className="group block overflow-hidden rounded-[18px] border border-line bg-white">
              {p.primary_image ? (
                <Image src={p.primary_image} alt={p.name || ''} width={420} height={530} className="aspect-[42/53] w-full object-cover" referrerPolicy="no-referrer" />
              ) : null}
              <div className="p-4">
                {p.brand_name ? <p className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">{p.brand_name}</p> : null}
                <h3 className="mt-1 line-clamp-2 text-[14px] font-medium leading-snug">{p.name}</h3>
                <p className="mt-2 text-[12px] text-ink-muted">View details</p>
              </div>
            </Link>
          ))}
        </div>
      )}
      <div className="mt-8 text-center">
        <button type="button" onClick={load} disabled={busy} className="btn btn-primary">
          {busy ? 'Loading…' : `Load more products (${Math.min(limit, (totalPages - page) * limit)} more)`}
        </button>
        {error && <p role="status" className="mt-3 text-sm text-ink-muted">Could not load more right now — try the numbered pages below.</p>}
      </div>
    </div>
  );
}
