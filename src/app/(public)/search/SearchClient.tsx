'use client';

import { Suspense, useState, useEffect, useRef } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import ProductCard from '@/components/public/ProductCard';
import { createRequestGate } from '@/lib/latest-request';

export default function SearchClient({
  departments = [],
}: {
  departments?: Array<{ slug: string; name: string; is_live?: boolean }>;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialQ = searchParams.get('q') || '';
  // Department scope from the header's "All" dropdown (a real subtree filter
  // in /api/search, not a cosmetic label).
  const dept = searchParams.get('dept') || '';
  const [query, setQuery] = useState(initialQ);
  const [results, setResults] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  // Latest-request gate: a slow early query must not overwrite a newer one.
  const gate = useRef(createRequestGate());

  useEffect(() => {
    if (query.length < 2) return;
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
    }, 220);
    return () => clearTimeout(t);
  }, [query, dept]);

  const products = results?.products ?? [];
  const articles = results?.articles ?? [];
  const categories = results?.categories ?? [];
  const hasResults = products.length > 0 || articles.length > 0 || categories.length > 0;

  return (
    <div className="container-page py-8 sm:py-10">
      <Breadcrumbs items={[{ label: 'Search' }]} />

      <header className="mb-8 max-w-2xl">
        <span className="section-eyebrow">Find anything</span>
        <h1 className="shop-h1">Search</h1>
        <p className="section-subtitle">Products, brands, departments and buying guides.</p>
      </header>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (query.trim().length >= 2) {
            router.push(`/search?q=${encodeURIComponent(query.trim())}${dept ? `&dept=${encodeURIComponent(dept)}` : ''}`);
          }
        }}
        className="mb-10 flex max-w-3xl items-stretch overflow-hidden rounded-md border border-cardline bg-white focus-within:ring-2 focus-within:ring-forest/60"
      >
        <label htmlFor="search-dept" className="sr-only">Search department</label>
        <select
          id="search-dept"
          name="dept"
          value={dept}
          onChange={(event) => {
            const next = event.target.value;
            const params = new URLSearchParams(searchParams.toString());
            if (next) params.set('dept', next);
            else params.delete('dept');
            router.replace(`/search?${params.toString()}`);
          }}
          className="hidden max-w-[190px] shrink-0 cursor-pointer border-r border-[#d5d5d5] bg-[#f3f3f3] px-2.5 text-[12px] text-[#0f1111] outline-none sm:block"
        >
          <option value="">All departments</option>
          {departments.map((d) => (
            <option key={d.slug} value={d.slug}>{d.name}</option>
          ))}
        </select>
        <input
          id="page-search-input"
          type="search"
          value={query}
          onChange={e => {
            setQuery(e.target.value);
            if (e.target.value.length < 2) setResults(null);
          }}
          placeholder="Search products, guides, categories…"
          aria-label="Search"
          className="h-11 min-w-0 flex-1 bg-white px-3 text-[13.5px] text-[#0f1111] outline-none placeholder:text-[#6b6b6b]"
        />
        <button type="submit" className="flex w-24 shrink-0 items-center justify-center bg-forest text-[13px] font-semibold text-white transition-colors hover:bg-forest-deep">Search</button>
      </form>

      {query.length > 0 && query.length < 2 && (
        <p className="text-sm text-ink-muted">Type at least two characters to search.</p>
      )}

      {loading && (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton aspect-[4/3] w-full rounded-[18px]" />)}
        </div>
      )}

      {!loading && results && (
        <div>
          {/* Typo tolerance is stated, never silent: a visitor who typed
              "difusor" is told these are close matches, not exact ones. */}
          {results.fuzzy && hasResults && (
            <p className="mb-6 flex flex-wrap items-baseline gap-x-2 text-sm text-ink-muted">
              <span>No exact match for “{query}” — showing close matches.</span>
              {results.suggestion && results.suggestion.toLowerCase() !== query.trim().toLowerCase() && (
                <button
                  type="button"
                  onClick={() => setQuery(results.suggestion as string)}
                  className="font-medium text-accent underline decoration-line underline-offset-4 hover:decoration-accent"
                >
                  Did you mean “{results.suggestion}”?
                </button>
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

          {!hasResults && query.length >= 2 && (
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

export function SearchShell({ departments }: { departments: Array<{ slug: string; name: string; is_live?: boolean }> }) {
  return (
    <Suspense fallback={<div className="container-page py-10"><div className="skeleton h-40 w-full rounded-[18px]" /></div>}>
      <SearchClient departments={departments} />
    </Suspense>
  );
}
