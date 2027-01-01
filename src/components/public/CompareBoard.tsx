'use client';

import { useSearchParams } from 'next/navigation';
import Image from 'next/image';
import { isLinkedSupplierImage } from '@/lib/linked-supplier-images';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import {
  COMPARE_LIMIT,
  clearCompare,
  getCompare,
  removeFromCompare,
  subscribeCompare,
} from '@/lib/compare-basket';

/**
 * THE SHOPPER'S OWN COMPARISON.
 *
 * Owner, 2026-11-30: "comparison that should be completely user choice what
 * ever the user want to compare the product he can compare side by side."
 *
 * So this board is built the other way round from the editorial comparisons on
 * the same page: nothing is curated. The shopper puts any published product in
 * the tray — from a card, from a product page, from the header's search results —
 * and the columns follow. The tray is local to the browser
 * (src/lib/compare-basket.ts); the rows are fetched from /api/compare/products,
 * which answers for any published slug.
 *
 * There is deliberately NO search field on this board: the storefront has one
 * search box and it lives in the header (owner ruling 2026-11-26, pinned by
 * unit-search-single-surface). A picker here would be the second one.
 *
 * Two things it deliberately does NOT do: invent a row ("Rating: —", "Price: —")
 * for data the catalogue has no public value for, and print a price. Prices stay
 * on the product page where the geo-resolved, tracked button lives; a comparison
 * that guessed them would be the one dishonest surface on the site.
 */

type CompareRow = {
  slug: string;
  name: string;
  global_market_scope?:string;
  brand: string;
  category: string;
  category_slug: string;
  image: string;
  image_alt: string;
  summary: string;
  best_for: string;
  why: string;
  pros: string[];
  cons: string[];
  specs: Record<string, unknown>;
};

export default function CompareBoard() {
  const shared=useSearchParams()?.get('slugs')?.slice(0,1200)||'';
  return <Board key={shared} shared={shared} />;
}

