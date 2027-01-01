import {buyingNoteForQuery} from '@/lib/buying-notes';
import { headers } from 'next/headers';
import {detectedCountry,marketPriceCurrency} from '@/lib/global-market-scope';
import { resolveVisitorStore } from '@/lib/geo';
import { parseBudget } from '@/lib/search-budget';
import { keys,labels,parseRefinements } from '@/lib/shop-filters';
import Link from 'next/link';
import ProductCard from '@/components/public/ProductCard';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import { FiltersSidebar, MobileFilters, SortSelect } from './ProductsControls';
import { getProductsPageData, getFilterFacets } from '@/lib/products-page-data';
import LoadMore from './LoadMore';
import { canonicalFor, canonicalMeta, ogMeta } from '@/lib/seo';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { normalizeSearchInput } from '@/lib/search-input';
import { catalogueFilterChoices } from '@/lib/catalogue-controls';

// Clean catalogue pages contain distinct product links. Google recommends a
// self-canonical URL for each page of pagination, while user-generated filter
// combinations must not multiply indexable URLs without limit.
const BASE_METADATA = {
  title: 'Products — Alaya Insider',
  description: 'Every curated product on Alaya Insider, filterable by category and brand.',
};
const DEFAULT_PAGE_SIZE = 48;

export async function generateMetadata({ searchParams }: Props) {
  const sp = await searchParams;
  const hasValue = (value: string | string[] | undefined) =>
    (Array.isArray(value) ? value : [value]).some(v => Boolean(v?.trim()));
  const filtered = [...keys, 'search', 'q', 'category', 'brand', 'atelier', 'min_price', 'max_price', 'min_rating']
    .some(key => hasValue(sp[key])) ||
    ['editors_pick', 'trending'].some(key => sp[key] === 'true' || Array.isArray(sp[key])) ||
    (hasValue(sp.sort) && sp.sort !== 'newest') ||
    (hasValue(sp.limit) && sp.limit !== String(DEFAULT_PAGE_SIZE));
  const validPage = sp.page === undefined || (typeof sp.page === 'string' && /^[1-9][0-9]{0,6}$/.test(sp.page));
  let page = !filtered && validPage ? Number(sp.page ?? 1) : 1;
  if (page > 1) {
    // The same published/nondeleted predicate as getProductsPageData.
    // Match its clamping behaviour; do not index a million aliases for the
    // last page if a crawler requests a number beyond the actual listing.
    ensureDbReady();
    const row = getDb().prepare("SELECT COUNT(*) AS n FROM products WHERE status = 'published' AND deleted_at IS NULL").get() as { n: number };
    page = Math.min(page, Math.max(1, Math.ceil(Number(row.n) / DEFAULT_PAGE_SIZE)));
  }
  const canonical = canonicalFor('/products') + (page > 1 ? `?page=${page}` : '');
  const title = BASE_METADATA.title + (page > 1 ? ` | Page ${page}` : '');
  const og = ogMeta({ path: '/products', title, description: BASE_METADATA.description, allowSiteDefault: true });
  return {
    ...BASE_METADATA,
    title,
    ...canonicalMeta('/products', canonical),
    openGraph: { ...og.openGraph, url: canonical },
    ...(filtered || !validPage ? { robots: { index: false, follow: true } } : {}),
  };
}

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
    refinements:parseRefinements(k=>first(sp[k])),
    page: Math.max(1, parseInt(first(sp.page) || '1', 10) || 1),
    limit: Math.min(100, Math.max(20, parseInt(first(sp.limit) || String(DEFAULT_PAGE_SIZE), 10) || DEFAULT_PAGE_SIZE)),
    // `q` is accepted as an alias for `search` (the header overlay and most
    // people's muscle memory write ?q=), and the string goes through the same
    // normalization the search API uses — a trailing space is not a filter.
    search: normalizeSearchInput(first(sp.search) || first(sp.q)).query,
    atelier: first(sp.atelier).slice(0, 40),
    category: first(sp.category),
    brand: first(sp.brand),
    sort: first(sp.sort) || ((first(sp.search) || first(sp.q)) && !first(sp.atelier) ? 'relevance' : 'newest'),
    minPrice: first(sp.min_price),
    maxPrice: first(sp.max_price),
    minRating: first(sp.min_rating),
    // JOB B follow-up (2026-11-21): the header's "Editor's picks" link and the
    // homepage band have always pointed at ?editors_pick=true, and the shared
    // query has always understood it — the page simply never passed it on, so
    // the link landed on the unfiltered catalogue. It rides through here now.
    editors_pick: first(sp.editors_pick),
    trending: first(sp.trending),
  };

  const geo=resolveVisitorStore(await headers());
  const country=detectedCountry(geo),store=geo.store;
  if(!marketPriceCurrency(country)){query.minPrice='';query.maxPrice='';if(['price_asc','price_desc'].includes(query.sort))query.sort='newest';}
  const marketCurrency=marketPriceCurrency(country);
  const budget = parseBudget(query.search,marketCurrency==='INR'?'in':marketCurrency==='USD'?'us':null);
  const data = await getProductsPageData({...query, store,country});
  const facets = getFilterFacets(country);
  const filterChoices = catalogueFilterChoices(facets);
  const total = data.total;

  const hasFilters = Boolean(
    Object.keys(query.refinements).length || query.search || query.category || query.brand || query.minPrice ||
    query.maxPrice || query.minRating || query.sort !== 'newest' ||
    query.editors_pick === 'true' || query.trending === 'true',
  );

  // Pagination/filter URLs: state lives in the URL, so filtered views are
  // shareable and crawlable, and back/forward works.
  const pageLink = (p: number, search = query.search) => {
    const params = new URLSearchParams();
    const pairs: Record<string, string> = {
      search,
      ...query.refinements,
      atelier: query.atelier,
      category: query.category,
      brand: query.brand,
      sort: query.sort === 'newest' && !query.search ? '' : query.sort,
      min_price: query.minPrice,
      max_price: query.maxPrice,
      min_rating: query.minRating,
      editors_pick: query.editors_pick === 'true' ? 'true' : '',
      trending: query.trending === 'true' ? 'true' : '',
      limit: query.limit !== DEFAULT_PAGE_SIZE ? String(query.limit) : '',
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
      ...query.refinements,
      atelier: query.atelier,
      category: query.category,
      brand: query.brand,
      sort: query.sort === 'newest' && !query.search ? '' : query.sort,
      min_price: query.minPrice,
      max_price: query.maxPrice,
      min_rating: query.minRating,
      editors_pick: query.editors_pick === 'true' ? 'true' : '',
      trending: query.trending === 'true' ? 'true' : '',
    };
    for (const [k, v] of Object.entries(pairs)) if (v && !keys.includes(k)) params.set(k, v);
    const qs = params.toString();
    return qs ? `/products?${qs}` : '/products';
  };

  const activeChips: { label: string; keys: string[] }[] = [];
  for (const key of keys) {
    const value=query.refinements[key];
    if(value)activeChips.push({label:labels[key]+' · '+value, keys:[key]});
  }
  if (query.search) activeChips.push({ label: `“${query.search}”`, keys: ['search', 'atelier'] });
  if (query.category) {
    const match = facets.categories.find((c: any) => c.slug === query.category);
    activeChips.push({ label: match?.name || query.category, keys: ['category', 'atelier'] });
  }
  if (query.brand) {
    const match = facets.brands.find((b: any) => b.slug === query.brand);
    activeChips.push({ label: match?.name || query.brand, keys: ['brand'] });
  }
  if (query.minPrice || query.maxPrice) {
    const label = [`${query.minPrice || '0'}`, `${query.maxPrice || '∞'}`].join(' – ');
    activeChips.push({ label, keys: ['min_price', 'max_price'] });
  }
  if (query.editors_pick === 'true') activeChips.push({ label: "Editor's picks", keys: ['editors_pick'] });
  if (query.trending === 'true') activeChips.push({ label: 'Trending', keys: ['trending'] });
  if (query.minRating) activeChips.push({ label: `${query.minRating}★ and up`, keys: ['min_rating'] });

  const currentFilters = {
    refinements:query.refinements,
    search: query.search,
    category: query.category,
    brand: query.brand,
    minPrice: query.minPrice,
    maxPrice: query.maxPrice,
    minRating: query.minRating,
    editorsPick: query.editors_pick === 'true',
    trending: query.trending === 'true',
  };

  // A windowed page run: first, last, and a sliding pair around the current
  // page, with a single ellipsis per gap. Two-digit catalogues are common here,
  // so a linear run would wrap on mobile.
  const pageWindow: Array<number | 'gap'> = (() => {
    const total = data.pagination.totalPages;
    const page = data.pagination.page;
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const wanted = new Set<number>([1, total, page, page - 1, page + 1]);
    if (page <= 3) [2, 3, 4].forEach((n) => wanted.add(n));
    if (page >= total - 2) [total - 1, total - 2, total - 3].forEach((n) => wanted.add(n));
    const run = [...wanted].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
    return run.reduce<Array<number | 'gap'>>((acc, n, i) => {
      if (i > 0 && n - run[i - 1] > 1) acc.push('gap');
      acc.push(n);
      return acc;
    }, []);
  })();

  return (
    <div className="container-page catalogue-page py-8 sm:py-10">
      <Breadcrumbs items={[{ label: 'Products' }]} />

      <header className="mb-8 flex flex-col gap-5 border-b border-line pb-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="section-eyebrow">The catalogue</span>
          <h1 className="shop-h1">Products</h1>
          {/* THE COUNT: server data — real with JS on, off, or crawler-only. */}
          <p className="mt-2 text-sm text-ink-muted">{total} curated products</p>
        </div>
        <div className="hidden items-center gap-2 lg:flex">
          <SortSelect current={query.sort} searching={!!query.search && !query.atelier} hasPrice={facets.hasPrice} hasRating={facets.hasRating} />
        </div>
      </header>

      <div className="flex gap-10">
        <FiltersSidebar
          categories={filterChoices.categories}
          brands={filterChoices.brands}
          current={currentFilters}
          hasPrice={facets.hasPrice}
          hasRating={facets.hasRating}
        />

        {/* Product Grid — server-rendered: every card is a real link in the
            server HTML a crawler fetches. */}
        <div className="min-w-0 flex-1">
          {/* Mobile toolbar */}
          <div className="mb-5 flex items-center justify-between gap-3 lg:hidden">
            <MobileFilters categories={filterChoices.categories} brands={filterChoices.brands} current={currentFilters} hasPrice={facets.hasPrice} hasRating={facets.hasRating} />
            <SortSelect current={query.sort} searching={!!query.search && !query.atelier} hasPrice={facets.hasPrice} hasRating={facets.hasRating} />
          </div>

          {activeChips.length > 0 && (
            <div className="fade-in-up mb-6 flex flex-wrap items-center gap-2">
              {activeChips.map((chip) => (
                <Link
                  key={chip.keys.join('-')}
                  aria-label={`Remove ${chip.label} filter`} href={linkWithout(chip.keys)}
                  className="group inline-flex min-h-8 max-w-full break-all items-center gap-1.5 rounded-full border border-line bg-white px-3 text-[11.5px] text-ink-muted transition hover:border-line-strong hover:text-accent"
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

          {/* Typo tolerance, stated: a misspelt search that produced close
              matches says so, and offers the corrected word as a link. It is
              never dressed up as an exact result. */}
          {data.fuzzy && data.products.length > 0 && (
            <p className="mb-5 flex flex-wrap items-baseline gap-x-2 text-sm text-ink-muted">
              <span>No exact match for “{query.search || ''}” — showing close matches.</span>
              {data.suggestion && (
                <Link
                  href={`/products?q=${encodeURIComponent(data.suggestion)}`}
                  className="font-medium text-accent underline decoration-line underline-offset-4 hover:decoration-accent"
                >
                  Did you mean “{data.suggestion}”?
                </Link>
              )}
            </p>
          )}

          {data.products.length === 0 ? (
            <div className="fade-in-up rounded-[28px] border border-line bg-paper px-6 py-20 text-center">
              <span aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-line bg-white text-ink-muted">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
              </span>
              <p className="mt-4 font-display text-xl text-accent">{budget ? 'No recent prices match this budget' : 'No products found'}</p>
              {budget && <Link className="btn btn-primary mt-3" href={pageLink(1, budget.term)}>Browse without this budget</Link>}
              <p className="mt-2 text-sm text-ink-muted">Try a broader search or remove a filter.</p>
              {hasFilters && (
                <Link href="/products" className="btn btn-primary mt-6">Clear filters</Link>
              )}
              {!budget&&buyingNoteForQuery(query.search)&&<div className="mt-5"><Link prefetch={false} className="text-accent underline" href={'/buying-guides/'+buyingNoteForQuery(query.search)!.slug}>{buyingNoteForQuery(query.search)!.title}</Link><p className="mt-2 text-sm text-ink-muted">Buying advice, not a claim of stock.</p></div>}
            </div>
          ) : (
            <>
              {/* `fade-in-up` is the catalogue's "settle": filters are URL-driven
                  server navigations, so each result set arrives as a fresh
                  paint. A 260ms rise makes that read as a considered update
                  instead of a jump, and it costs one composited layer. It is
                  the whole grid, not one animation per card — the per-card
                  stagger is already handled by the reveal observer. */}
              <div className="fade-in-up grid grid-cols-1 gap-5 product-grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 xl:gap-6">
                {data.products.map((p: any, i: number) => (
                  <ProductCard key={p.slug} product={p} index={i} priorityImage={i === 0} />
                ))}
              </div>

              {data.pagination.totalPages > 1 && (
                <LoadMore baseQuery={new URLSearchParams({ search: query.search, ...query.refinements, atelier: query.atelier, category: query.category, brand: query.brand, sort: query.sort, min_price: query.minPrice, max_price: query.maxPrice, min_rating: query.minRating, editors_pick: query.editors_pick, trending: query.trending }).toString()} initialPage={data.pagination.page} totalPages={data.pagination.totalPages} limit={query.limit} />
              )}
              {data.pagination.totalPages > 1 && (
                <nav aria-label="Pagination" className="mt-12 flex flex-wrap items-center justify-center gap-2">
                  {data.pagination.page > 1 ? (
                    <Link
                      href={pageLink(data.pagination.page - 1)}
                      rel="prev"
                      aria-label="Previous page"
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-ink-muted transition hover:border-line-strong hover:text-accent"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
                    </Link>
                  ) : (
                    <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full border border-line/60 text-line-strong">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>
                    </span>
                  )}

                  {pageWindow.map((entry, i) =>
                    entry === 'gap' ? (
                      <span key={`gap-${i}`} aria-hidden="true" className="px-1 text-[12px] text-ink-muted/50">
                        …
                      </span>
                    ) : (
                      <Link
                        key={entry}
                        href={pageLink(entry)}
                        aria-label={`Page ${entry}`}
                        aria-current={entry === data.pagination.page ? 'page' : undefined}
                        className={`flex h-9 min-w-9 items-center justify-center rounded-full px-3 text-[12px] tabular-nums transition ${
                          entry === data.pagination.page
                            ? 'border border-accent bg-accent font-medium text-white'
                            : 'border border-line text-ink-muted hover:border-line-strong hover:text-accent'
                        }`}
                      >
                        {entry}
                      </Link>
                    ),
                  )}

                  {data.pagination.page < data.pagination.totalPages ? (
                    <Link
                      href={pageLink(data.pagination.page + 1)}
                      rel="next"
                      aria-label="Next page"
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-line text-ink-muted transition hover:border-line-strong hover:text-accent"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
                    </Link>
                  ) : (
                    <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full border border-line/60 text-line-strong">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
                    </span>
                  )}

                  <span className="ml-2 w-full pt-2 text-center text-[11.5px] text-ink-muted/70 sm:w-auto sm:pt-0">
                    Page {data.pagination.page} of {data.pagination.totalPages}
                  </span>
                </nav>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
