import Link from 'next/link';
import ProductCard from '@/components/public/ProductCard';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import { FiltersSidebar, MobileFilters, SortSelect } from './ProductsControls';
import { getProductsPageData, getFilterFacets } from '@/lib/products-page-data';
import { canonicalMeta, ogMeta } from '@/lib/seo';

// TASK 7+8: the catalogue self-canonicalizes to the path-only URL — query variants
// (?search=, ?sort=, ?category=) are crawl variants, never canonical. og mirrors it.
export const metadata = { ...canonicalMeta('/products'), ...ogMeta({ path: '/products', title: 'Products — Alaya Insider', description: 'Every curated product on Alaya Insider, filterable by category and brand.', allowSiteDefault: true }) };

// P5 (owner ruling 2026-09-22): this page is a SERVER COMPONENT.
//
// THE STRATEGIC DEFECT FIXED HERE: the page was a client component — the
// server render emitted skeletons and the sentence "0 curated products"
// (client state initialises the count at 0), so a crawler saw an EMPTY
// catalogue page and the page asserted a state the user could see through in
// half a second. Now the first page is rendered on the server from the SAME
// query the /api/products route uses (src/lib/products-page-data.ts — one
// implementation, no drift): the real count, real ProductCard links, and
// real pagination are all in the server HTML. Filters and sorting live in
// the small client controls (ProductsControls.tsx) and work by updating the
// URL — the server re-renders with the matching query, so the grid can never
// contradict the count again, with or without JS.
//
// Published rows only, soft-deleted rows never — enforced inside the shared
// query; there is no status/admin escape hatch on this public surface.