function Board({shared}:{shared:string}) {
  const [items, setItems] = useState<{ slug: string; name: string }[]>(()=>
    Array.from(new Set(shared.split(',').filter(s=>/^[a-z0-9-]{1,220}$/i.test(s))))
      .slice(0,COMPARE_LIMIT).map(slug=>({slug,name:slug.replaceAll('-', ' ')})));
  const [rows, setRows] = useState<CompareRow[]>([]);
  // Which tray key the rows on screen belong to. `loading` is derived from it,
  // not stored: a synchronous setState inside the fetch effect is exactly the
  // cascading-render pattern the lint rule (rightly) refuses.
  const [loadedKey, setLoadedKey] = useState('');
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [note, setNote] = useState('');

  // ── The tray ────────────────────────────────────────────────────────────
  useEffect(() => {
    if(shared)return;
    const sync = () => setItems(getCompare());
    sync();
    return subscribeCompare(sync);
  }, [shared]);

  // ── The rows for whatever is in it ───────────────────────────────────────
  const slugsKey = items.map((i) => i.slug).join(',');
  const requestKey = JSON.stringify([slugsKey, retry]);
  useEffect(() => {
    if (!slugsKey) return;
    const controller = new AbortController();
    fetch(`/api/compare/products?slugs=${encodeURIComponent(slugsKey)}`, {
      cache: 'no-store', signal: controller.signal,
    }).then(async response => {
      if (!response.ok) throw new Error('Comparison unavailable');
      const data = await response.json();
      if (!Array.isArray(data?.products)) throw new Error('Invalid comparison');
      if (controller.signal.aborted) return;
      setRows(data.products);
      setFailed(false);
      setLoadedKey(requestKey);
    }).catch(() => {
      if (controller.signal.aborted) return;
      setRows([]);
      setFailed(true);
      setLoadedKey(requestKey);
    });
    return () => controller.abort();
  }, [slugsKey, requestKey]);

  const loading = !!slugsKey && loadedKey !== requestKey;
  const unavailable = items.filter(item => !rows.some(row => row.slug === item.slug));

  const remove = (slug: string) => {
    if(shared){setItems(old=>old.filter(i=>i.slug!==slug));return;}
    removeFromCompare(slug);
    setItems(getCompare());
    setNote('Removed.');
  };

  const clear = () => {
    if(shared){setItems([]);return;}
    clearCompare();
    setItems(getCompare());
    setNote('Comparison cleared.');
  };

  // Every specification key any column carries, in first-seen order — the table
  // only ever asks a row it can answer for at least one product.
  const specKeys = useMemo(() => {
    const keys: string[] = [];
    for (const row of rows) {
      for (const key of Object.keys(row.specs || {})) {
        if (!keys.includes(key)) keys.push(key);
      }
    }
    return keys.slice(0, 12);
  }, [rows]);

  const specValue = (row: CompareRow | undefined, key: string) => {
    const raw = row?.specs?.[key];
    if (raw === undefined || raw === null) return '—';
    if (Array.isArray(raw)) return raw.join(', ');
    return String(raw);
  };

  return (
    <section id="your-comparison" className="mb-12" aria-labelledby="your-comparison-heading">
      <div className="mb-5 border-b border-line pb-4">
        <h2 id="your-comparison-heading" className="font-display text-[clamp(1.35rem,2.2vw,1.9rem)] leading-tight tracking-[-0.02em] text-ink">
          {shared ? 'Selected comparison' : 'Build your own comparison'}
        </h2>
        <p className="mt-1.5 max-w-[62ch] text-[13px] leading-relaxed text-ink-muted">
          {shared ? <Link className="underline" href="/compare">Return to my own comparison</Link> :
            <>Choose up to {COMPARE_LIMIT} products. Your list stays on this device.</>}
        </p>
      </div>

      {/* No search field here, by ruling: the storefront has exactly ONE search
          box and it is the header's (owner, 2026-11-26 — pinned by
          unit-search-single-surface). So the way to fill the tray is said out
          loud instead of being re-implemented beside it. */}
      {!shared && <div className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-ivory/40 px-3.5 py-2.5">
        <p className="text-[12.5px] leading-relaxed text-ink-muted">
          To add a product, press <span className="font-semibold text-ink">Compare</span> on its card or on its
          product page. Anything in the catalogue can go in.
        </p>
        <Link href="/products" className="ml-auto rounded-md border border-line px-3 py-1.5 text-[11.5px] font-semibold text-ink transition hover:border-line-strong hover:bg-white">
          Browse products
        </Link>
      </div>}
      <p className="sr-only" aria-live="polite">{note}</p>

      {/* Empty tray */}
      {items.length === 0 ? (
        <div className="rounded-[14px] border border-dashed border-line bg-ivory/50 p-8 text-center">
          <p className="text-[13.5px] font-medium text-ink">Nothing in your comparison yet.</p>
          <p className="mx-auto mt-1 max-w-[46ch] text-[12.5px] leading-relaxed text-ink-muted">
            Press Compare on any product card or product page and it lands here.
          </p>
        </div>
      ) : (
        <>
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-[12px] text-ink-muted">
              {items.length} of {COMPARE_LIMIT} chosen
              {loading ? ' · loading details…' : ''}
            </p>
            <button type="button" onClick={clear} className="rounded border border-line px-2.5 py-1 text-[11.5px] font-semibold text-ink-muted transition hover:border-line-strong hover:text-ink">
              Clear all
            </button>
          </div>

          {!loading && failed && (
            <div role="alert" className="rounded-lg border border-line p-4 text-sm">
              We couldn’t load your comparison. Your choices are still here.
              <button type="button" className="ml-3 underline" onClick={() => setRetry(n => n + 1)}>Try again</button>
            </div>
          )}
          {!loading && !failed && unavailable.map(item => (
            <div key={item.slug} className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-line p-3 text-sm">
              <span>{item.name} is not available in this shopping region or has left the catalogue.</span>
              <button type="button" className="underline" onClick={() => remove(item.slug)}>Remove</button>
            </div>
          ))}
          {!loading && !failed && rows.length > 0 && <>
          {/* Desktop / tablet: the side-by-side table */}
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full table-fixed border-separate border-spacing-0 text-[13px]" data-testid="compare-table">
              <thead>
                <tr>
                  <th className="w-32 border-b border-line p-3 text-left align-bottom text-[10.5px] font-semibold uppercase tracking-[0.14em] text-warm">
                    Product
                  </th>
                  {rows.map((row) => (
                    <th key={row.slug} className="border-b border-line p-3 text-left align-bottom">
                      <div className="space-y-2">
                        {row.image ? (
                          <Image unoptimized={isLinkedSupplierImage(row.image)} referrerPolicy="no-referrer" src={row.image} alt={row.image_alt} width={320} height={320} className="h-28 w-28 rounded-lg object-cover" />
                        ) : (
                          <span className="block h-28 w-28 rounded-lg bg-ivory" aria-hidden="true" />
                        )}
                        <Link href={`/product/${row.slug}`} className="block text-[12.5px] font-semibold leading-snug text-ink hover:underline">
                          {row.name}{row.global_market_scope==='us_only'?' · United States only':''}
                        </Link>
                        {row.brand && (
                          <span className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-warm">{row.brand}</span>
                        )}
                        <button
                          type="button"
                          onClick={() => remove(row.slug)}
                          className="text-[11.5px] font-semibold text-ink-muted underline-offset-2 hover:text-accent hover:underline"
                        >
                          Remove
                        </button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <Row label="Category">
                  {rows.map((row) => (
                    <Cell key={row.slug}>
                      {row.category_slug ? (
                        <Link href={`/category/${row.category_slug}`} className="hover:underline">{row.category || '—'}</Link>
                      ) : (
                        row.category || '—'
                      )}
                    </Cell>
                  ))}
                </Row>
                <Row label="Best for">
                  {rows.map((row) => <Cell key={row.slug}>{row.best_for || '—'}</Cell>)}
                </Row>
                {specKeys.map((key) => (
                  <Row key={key} label={key}>
                    {rows.map((row) => <Cell key={row.slug}>{specValue(row, key)}</Cell>)}
                  </Row>
                ))}
                <Row label="Top advantage">
                  {rows.map((row) => (
                    <Cell key={row.slug} className="text-forest">{row.pros[0] || '—'}</Cell>
                  ))}
                </Row>
                <Row label="Main limitation">
                  {rows.map((row) => (
                    <Cell key={row.slug} className="text-[#b12704]">{row.cons[0] || '—'}</Cell>
                  ))}
                </Row>
                <Row label="Action">
                  {rows.map((row) => (
                    <Cell key={row.slug}>
                      <Link
                        href={`/product/${row.slug}`}
                        className="inline-block rounded-md bg-forest px-3.5 py-2 text-[11.5px] font-semibold text-white transition hover:bg-forest/90"
                      >
                        View product
                      </Link>
                    </Cell>
                  ))}
                </Row>
              </tbody>
            </table>
          </div>

          {/* Phones: one card per product, in the same order */}
          <div className="space-y-4 sm:hidden">
            {rows.map((row) => (
              <article key={row.slug} className="rounded-[14px] border border-cardline bg-white p-4">
                <div className="flex gap-3">
                  {row.image ? (
                    <Image unoptimized={isLinkedSupplierImage(row.image)} referrerPolicy="no-referrer" src={row.image} alt={row.image_alt} width={160} height={160} className="h-20 w-20 flex-none rounded-lg object-cover" />
                  ) : (
                    <span className="h-20 w-20 flex-none rounded-lg bg-ivory" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    <Link href={`/product/${row.slug}`} className="block text-[13px] font-semibold leading-snug text-ink hover:underline">
                      {row.name}{row.global_market_scope==='us_only'?' · United States only':''}
                    </Link>
                    {row.brand && <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-warm">{row.brand}</p>}
                    {row.best_for && <p className="mt-1 text-[12px] leading-relaxed text-ink-muted"><strong>Best for:</strong> {row.best_for}</p>}
                  </div>
                </div>
                {row.summary && <p className="mt-3 line-clamp-4 text-[13px] leading-relaxed text-ink-muted">{row.summary}</p>}
                <dl className="mt-2 divide-y divide-line">
                  {specKeys.filter(key=>row.specs[key]).slice(0,6).map(key=><div key={key} className="grid grid-cols-2 gap-2 py-2 text-xs">
                    <dt className="text-ink-muted">{key}</dt><dd className="break-words">{specValue(row,key)}</dd>
                  </div>)}
                </dl>
                {row.pros[0] && <p className="mt-2 text-[12.5px] text-forest">+ {row.pros[0]}</p>}
                {row.cons[0] && <p className="mt-1 text-[12.5px] text-[#b12704]">− {row.cons[0]}</p>}
                <div className="mt-3 flex items-center gap-3">
                  <Link href={`/product/${row.slug}`} className="inline-block rounded-md bg-forest px-3.5 py-2 text-[11.5px] font-semibold text-white">
                    View product
                  </Link>
                  <button type="button" onClick={() => remove(row.slug)} className="text-[11.5px] font-semibold text-ink-muted underline-offset-2 hover:underline">
                    Remove
                  </button>
                </div>
              </article>
            ))}
          </div>
          </>}
        </>
      )}
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <tr className="align-top even:bg-ivory/40">
      <th scope="row" className="border-b border-line/70 p-3 text-left text-[11.5px] font-medium text-ink-muted">{label}</th>
      {children}
    </tr>
  );
}

function Cell({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <td className={`border-b border-line/70 p-3 text-[12.5px] leading-relaxed text-ink ${className}`}>{children}</td>;
}
