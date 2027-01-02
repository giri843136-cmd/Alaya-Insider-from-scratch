'use client';

import { Suspense, useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import ProductCard from '@/components/public/ProductCard';
import { createRequestGate } from '@/lib/latest-request';
import { normalizeSearchInput } from '@/lib/search-input';
import { buyingNoteForQuery } from '@/lib/buying-notes';
import { BUDGET_PRICE_DAYS } from '@/lib/search-budget';
import { isSearchResponse } from '@/lib/search-response';
import Image from 'next/image';
import { isLinkedSupplierImage } from '@/lib/linked-supplier-images';

const SEARCH_FAILURE_MESSAGE = "We're having trouble loading search results. Please try again.";

/**
 * Results for /search?q=…&dept=…
 *
 * OWNER RULING (2026-11-26): there is exactly ONE search box on the site — the
 * header's search bar. This page therefore renders NO input of its own: it is a
 * results view driven entirely by the URL the header bar submits. The department
 * scope is the header select's `dept` parameter, so a scoped search produces a
 * shareable, server-rendered results URL.
 *
 * Reliability and accessibility from PR #84 are preserved: normalized queries,
 * validated responses, an error state with retry, and live regions on the
 * results container.
 */
type SearchClientProps = {
  initialResults?: unknown;
  initialQuery?: string;
  initialDept?: string;
  initialAttempted?: boolean;
  initialError?: boolean;
  departments?: Array<{ slug: string; name: string }>;
};

export default function SearchClient({
  initialResults,
  initialAttempted = false,
  initialError = false,
  departments = [],
}: SearchClientProps) {
  const searchParams = useSearchParams();
  const dept = searchParams.get('dept') || '';
  const query = searchParams.get('q') || '';
  const normalizedQuery = normalizeSearchInput(query).query;
  const buyingNote = buyingNoteForQuery(normalizedQuery);
  const [results, setResults] = useState<any>(() => isSearchResponse(initialResults) ? initialResults : null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(() => initialError ? SEARCH_FAILURE_MESSAGE : null);
  const [photosOnly, setPhotosOnly] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  /**
   * MOTION GATE: the server already rendered the first result set into the HTML.
   * Animating that paint would move content the visitor is reading, and on a slow
   * connection the fade would be the first thing they see. So the entrance is
   * switched on only after a CLIENT fetch has replaced the results.
   */
  const [resultsVersion, setResultsVersion] = useState(0);
  // Latest-request gate: a slow early query must not overwrite a newer one.
  const gate = useRef(createRequestGate());
  const skipInitialFetch = useRef(initialAttempted);
  const active = normalizedQuery.length >= 2;

  useEffect(() => {
    // Capture the current gate so cleanup always cancels the request created by
    // this effect, even if the ref is replaced before React runs cleanup.
    const requestGate = gate.current;
    if (!active) return;
    // The page component supplied the first result set from the server. Skip
    // exactly that initial client request; retries and later URL changes still
    // use the API below.
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false;
      return;
    }

    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      const { token, signal } = requestGate.begin();
      const params = new URLSearchParams({ q: normalizedQuery });
      if (dept) params.set('dept', dept);

      fetch(`/api/search?${params.toString()}`, { signal })
        .then(async (response) => {
          if (!response.ok) throw new Error('Search request failed');
          const payload: unknown = await response.json();
          if (!isSearchResponse(payload)) throw new Error('Invalid search response');
          return payload;
        })
        .then((payload) => {
          if (!requestGate.isCurrent(token)) return;
          setResults(payload);
          setResultsVersion((version) => version + 1);
          setLoading(false);
        })
        .catch(() => {
          if (!requestGate.isCurrent(token)) return;
          setResults(null);
          setError(SEARCH_FAILURE_MESSAGE);
          setLoading(false);
        });
    }, 0);

    return () => {
      clearTimeout(timer);
      requestGate.cancel();
    };
  }, [normalizedQuery, dept, retryCount, active]);

  const relaxed: {term: string; dropped: string} | undefined = results?.relaxed;
  const gift: {recipient: string; terms: string[]} | undefined = results?.gift;
  const catalogueParams = new URLSearchParams({ search: relaxed?.term || normalizedQuery });
  if (dept) catalogueParams.set('category', dept);
  catalogueParams.set('sort', 'relevance');
  const products = results?.products ?? [];
  const articles = results?.articles ?? [];
  const categories = results?.categories ?? [];
  const alternatives = /\b(iphone|phones?|mobiles?|smartphones?)\b/i.test(normalizedQuery)
    ? ['Phone bag', 'iPhone wallet', 'Earbuds']
    : /\blaptops?\b/i.test(normalizedQuery) ? ['Laptop backpack', 'Laptop sleeve', 'Laptop bag']
    : [];
  const anyColour=normalizedQuery.replace(/\b(black|white|red|blue|green|pink|grey|gray|brown|beige|navy|purple|yellow|orange|maroon|cream|ivory|burgundy)\b/gi,' ').trim().replace(/\s+/g,' ');
  const canRelaxColour=anyColour.length>=3&&anyColour!==normalizedQuery&&/\b(shoes?|dresses|dress|shirts?|sarees?|trousers|skirts?|jeans|sneakers|jackets?|handbags?|socks|kurtas?|sandals?)\b/i.test(anyColour);
  const photographed = products.filter((item: {primary_image?:string}) => Boolean(item.primary_image?.trim()));
  const canTogglePhotos = photographed.length > 0 && photographed.length < products.length;
  const visibleProducts = canTogglePhotos && photosOnly ? photographed : products;
  const budget = results?.budget;
  const withoutBudget = new URLSearchParams({q: budget?.term || normalizedQuery});
  if (dept) withoutBudget.set('dept', dept);
  const hasResults = products.length > 0 || articles.length > 0 || categories.length > 0;

  return (
    <div className="container-page py-8 sm:py-10">
      <Breadcrumbs items={[{ label: 'Search' }]} />

      {/* With a query, the query is the heading: a generic title plus a sentence
          repeating it pushed the first product off a phone's first screen. */}
      <header className={query ? 'mb-5 max-w-2xl' : 'mb-8 max-w-2xl'}>
        <span className="section-eyebrow">{query ? 'Search results' : 'Find anything'}</span>
        <h1 className="shop-h1 break-words">{query || 'Search'}</h1>
        {query
          ? dept && <p className="section-subtitle">In <span className="font-medium text-ink">{dept.replace(/-/g, ' ')}</span></p>
          : <p className="section-subtitle">Use the search bar at the top of the page to look through products, brands, departments and buying guides.</p>}
      </header>

      {query.length > 0 && !active && (
        <p className="mb-8 text-sm text-ink-muted" role="status">
          A search needs at least two characters — try a brand or a product type.
        </p>
      )}

      {!query && (
        <div className="rounded-[28px] border border-line bg-paper px-6 py-16 text-center">
          <p className="font-display text-xl text-accent">Start with the search bar</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-muted">
            Every search begins in the bar at the top of the page — one search box, everywhere.
            Not sure what to look for?
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link href="/categories" className="btn btn-primary">All departments</Link>
            <Link href="/products" className="btn btn-outline">Browse products</Link>
          </div>
        </div>
      )}

      <div id="search-results" aria-live="polite" aria-busy={loading}>
        {loading && (
          <div className="grid grid-cols-1 gap-5 product-grid sm:grid-cols-2 lg:grid-cols-4" aria-label="Loading search results">
            {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton aspect-[4/3] w-full rounded-[18px]" aria-hidden="true" />)}
          </div>
        )}

        {!loading && error && (
          <div className="rounded-[18px] border border-line bg-paper px-6 py-10 text-center" role="alert">
            <p className="text-sm text-ink-muted">{error}</p>
            <button
              type="button"
              onClick={() => setRetryCount((count) => count + 1)}
              className="btn btn-outline mt-4"
            >
              Try again
            </button>
          </div>
        )}

        {!loading && !error && active && results && (
          <div key={resultsVersion} className={resultsVersion > 0 ? 'fade-in-up' : undefined}
            data-shopping-budget={budget?.currency} data-shopping-search={products.length} data-shopping-photos={photographed.length}
            data-shopping-scoped={dept?'1':'0'} data-shopping-fuzzy={results.fuzzy?'1':'0'}>
            {budget && (
              <section className="mb-5 rounded-2xl border border-line bg-paper p-4">
                <h2 className="font-display text-xl">{products.length ? 'Budget applied' : 'Nothing we checked recently fits that budget'}</h2>
                <p className="my-2 text-sm">We used the last {budget.currency} price we checked, no more than {BUDGET_PRICE_DAYS} days ago. Confirm today’s price at the retailer.</p>
                <Link className="underline underline-offset-4" href={`/search?${withoutBudget}`}>See {budget.term} at all prices</Link>
              </section>
            )}
            {/* Typo tolerance is stated, never silent: a visitor who typed
                "difusor" is told these are close matches, not exact ones. */}
            {relaxed && (
              <p className="mb-6 text-sm text-ink-muted" role="status">
                Showing <span className="font-medium text-ink">{relaxed.term}</span>.
                {relaxed.dropped && <> Our listings don’t confirm “{relaxed.dropped}”, so check that on the retailer’s page.</>}
              </p>
            )}
            {gift && (
              <section className="mb-6" aria-label="Gift ideas">
                <p className="text-sm text-ink-muted">{gift.recipient === 'anyone' ? 'Some places to start.' : <>Some places to start when the gift is for {gift.recipient}.</>}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {gift.terms.map(term => <Link key={term} className="chip" href={`/search?q=${encodeURIComponent(term)}`}>{term.charAt(0).toUpperCase() + term.slice(1)}</Link>)}
                </div>
              </section>
            )}
            {results.fuzzy && !relaxed && hasResults && (
              <p className="mb-6 flex flex-wrap items-baseline gap-x-2 text-sm text-ink-muted">
                <span>No exact match for “{query}” — showing close matches.</span>
                {results.suggestion && results.suggestion.toLowerCase() !== query.trim().toLowerCase() && (
                  <Link
                    href={`/search?q=${encodeURIComponent(results.suggestion as string)}${dept ? `&dept=${encodeURIComponent(dept)}` : ''}`}
                    className="font-medium text-accent underline decoration-line underline-offset-4 hover:decoration-accent"
                  >
                    Did you mean “{results.suggestion}”?
                  </Link>
                )}
              </p>
            )}

            {products.length > 0 && (
              <section className="mb-14">
                <div className="mb-5 flex items-end justify-between">
                  <h2 className="font-display text-2xl tracking-[-0.015em] text-accent">Products</h2>
                  <div className="search-options">
                    <span aria-live="polite">{visibleProducts.length} shown</span>
                    {!gift && <Link className="underline underline-offset-4" href={`/products?${catalogueParams}`}>All results &amp; filters</Link>}
                  </div>
                </div>
                {canTogglePhotos && (
                  <button type="button" aria-pressed={photosOnly} onClick={() => setPhotosOnly(v => !v)}
                    className={`mb-4 inline-flex min-h-11 items-center gap-2 rounded-full border border-line px-4 text-sm ${photosOnly ? 'bg-ink text-white' : 'bg-paper text-ink'}`}>
                    <span aria-hidden="true">{photosOnly ? '✓' : '○'}</span>
                    With photos only ({photographed.length} of {products.length})
                  </button>
                )}
                <div className="grid grid-cols-1 gap-5 product-grid sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
                  {visibleProducts.map((p: any) => (
                    <ProductCard key={p.id ?? p.slug} product={p} />
                  ))}
                </div>
                {!gift && products.length >= 24 && (
                  <Link className="btn btn-outline mt-5" href={`/products?${catalogueParams}`}>
                    Browse and filter more products
                  </Link>
                )}
              </section>
            )}

            {categories.length > 0 && (
              <section className="mb-14">
                <h2 className="mb-4 font-display text-2xl tracking-[-0.015em] text-accent">Departments</h2>
                <div className="flex flex-wrap gap-2">
                  {categories.map((c: any) => (
                    <Link key={c.id ?? c.slug} href={`/category/${c.slug}`} className="chip">{c.name}</Link>
                  ))}
                </div>
              </section>
            )}

            {articles.length > 0 && (
              <section className="mb-14">
                <h2 className="mb-4 font-display text-2xl tracking-[-0.015em] text-accent">Guides</h2>
                <div className="divide-y divide-line border-y border-line">
                  {articles.map((a: any) => (
                    <Link key={a.id ?? a.slug} href={`/journal/${a.slug}`} className="group flex items-center gap-4 px-2 py-4 transition hover:bg-paper">
                      <span className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-ivory">
                        {a.featured_image && <Image unoptimized={isLinkedSupplierImage(a.featured_image)} referrerPolicy="no-referrer" src={a.featured_image} alt={a.title} width={64} height={64} sizes="64px" className="h-full w-full object-cover" loading="lazy" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink group-hover:text-accent">{a.title}</span>
                        {a.excerpt && <span className="mt-0.5 block truncate text-[12px] text-ink-muted">{a.excerpt}</span>}
                      </span>
                      <span aria-hidden="true" className="text-ink-muted/50 transition group-hover:translate-x-0.5 group-hover:text-accent">→</span>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {!budget && buyingNote && (
              <aside className="mb-6 rounded-2xl border border-line bg-white p-5" aria-label="Related buying guide">
                <p className="section-eyebrow">Independent buying advice</p>
                <Link href={'/buying-guides/'+buyingNote.slug} prefetch={false} className="mt-2 block font-display text-xl text-accent underline">{buyingNote.title}</Link>
                <p className="mt-2 text-sm text-ink-muted">Use our measurement guide. This is advice, not a matching product listing or a stock claim.</p>
              </aside>
            )}

            {!budget && !products.length && (dept || alternatives.length > 0 || hasResults || canRelaxColour) && (
              <section className="mb-6 rounded-2xl border border-line bg-paper p-6">
                <h2 className="font-display text-xl">No matching products for “{normalizedQuery}”{dept ? ' in this department' : ''}</h2>
                {alternatives.length > 0 && <p className="mt-2 text-sm text-ink-muted">Looking for accessories instead?</p>}
                <div className="mt-4 flex flex-wrap gap-3">
                  {dept && <Link className="btn btn-primary" href={`/search?q=${encodeURIComponent(normalizedQuery)}`}>Search all departments</Link>}
                  {canRelaxColour && <Link className="btn btn-outline" href={'/search?'+new URLSearchParams({q:anyColour,...(dept?{dept}:{})})}>See {anyColour} in all colours</Link>}
                  {alternatives.map(term => <Link className="btn btn-outline" key={term} href={`/search?q=${encodeURIComponent(term)}`}>{term}</Link>)}
                  <Link className="btn btn-outline" href="/products">Browse products</Link>
                </div>
              </section>
            )}
            {!budget && !hasResults && !dept && !alternatives.length && !canRelaxColour && (
              <div className="rounded-[28px] border border-line bg-paper px-6 py-20 text-center" role="alert">
                <p className="font-display text-xl text-accent">No results for “{query}”</p>
                <p className="mt-2 text-sm text-ink-muted">
                  We may not list this yet. Check the spelling, try a shorter word such as a brand or a
                  product type, or pick a department.
                </p>
                {departments.length > 0 && (
                  <nav aria-label="Departments with products" className="mt-6 flex flex-wrap justify-center gap-2">
                    {departments.map((d) => (
                      <Link key={d.slug} prefetch={false} href={`/category/${d.slug}`} className="inline-flex min-h-10 items-center rounded-full border border-line bg-white px-4 text-[13px] text-ink transition hover:border-line-strong hover:text-accent">{d.name}</Link>
                    ))}
                  </nav>
                )}
                <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                  <Link href="/products" className="btn btn-primary">Browse products</Link>
                  <Link href="/categories" className="btn btn-outline">All departments</Link>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function SearchShell(props: SearchClientProps) {
  // A new URL query receives fresh server props and a clean client state.
  const clientKey = `${props.initialQuery || ''}::${props.initialDept || ''}`;
  return (
    <Suspense fallback={<div className="container-page py-10"><div className="skeleton h-40 w-full rounded-[18px]" /></div>}>
      <SearchClient key={clientKey} {...props} />
    </Suspense>
  );
}
