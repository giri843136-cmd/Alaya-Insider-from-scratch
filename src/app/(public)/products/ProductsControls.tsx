'use client';

import { keys, labels, options } from '@/lib/shop-filters';
import { BRAND_PAGE_SIZE, catalogueBrandChoices, catalogueBrandInitials, catalogueHref, type CatalogueBrand, type CatalogueCategory, type CurrentFilters } from '@/lib/catalogue-controls';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

/**
 * P5 (owner ruling 2026-09-22): the ONLY client code left on /products.
 *
 * These controls do not fetch anything — they update the URL (router.push),
 * and the server component re-renders the page with the matching query.
 * That keeps the catalogue grid and its count server-rendered (crawlers and
 * no-JS users see the real thing) while preserving interactive filtering.
 * No second search box here: the header bar is the site's single search input
 * (owner ruling 2026-12-25). Filtering is URL-driven — every control commits
 * the full query through catalogueHref on apply.
 *
 * 2026 refresh: one `FilterForm` now powers both the sticky desktop rail and
 * the mobile filter sheet, so the two can never drift.
 */

export function SortSelect({ current, searching=false, hasPrice = false, hasRating = false }: {
  current: string;
  searching?: boolean;
  /** no priced rows -> a price sort is a no-op, so it is not offered */
  hasPrice?: boolean;
  /** no rated rows -> a rating sort would claim reviews that do not exist */
  hasRating?: boolean;
}) {
  const router = useRouter();
  const setSort = (sort: string) => {
    const params = new URLSearchParams(window.location.search);
    if (sort && (searching || sort !== 'newest')) params.set('sort', sort);
    else params.delete('sort');
    params.delete('page'); // any filter change restarts at page 1
    const qs = params.toString();
    router.push(qs ? `/products?${qs}` : '/products');
  };

  return (
    <label className="relative inline-flex items-center gap-2">
      <span className="hidden text-[11px] uppercase tracking-[0.12em] text-ink-muted/70 sm:block">Sort</span>
      <span className="relative">
        <select
          value={current || 'newest'}
          onChange={e => setSort(e.target.value)}
          aria-label="Sort products"
          className="h-10 appearance-none rounded-full border border-line bg-white pl-4 pr-9 text-[13px] font-medium text-ink outline-none transition hover:border-line-strong focus:border-accent"
        >
          {(searching || current === 'relevance') && <option value="relevance">Best match</option>}
          <option value="newest">Newest</option>
          <option value="popular">Popular</option>
          <option value="featured">Featured</option>
          <option value="name_asc">Name A–Z</option>
          {/* Honesty contract: these three sort a column that is NULL on every
              row today, so they would silently do nothing. They render only
              when the catalogue actually carries prices/ratings. */}
          {hasRating && <option value="rating">Highest Rated</option>}
          {hasPrice && <option value="price_asc">Price: Low to High</option>}
          {hasPrice && <option value="price_desc">Price: High to Low</option>}
        </select>
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-ink-muted">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </span>
    </label>
  );
}

