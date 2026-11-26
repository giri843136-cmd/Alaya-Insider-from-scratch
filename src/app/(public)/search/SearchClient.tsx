'use client';

import { Suspense, useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import ProductCard from '@/components/public/ProductCard';
import { createRequestGate } from '@/lib/latest-request';

/**
 * Results for /search?q=…&dept=…
 *
 * OWNER RULING (2026-11-26): there is exactly ONE search box on the site — the
 * header's search bar. This page therefore renders NO input of its own: it is a
 * results view driven entirely by the URL the header bar submits. The department
 * scope is the header select's `dept` parameter, so a scoped search produces a
 * shareable, server-rendered results URL.
 */
export default function SearchClient() {
  const searchParams = useSearchParams();
  const query = searchParams.get('q') || '';
  // Department scope from the header's "All" dropdown (a real subtree filter in
  // /api/search, not a cosmetic label).
  const dept = searchParams.get('dept') || '';
  const [results, setResults] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  // Latest-request gate: a slow early query must not overwrite a newer one.
  const gate = useRef(createRequestGate());
  const active = query.trim().length >= 2;

  useEffect(() => {
    if (!active) return;
    // Deferred so loading lands outside the effect's synchronous phase (React
    // 19 lint: no sync setState in effects) — same behaviour as before.
    const t = setTimeout(() => {
      setLoading(true);
      // Out-of-order protection (src/lib/latest-request.ts): the response that
      // arrives last is not necessarily the query that was typed last.
      const { token, signal } = gate.current.begin();
      fetch(`/api/search?q=${encodeURIComponent(query)}${dept ? `&dept=${encodeURIComponent(dept)}` : ''}`, { signal })
        .then(r => r.json())
        .then(d => {
          if (!gate.current.isCurrent(token)) return;
          setResults(d);
          setLoading(false);
        })
        .catch(() => {
          if (gate.current.isCurrent(token)) setLoading(false);
        });
    }, 0);
    return () => clearTimeout(t);
  }, [query, dept, active]);

  const products = results?.products ?? [];
  const articles = results?.articles ?? [];
  const categories = results?.categories ?? [];
  const hasResults = products.length > 0 || articles.length > 0 || categories.length > 0;

  return (
    <div className="container-page py-8 sm:py-10">
      <Breadcrumbs items={[{ label: 'Search' }]} />

      <header className="mb-8 max-w-2xl">
        <span className="section-eyebrow">Find anything</span>
        <h1 className="shop-h1">{query ? `Search results` : 'Search'}</h1>
        <p className="section-subtitle">
          {query
            ? <>Showing matches for <span className="font-medium text-ink">{query}</span>{dept ? <> in <span className="font-medium text-ink">{dept}</span></> : null}.</>
            : 'Use the search bar at the top of the page to look through products, brands, departments and buying guides.'}
        </p>
      </header>

      {!active && (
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

      {loading && (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton aspect-[4/3] w-full rounded-[18px]" />)}
        </div>
      )}

      {!loading && active && results && (
        <div>
          {/* Typo tolerance is stated, never silent: a visitor who typed
              "difusor" is told these are close matches, not exact ones. */}
          {results.fuzzy && hasResults && (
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
                <p className="text-[11.5px] text-ink-muted/70">{products.length} {products.length === 1 ? 'match' : 'matches'}</p>
              </div>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
                {products.map((p: any) => (
                  <ProductCard key={p.id ?? p.slug} product={p} />
                ))}
              </div>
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
                      {a.featured_image && <img src={a.featured_image} alt="" width={400} height={225} className="h-full w-full object-cover" loading="lazy" decoding="async" />}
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

          {!hasResults && (
            <div className="rounded-[28px] border border-line bg-paper px-6 py-20 text-center">
              <p className="font-display text-xl text-accent">No results for “{query}”</p>
              <p className="mt-2 text-sm text-ink-muted">
                Check the spelling, try a shorter word (a brand or a product type), or browse the
                departments.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Link href="/products" className="btn btn-primary">Browse products</Link>
                <Link href="/categories" className="btn btn-outline">All departments</Link>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function SearchShell() {
  return (
    <Suspense fallback={<div className="container-page py-10"><div className="skeleton h-40 w-full rounded-[18px]" /></div>}>
      <SearchClient />
    </Suspense>
  );
}
