import Link from 'next/link';
import ProductCard from '@/components/public/ProductCard';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import { FiltersSidebar, SortSelect } from './ProductsControls';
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

  return (
    <div className="max-w-content mx-auto px-4 sm:px-6 py-8">
      <Breadcrumbs items={[{ label: 'Products' }]} />

      <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-8 gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-accent">Products</h1>
          {/* THE COUNT: server data — real with JS on, off, or crawler-only. */}
          <p className="text-sm text-gray-500 mt-1">{total} curated products</p>
        </div>

        <SortSelect current={query.sort} />
      </div>

      <div className="flex gap-8">
        <FiltersSidebar
          categories={facets.categories}
          brands={facets.brands}
          current={{
            search: query.search,
            category: query.category,
            brand: query.brand,
            minPrice: query.minPrice,
            maxPrice: query.maxPrice,
            minRating: query.minRating,
          }}
        />

        {/* Product Grid — server-rendered: every card is a real link in the
            server HTML a crawler fetches. */}
        <div className="flex-1">
          {data.products.length === 0 ? (
            <div className="text-center py-20">
              <p className="text-gray-500 mb-2">No products found</p>
              <p className="text-sm text-gray-400 mb-4">Try adjusting your filters or search terms</p>
              {hasFilters && (
                <Link href="/products" className="text-sm text-accent underline">Clear filters</Link>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {data.products.map((p: any) => (
                  <ProductCard key={p.slug} product={p} />
                ))}
              </div>

              {data.pagination.totalPages > 1 && (
                <div className="flex items-center justify-center gap-2 mt-12">
                  {data.pagination.page > 1 ? (
                    <Link href={pageLink(data.pagination.page - 1)}
                      className="px-3 py-2 border border-gray-200 rounded-md text-sm hover:border-gray-300">
                      Previous
                    </Link>
                  ) : (
                    <span className="px-3 py-2 border border-gray-200 rounded-md text-sm opacity-30">Previous</span>
                  )}
                  <span className="text-sm text-gray-500 px-3">
                    Page {data.pagination.page} of {data.pagination.totalPages}
                  </span>
                  {data.pagination.page < data.pagination.totalPages ? (
                    <Link href={pageLink(data.pagination.page + 1)}
                      className="px-3 py-2 border border-gray-200 rounded-md text-sm hover:border-gray-300">
                      Next
                    </Link>
                  ) : (
                    <span className="px-3 py-2 border border-gray-200 rounded-md text-sm opacity-30">Next</span>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