function FilterForm({
  categories,
  brands,
  current,
  hasPrice = false,
  hasRating = false,
  onCommit,
  idPrefix = 'desktop',
}: {
  categories: CatalogueCategory[];
  brands: CatalogueBrand[];
  current: CurrentFilters;
  hasPrice?: boolean;
  hasRating?: boolean;
  onCommit?: () => void;
  idPrefix?: string;
}) {
  const router = useRouter();

  const [draft, setDraft] = useState(current);
  const [brandInitial,setBrandInitial]=useState('');
  const [brandLimit,setBrandLimit]=useState(BRAND_PAGE_SIZE);
  const brandOptions=catalogueBrandChoices(brands,brandInitial,draft.brand,brandLimit);
  const timer = useRef<number | undefined>(undefined);
  const source = JSON.stringify(current);
  const [previous, setPrevious] = useState(source);
  const [submitted, setSubmitted] = useState('');
  if (source !== previous) {
    setPrevious(source);
    // Keep text entered while a slow server response was on its way.
    if (source !== submitted) setDraft(current);
    setSubmitted('');
  }

  useEffect(() => {
    const cancel = () => {
      window.clearTimeout(timer.current);
    };
    const leaving = (e: MouseEvent) => {
      if ((e.target as Element)?.closest('a[href], [data-clear-filters]')) cancel();
    };
    window.addEventListener('popstate', cancel);
    document.addEventListener('click', leaving, true);
    return () => {
      cancel();
      window.removeEventListener('popstate', cancel);
      document.removeEventListener('click', leaving, true);
    };
  }, []);

  const invalid = !!(draft.minPrice && draft.maxPrice && Number(draft.minPrice) > Number(draft.maxPrice));
  const apply = (next: CurrentFilters) => {
    window.clearTimeout(timer.current);
    if (Number(next.minPrice) < 0 || Number(next.maxPrice) < 0) return;
    if (next.minPrice && next.maxPrice && Number(next.minPrice) > Number(next.maxPrice)) return;
    setSubmitted(JSON.stringify(next));
    router.push(catalogueHref(window.location.search, next));
    onCommit?.();
  };
  const change = (patch: Partial<CurrentFilters>, delayed = false) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    window.clearTimeout(timer.current);
    if (onCommit) return; // Mobile commits explicitly via Show results.
    if (delayed) timer.current = window.setTimeout(() => apply(next), 400);
    else apply(next);
  };

  const field =
    'h-11 w-full rounded-xl border border-line bg-white px-3.5 text-[13px] text-ink outline-none transition placeholder:text-ink-muted/50 hover:border-line-strong focus:border-accent';

  return (
    <form className="space-y-7" onSubmit={e => { e.preventDefault(); apply(draft); }}>
      <div>
        <label htmlFor={`${idPrefix}-filter-category`} className="mb-2 block text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted/70">Department</label>
        <select
          id={`${idPrefix}-filter-category`}
          value={draft.category}
          onChange={e => change({ category: e.target.value })}
          className={field}
        >
          <option value="">All departments</option>
          {categories.filter((c) => !c.parent_name).map((c) => (
            <option key={c.slug} value={c.slug}>{c.name}</option>
          ))}
          {categories.some((c) => c.parent_name) && <optgroup label="Categories">{categories.filter((c) => c.parent_name).map((c) => <option key={c.slug} value={c.slug}>{c.parent_name} · {c.name}</option>)}</optgroup>}
        </select>
      </div>

      <div>
        <label htmlFor={`${idPrefix}-filter-brand`} className="mb-2 block text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted/70">Brand</label>
        {brands.length>BRAND_PAGE_SIZE&&<select
          aria-label="Filter brands by initial"
          value={brandInitial}
          onChange={e=>{setBrandInitial(e.target.value);setBrandLimit(BRAND_PAGE_SIZE);}}
          className={`${field} mb-2`}
        >
          <option value="">All initials</option>
          {catalogueBrandInitials(brands).map(initial=><option key={initial} value={initial}>{initial}</option>)}
        </select>}
        <select
          id={`${idPrefix}-filter-brand`}
          value={draft.brand}
          onChange={e => change({ brand: e.target.value })}
          className={field}
        >
          <option value="">All brands</option>
          {brandOptions.choices.map(b => (
            <option key={b.slug} value={b.slug}>{b.name}</option>
          ))}
        </select>
        {brands.length>BRAND_PAGE_SIZE&&<div className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
          <span role="status">{brandOptions.total===0?'No matching brands':`Showing ${brandOptions.shown} of ${brandOptions.total} brands`}</span>
          {brandOptions.shown<brandOptions.total&&<button type="button" onClick={()=>setBrandLimit(n=>n+BRAND_PAGE_SIZE)} className="min-h-8 underline underline-offset-4">Show more</button>}
        </div>}
      </div>

      <fieldset className="shop-refinements">
        <legend className="section-eyebrow">Refine your search</legend>
        <div>{keys.map(k=><label key={k}>{labels[k]}
          <select className={field} value={draft.refinements?.[k]||''}
            onChange={e=>change({refinements:{...draft.refinements,[k]:e.target.value}})}>
            <option value="">Any</option>
            {options[k].map(v=><option key={v}>{v}</option>)}
          </select>
        </label>)}</div>
        <p>Based on listing details. Confirm size and stock at the retailer.</p>
      </fieldset>

      <fieldset><legend className="mb-2 block text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted/70">Curated collections</legend>
        <label className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" checked={!!draft.editorsPick} onChange={e => change({ editorsPick: e.target.checked })} /> Editor&apos;s picks</label>
        <label className="flex items-center gap-2 py-1 text-sm"><input type="checkbox" checked={!!draft.trending} onChange={e => change({ trending: e.target.checked })} /> Trending</label>
      </fieldset>
      {hasPrice && (
      <div>
        <span className="mb-2 block text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted/70">Price band</span>
        <div className="flex items-center gap-2">
          <input
            type="number" min="0" step="any" inputMode="decimal"
            value={draft.minPrice}
            placeholder="Min"
            aria-label="Minimum price"
            onChange={e => change({ minPrice: e.target.value }, true)}
          className={`${field} px-3`}
          />
          <span aria-hidden="true" className="text-ink-muted/40">–</span>
          <input
            type="number" min="0" step="any" inputMode="decimal"
            value={draft.maxPrice}
            placeholder="Max"
            aria-label="Maximum price"
            onChange={e => change({ maxPrice: e.target.value }, true)}
          className={`${field} px-3`}
          />
        </div>
      </div>
      )}

      {hasRating && (
      <div>
        <label htmlFor={`${idPrefix}-filter-rating`} className="mb-2 block text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-muted/70">Rating</label>
        <select
          id={`${idPrefix}-filter-rating`}
          value={draft.minRating}
          onChange={e => change({ minRating: e.target.value })}
          className={field}
        >
          <option value="">Any rating</option>
          <option value="4.5">4.5 and up</option>
          <option value="4">4.0 and up</option>
          <option value="3.5">3.5 and up</option>
          <option value="3">3.0 and up</option>
        </select>
      </div>
      )}
      {invalid && <p role="alert" className="text-sm">Minimum price must be below or equal to maximum price.</p>}
      {onCommit && (
        <div className="sticky bottom-0 flex items-center gap-3 bg-paper py-3">
          <button type="submit" disabled={invalid} className="btn btn-primary flex-1 disabled:opacity-50">Show results</button>
          <button type="button" onClick={() => { router.push('/products'); onCommit(); }} className="btn btn-outline">Clear</button>
        </div>
      )}
    </form>
  );
}