export const dynamic = 'force-dynamic';

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ProductsPage({ searchParams }: Props) {
  const sp = await searchParams;
  const first = (v: string | string[] | undefined): string =>
    Array.isArray(v) ? (v[0] ?? '') : (v ?? '');

  const query = {
    page: Math.max(1, parseInt(first(sp.page) || '1', 10) || 1),
    limit: 20,
    search: first(sp.search),
    category: first(sp.category),
    brand: first(sp.brand),
    sort: first(sp.sort) || 'newest',
    minPrice: first(sp.min_price),
    maxPrice: first(sp.max_price),
    minRating: first(sp.min_rating),
  };

  const data = await getProductsPageData(query);
  const facets = getFilterFacets();
  const total = data.total;

  const hasFilters = Boolean(
    query.search || query.category || query.brand || query.minPrice ||
    query.maxPrice || query.minRating || query.sort !== 'newest',
  );

  // Pagination/filter URLs: state lives in the URL, so filtered views are
  // shareable and crawlable, and back/forward works.
  const pageLink = (p: number) => {
    const params = new URLSearchParams();
    const pairs: Record<string, string> = {
      search: query.search,
      category: query.category,
      brand: query.brand,
      sort: query.sort === 'newest' ? '' : query.sort,
      min_price: query.minPrice,
      max_price: query.maxPrice,
      min_rating: query.minRating,
    };
    for (const [k, v] of Object.entries(pairs)) if (v) params.set(k, v);
    if (p > 1) params.set('page', String(p));
    const qs = params.toString();
    return qs ? `/products?${qs}` : '/products';
  };

  const linkWithout = (keys: string[]) => {
    const params = new URLSearchParams();
    const pairs: Record<string, string> = {
      search: query.search,
      category: query.category,
      brand: query.brand,
      sort: query.sort === 'newest' ? '' : query.sort,
      min_price: query.minPrice,
      max_price: query.maxPrice,
      min_rating: query.minRating,
    };
    for (const [k, v] of Object.entries(pairs)) if (v && !keys.includes(k)) params.set(k, v);
    const qs = params.toString();
    return qs ? `/products?${qs}` : '/products';
  };

  const activeChips: { label: string; keys: string[] }[] = [];
  if (query.search) activeChips.push({ label: `“${query.search}”`, keys: ['search'] });
  if (query.category) {
    const match = facets.categories.find((c: any) => c.slug === query.category);
    activeChips.push({ label: match?.name || query.category, keys: ['category'] });
  }
  if (query.brand) {
    const match = facets.brands.find((b: any) => b.slug === query.brand);
    activeChips.push({ label: match?.name || query.brand, keys: ['brand'] });
  }
  if (query.minPrice || query.maxPrice) {
    const label = [`${query.minPrice || '0'}`, `${query.maxPrice || '∞'}`].join(' – ');
    activeChips.push({ label, keys: ['min_price', 'max_price'] });
  }
  if (query.minRating) activeChips.push({ label: `${query.minRating}★ and up`, keys: ['min_rating'] });

  const currentFilters = {
    search: query.search,
    category: query.category,
    brand: query.brand,
    minPrice: query.minPrice,
    maxPrice: query.maxPrice,
    minRating: query.minRating,
  };

  return (
    <div className="container-page py-8 sm:py-10">
      <Breadcrumbs items={[{ label: 'Products' }]} />

      <header className="mb-8 flex flex-col gap-5 border-b border-line pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="section-eyebrow">The catalogue</span>
          <h1 className="section-title">Products</h1>
          {/* THE COUNT: server data — real with JS on, off, or crawler-only. */}
          <p className="mt-2 text-sm text-ink-muted">{total} curated products</p>
        </div>
        <div className="hidden items-center gap-2 lg:flex">
          <SortSelect current={query.sort} />
        </div>
      </header>

      <div className="flex gap-10">
        <FiltersSidebar
          categories={facets.categories}
          brands={facets.brands}
          current={currentFilters}
        />

        {/* Product Grid — server-rendered: every card is a real link in the
            server HTML a crawler fetches. */}
        <div className="min-w-0 flex-1">
          <div className="mb-4 hidden items-center justify-end sm:flex">
            <p className="text-[12px] text-ink-muted">{total} curated {total === 1 ? 'pick' : 'picks'}</p>
          </div>
          {/* Mobile toolbar */}
          <div className="sticky top-[68px] z-20 mb-5 flex items-center justify-between gap-3 bg-paper/90 py-2 backdrop-blur lg:hidden">
            <MobileFilters categories={facets.categories} brands={facets.brands} current={currentFilters} />
            <SortSelect current={query.sort} />
          </div>

          {activeChips.length > 0 && (
            <div className="mb-6 flex flex-wrap items-center gap-2">
              {activeChips.map((chip) => (
                <Link
                  key={chip.keys.join('-')}
                  href={linkWithout(chip.keys)}
                  className="group inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-white px-3 text-[11.5px] text-ink-muted transition hover:border-line-strong hover:text-accent"
                >
                  {chip.label}
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                </Link>
              ))}
              <Link href="/products" className="ml-1 text-[11.5px] text-ink-muted underline underline-offset-4 transition hover:text-accent">
                Clear all
              </Link>
            </div>
          )}

          {data.products.length === 0 ? (
            <div className="rounded-[28px] border border-line bg-paper px-6 py-20 text-center">
              <span aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-line bg-white text-ink-muted">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              </span>
              <p className="mt-4 font-display text-xl text-accent">No products found</p>
              <p className="mt-2 text-sm text-ink-muted">Try a broader search or remove a filter.</p>
              {hasFilters && (
                <Link href="/products" className="btn btn-primary mt-6">Clear filters</Link>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3 xl:gap-6">
                {data.products.map((p: any) => (
                  <ProductCard key={p.slug} product={p} />
                ))}
              </div>

              {data.pagination.totalPages > 1 && (
                <nav aria-label="Pagination" className="mt-12 flex flex-wrap items-center justify-center gap-2">
                  {(() => {
                    const current = data.pagination.page;
                    const total = data.pagination.totalPages;
                    const slots: Array<number | null> = [];
                    const set = new Set<number>();
                    set.add(1);
                    set.add(total);
                    for (let p = current - 1; p <= current + 1; p++) {
                      if (p >= 1 && p <= total) set.add(p);
                    }
                    const sorted = [...set].sort((a, b) => a - b);
                    for (let i = 0; i < sorted.length; i++) {
                      if (i > 0 && sorted[i] - sorted[i - 1] > 1) slots.push(null);
                      slots.push(sorted[i]);
                    }
                    return slots.map((slot, idx) =>
                      slot === null ? (
                        <span key={`e-${idx}`} className="px-1 text-[12px] text-ink-muted">…</span>
                      ) : slot === current ? (
                        <span key={slot} className="btn btn-primary btn-sm" aria-current="page">{slot}</span>
                      ) : (
                        <Link key={slot} href={pageLink(slot)} className="btn btn-outline btn-sm">{slot}</Link>
                      ),
                    );
                  })()}
                </nav>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
