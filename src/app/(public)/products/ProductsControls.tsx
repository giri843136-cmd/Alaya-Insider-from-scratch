'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

/**
 * The ONLY client code on /products.
 *
 * Amazon-grammar pass (2026-11-19):
 * - facets are LINKS with counts, not selects — they are in the server HTML,
 *   crawlable, work without JS, and never promise rows they cannot return;
 * - a control that needs an empty column is not rendered at all (the rating
 *   and price facets appear only when the data can answer them);
 * - the same filter body powers the sticky desktop rail and the mobile sheet,
 *   so the two can never drift.
 *
 * Nothing here fetches: every change is a URL, and the server re-renders.
 */

interface CurrentFilters {
  search: string;
  category: string;
  brand: string;
  minPrice: string;
  maxPrice: string;
  minRating: string;
}

interface Facets {
  categories: any[];
  brands: any[];
  hasRatings: boolean;
  hasPrices: boolean;
}

/** Deterministic (no window) URL builder — safe during SSR and hydration. */
function buildHref(current: CurrentFilters, patch: Partial<Record<keyof CurrentFilters, string>>): string {
  const next = { ...current, ...patch };
  const params = new URLSearchParams();
  if (next.search) params.set('search', next.search);
  if (next.category) params.set('category', next.category);
  if (next.brand) params.set('brand', next.brand);
  if (next.minPrice) params.set('min_price', next.minPrice);
  if (next.maxPrice) params.set('max_price', next.maxPrice);
  if (next.minRating) params.set('min_rating', next.minRating);
  const qs = params.toString();
  return qs ? `/products?${qs}` : '/products';
}

export function SortSelect({
  current,
  hasRatings,
  hasPrices,
}: {
  current: string;
  hasRatings: boolean;
  hasPrices: boolean;
}) {
  const router = useRouter();
  const setSort = (sort: string) => {
    const params = new URLSearchParams(window.location.search);
    if (sort && sort !== 'newest') params.set('sort', sort);
    else params.delete('sort');
    params.delete('page'); // any filter change restarts at page 1
    const qs = params.toString();
    router.push(qs ? `/products?${qs}` : '/products');
  };

  return (
    <label className="relative inline-flex items-center gap-2">
      <span className="text-[11px] uppercase tracking-[0.12em] text-ink-muted">Sort by</span>
      <span className="relative">
        <select
          value={current || 'newest'}
          onChange={e => setSort(e.target.value)}
          aria-label="Sort products"
          className="h-10 appearance-none rounded-lg border border-line bg-white pl-3.5 pr-9 text-[13px] font-medium text-ink outline-none transition hover:border-line-strong focus:border-accent"
        >
          <option value="newest">Newest</option>
          <option value="popular">Most viewed</option>
          <option value="featured">Featured</option>
          {/* Only offered when the column can answer (no dead controls). */}
          {hasRatings && <option value="rating">Highest rated</option>}
          {hasPrices && <option value="price_asc">Price: low to high</option>}
          {hasPrices && <option value="price_desc">Price: high to low</option>}
        </select>
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-ink-muted">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </span>
    </label>
  );
}

function FacetGroup({
  title,
  allLabel,
  items,
  selected,
  hrefFor,
  allHref,
}: {
  title: string;
  allLabel: string;
  items: any[];
  selected: string;
  hrefFor: (slug: string) => string;
  allHref: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? items : items.slice(0, 8);
  const hidden = items.length - visible.length;

  return (
    <section aria-labelledby={`facet-${title.replace(/\s+/g, '-').toLowerCase()}`}>
      <h3 id={`facet-${title.replace(/\s+/g, '-').toLowerCase()}`} className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
        {title}
      </h3>
      <ul className="space-y-0.5">
        <li>
          <a
            href={allHref}
            aria-current={!selected ? 'true' : undefined}
            className={`flex items-center justify-between rounded-md px-2 py-1.5 text-[13px] transition-colors ${
              !selected ? 'bg-accent/[0.06] font-medium text-accent' : 'text-ink-muted hover:bg-accent/[0.04] hover:text-accent'
            }`}
          >
            <span className="truncate">{allLabel}</span>
          </a>
        </li>
        {visible.map((item: any) => {
          const active = selected === item.slug;
          return (
            <li key={item.id}>
              <a
                href={hrefFor(item.slug)}
                aria-current={active ? 'true' : undefined}
                className={`flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-[13px] transition-colors ${
                  active ? 'bg-accent/[0.06] font-medium text-accent' : 'text-ink-muted hover:bg-accent/[0.04] hover:text-accent'
                }`}
              >
                <span className="truncate">{item.name}</span>
                {/* Amazon prints the count in parentheses; so do we. */}
                <span className="shrink-0 tabular-nums text-[11px] text-ink-muted/70">({item.product_count})</span>
              </a>
            </li>
          );
        })}
      </ul>
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="mt-1 px-2 text-[12px] text-accent underline underline-offset-2 hover:no-underline"
        >
          Show {hidden} more
        </button>
      )}
    </section>
  );
}

