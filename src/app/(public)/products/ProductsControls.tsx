'use client';

import { useRouter } from 'next/navigation';
import Link from 'next/link';

/**
 * P5 (owner ruling 2026-09-22): the ONLY client code left on /products.
 *
 * These controls do not fetch anything — they update the URL (router.push),
 * and the server component re-renders the page with the matching query.
 * That keeps the catalogue grid and its count server-rendered (crawlers and
 * no-JS users see the real thing) while preserving interactive filtering.
 * Search input is debounced so typing does not spam history entries.
 */
export function SortSelect({ current }: { current: string }) {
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
    <select
      value={current || 'newest'}
      onChange={e => setSort(e.target.value)}
      aria-label="Sort products"
      className="px-3 py-2 border border-gray-200 rounded-md text-sm text-gray-600 bg-white"
    >
      <option value="newest">Newest</option>
      <option value="popular">Popular</option>
      <option value="rating">Highest Rated</option>
      <option value="price_asc">Price: Low to High</option>
      <option value="price_desc">Price: High to Low</option>
      <option value="featured">Featured</option>
    </select>
  );
}

interface FiltersProps {
  categories: any[];
  brands: any[];
  current: {
    search: string;
    category: string;
    brand: string;
    minPrice: string;
    maxPrice: string;
    minRating: string;
  };
}

export function FiltersSidebar({ categories, brands, current }: FiltersProps) {
  const router = useRouter();

  const pushWith = (mutate: (p: URLSearchParams) => void) => {
    const params = new URLSearchParams(window.location.search);
    mutate(params);
    params.delete('page');
    const qs = params.toString();
    router.push(qs ? `/products?${qs}` : '/products');
  };

  const hasFilters = Boolean(
    current.search || current.category || current.brand ||
    current.minPrice || current.maxPrice || current.minRating,
  );

  const clearAll = () => router.push('/products');

  return (
    <aside className="hidden sm:block sm:static sm:bg-transparent sm:p-0 sm:w-56 flex-shrink-0">
      {/* Search */}
      <div className="mb-6">
        <label htmlFor="product-search" className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-2 block">Search</label>
        <input
          id="product-search"
          type="text"
          defaultValue={current.search}
          placeholder="Search products..."
          onChange={e => {
            const value = e.target.value;
            window.clearTimeout((window as any).__p5SearchTimer);
            (window as any).__p5SearchTimer = window.setTimeout(() => {
              pushWith(p => {
                if (value) p.set('search', value);
                else p.delete('search');
              });
            }, 400);
          }}
          className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm"
        />
      </div>

      {/* Category */}
      <div className="mb-6">
        <label htmlFor="filter-category" className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-2 block">Category</label>
        <select
          id="filter-category"
          value={current.category}
          onChange={e => pushWith(p => {
            if (e.target.value) p.set('category', e.target.value);
            else p.delete('category');
          })}
          className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm bg-white"
        >
          <option value="">All Categories</option>
          {categories.filter((c: any) => !c.parent_name).map((c: any) => (
            <option key={c.slug} value={c.slug}>{c.name}</option>
          ))}
        </select>
      </div>

      {/* Brand */}
      <div className="mb-6">
        <label htmlFor="filter-brand" className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-2 block">Brand</label>
        <select
          id="filter-brand"
          value={current.brand}
          onChange={e => pushWith(p => {
            if (e.target.value) p.set('brand', e.target.value);
            else p.delete('brand');
          })}
          className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm bg-white"
        >
          <option value="">All Brands</option>
          {brands.map((b: any) => (
            <option key={b.id} value={b.slug}>{b.name}</option>
          ))}
        </select>
      </div>

      {/* Price */}
      <div className="mb-6">
        <label className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-2 block">Price Range</label>
        <div className="flex gap-2">
          <input
            type="number"
            defaultValue={current.minPrice}
            placeholder="Min"
            aria-label="Minimum price"
            onChange={e => {
              const value = e.target.value;
              window.clearTimeout((window as any).__p5MinTimer);
              (window as any).__p5MinTimer = window.setTimeout(() => {
                pushWith(p => {
                  if (value) p.set('min_price', value);
                  else p.delete('min_price');
                });
              }, 400);
            }}
            className="w-1/2 px-3 py-2 border border-gray-200 rounded-md text-sm"
          />
          <input
            type="number"
            defaultValue={current.maxPrice}
            placeholder="Max"
            aria-label="Maximum price"
            onChange={e => {
              const value = e.target.value;
              window.clearTimeout((window as any).__p5MaxTimer);
              (window as any).__p5MaxTimer = window.setTimeout(() => {
                pushWith(p => {
                  if (value) p.set('max_price', value);
                  else p.delete('max_price');
                });
              }, 400);
            }}
            className="w-1/2 px-3 py-2 border border-gray-200 rounded-md text-sm"
          />
        </div>
      </div>

      {/* Rating */}
      <div className="mb-6">
        <label htmlFor="filter-rating" className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-2 block">Min Rating</label>
        <select
          id="filter-rating"
          value={current.minRating}
          onChange={e => pushWith(p => {
            if (e.target.value) p.set('min_rating', e.target.value);
            else p.delete('min_rating');
          })}
          className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm bg-white"
        >
          <option value="">Any</option>
          <option value="4.5">4.5+</option>
          <option value="4">4.0+</option>
          <option value="3.5">3.5+</option>
          <option value="3">3.0+</option>
        </select>
      </div>

      {hasFilters && (
        <button onClick={clearAll} className="text-sm text-gray-500 hover:text-accent underline">
          Clear all filters
        </button>
      )}
    </aside>
  );
}