function activeCount(current: CurrentFilters): number {
  return [...Object.values(current.refinements || {}), current.search, current.category, current.brand, current.minPrice, current.maxPrice, current.minRating, current.editorsPick, current.trending]
    .filter(Boolean).length;
}

export function FiltersSidebar({ categories, brands, current, hasPrice = false, hasRating = false }: { categories: CatalogueCategory[]; brands: CatalogueBrand[]; current: CurrentFilters; hasPrice?: boolean; hasRating?: boolean }) {
  const router = useRouter();
  const count = activeCount(current);

  return (
    <aside className="hidden w-[248px] flex-shrink-0 lg:block">
      <div className="sticky top-[96px] max-h-[calc(100vh-7rem)] overflow-y-auto pr-2 no-scrollbar">
        <div className="mb-5 flex items-center justify-between">
          {/* The panel label speaks the same small-caps language as every other
              eyebrow on the storefront, so the filter rail reads as part of the
              page rather than a widget bolted to its side. */}
          <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-warm">Refine</h2>
          {count > 0 && (
            <button data-clear-filters onClick={() => router.push('/products')} className="text-[11px] text-ink-muted underline underline-offset-4 transition hover:text-accent">
              Clear all
            </button>
          )}
        </div>
        <FilterForm categories={categories} brands={brands} current={current} hasPrice={hasPrice} hasRating={hasRating} />
        {count > 0 && (
          <div className="mt-6 rounded-xl border border-line/70 bg-paper p-3 text-[11px] text-ink-muted">
            <span className="font-semibold text-accent">{count}</span> {count === 1 ? 'filter' : 'filters'} applied
          </div>
        )}
      </div>
    </aside>
  );
}

/** Mobile sheet: same form, one tap away. */
export function MobileFilters({ categories, brands, current, hasPrice = false, hasRating = false }: { categories: CatalogueCategory[]; brands: CatalogueBrand[]; current: CurrentFilters; hasPrice?: boolean; hasRating?: boolean }) {
  const [open, setOpen] = useState(false);
  const count = activeCount(current);

  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia('(min-width: 1024px)');
    const resize = () => { if (desktop.matches) setOpen(false); };
    desktop.addEventListener('change', resize);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => {
      desktop.removeEventListener('change', resize);
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-10 items-center gap-2 rounded-full border border-line bg-white px-4 text-[13px] font-medium text-ink transition hover:border-line-strong lg:hidden"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
          <path d="M4 6h16M7 12h10M10 18h4" />
        </svg>
        Filters{count > 0 ? ` · ${count}` : ''}
      </button>

      {open && (
        <div role="dialog" aria-label="Product filters" aria-modal="true" className="fixed inset-0 z-[80] lg:hidden">
          <button type="button" aria-label="Close filters" onClick={() => setOpen(false)} className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" />
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-[24px] bg-paper p-5 pb-8 shadow-float">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="font-display text-xl text-accent">Refine</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close filters" className="flex h-9 w-9 items-center justify-center rounded-full text-ink transition hover:bg-accent/5">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
            <FilterForm idPrefix="mobile" categories={categories} brands={brands} current={current} hasPrice={hasPrice} hasRating={hasRating} onCommit={() => setOpen(false)} />
          </div>
        </div>
      )}
    </>
  );
}