function SearchFacet({ current }: { current: CurrentFilters }) {
  const router = useRouter();
  return (
    <div>
      <label htmlFor="product-search" className="mb-2 block text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">
        Search
      </label>
      <input
        id="product-search"
        type="search"
        defaultValue={current.search}
        placeholder="Search the catalogue"
        onChange={e => {
          const value = e.target.value;
          window.clearTimeout((window as any).__p5SearchTimer);
          (window as any).__p5SearchTimer = window.setTimeout(() => {
            const params = new URLSearchParams(window.location.search);
            if (value) params.set('search', value);
            else params.delete('search');
            params.delete('page');
            const qs = params.toString();
            router.push(qs ? `/products?${qs}` : '/products');
          }, 400);
        }}
        className="h-10 w-full rounded-lg border border-line bg-white px-3 text-[13px] text-ink outline-none transition placeholder:text-ink-muted/70 hover:border-line-strong focus:border-accent"
      />
    </div>
  );
}

function BandFacets({ current, onCommit }: { current: CurrentFilters; onCommit?: () => void }) {
  const router = useRouter();
  const commit = (patch: Partial<CurrentFilters>) => {
    router.push(buildHref(current, patch));
    onCommit?.();
  };
  return (
    <>
      {current.minPrice || current.maxPrice ? (
        <button type="button" onClick={() => commit({ minPrice: '', maxPrice: '' })} className="text-[12px] text-accent underline underline-offset-2">
          Clear price band
        </button>
      ) : null}
      {current.minRating ? (
        <button type="button" onClick={() => commit({ minRating: '' })} className="text-[12px] text-accent underline underline-offset-2">
          Clear rating
        </button>
      ) : null}
    </>
  );
}

function FilterBody({ facets, current, onCommit }: { facets: Facets; current: CurrentFilters; onCommit?: () => void }) {
  const departments = useMemo(() => facets.categories.filter((c: any) => !c.parent_name), [facets.categories]);
  const brands = facets.brands;
  const clear = (
    <a
      href="/products"
      onClick={() => onCommit?.()}
      className="text-[12px] text-ink-muted underline underline-offset-4 transition hover:text-accent"
    >
      Clear all
    </a>
  );

  return (
    <div className="space-y-6">
      <SearchFacet current={current} />

      {departments.length > 0 && (
        <FacetGroup
          title="Department"
          allLabel="All departments"
          items={departments}
          selected={current.category}
          allHref={buildHref(current, { category: '' })}
          hrefFor={(slug) => buildHref(current, { category: slug })}
        />
      )}

      {brands.length > 0 && (
        <FacetGroup
          title="Brand"
          allLabel="All brands"
          items={brands}
          selected={current.brand}
          allHref={buildHref(current, { brand: '' })}
          hrefFor={(slug) => buildHref(current, { brand: slug })}
        />
      )}

      <div className="hidden">
        <BandFacets current={current} onCommit={onCommit} />
      </div>
      <div className="flex items-center justify-between border-t border-line pt-4">{clear}</div>
    </div>
  );
}

export function FiltersSidebar({ facets, current }: { facets: Facets; current: CurrentFilters }) {
  const count = [current.search, current.category, current.brand, current.minPrice, current.maxPrice, current.minRating]
    .filter(Boolean).length;

  return (
    <aside className="hidden w-[236px] flex-shrink-0 lg:block" aria-label="Filters">
      <div className="sticky top-[96px] max-h-[calc(100vh-7rem)] overflow-y-auto pr-1 no-scrollbar">
        <div className="mb-4 flex items-baseline justify-between border-b border-line pb-3">
          <h2 className="text-[13px] font-semibold text-ink">Refine</h2>
          {count > 0 && <span className="text-[11px] text-ink-muted">{count} applied</span>}
        </div>
        <FilterBody facets={facets} current={current} />
      </div>
    </aside>
  );
}

export function MobileFilters({ facets, current }: { facets: Facets; current: CurrentFilters }) {
  const [open, setOpen] = useState(false);
  const count = [current.search, current.category, current.brand, current.minPrice, current.maxPrice, current.minRating]
    .filter(Boolean).length;

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-white px-3.5 text-[13px] font-medium text-ink transition hover:border-line-strong lg:hidden"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
          <path d="M4 6h16M7 12h10M10 18h4" />
        </svg>
        Filters
        {count > 0 && <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-accent px-1 text-[10px] text-white">{count}</span>}
      </button>

      {open && (
        <div className="fixed inset-0 z-[80] lg:hidden">
          <button type="button" aria-label="Close filters" onClick={() => setOpen(false)} className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" />
          <div className="absolute inset-x-0 bottom-0 flex max-h-[85vh] flex-col rounded-t-[20px] bg-white shadow-float">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="text-[15px] font-semibold text-ink">Refine</h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close filters" className="flex h-9 w-9 items-center justify-center rounded-full text-ink transition hover:bg-accent/5">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-5">
              <FilterBody facets={facets} current={current} onCommit={() => setOpen(false)} />
            </div>
            <div className="border-t border-line px-5 py-4">
              <button type="button" onClick={() => setOpen(false)} className="btn btn-primary w-full">Show results</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
