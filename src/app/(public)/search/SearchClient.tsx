'use client';

import { useState, useEffect } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import ProductCard from '@/components/public/ProductCard';

export interface SearchDepartment {
  slug: string;
  name: string;
  is_live: boolean;
}

/**
 * JOB A (owner, 2026-11-20): the search scope is fed by the SAME department
 * array the header and footer render (getNavDepartments), never a second
 * hardcoded list — and the scope reaches the department's whole subtree via
 * the recursive CTE in /api/search.
 */
export default function SearchClient({ departments = [] }: { departments?: SearchDepartment[] }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const initialQ = searchParams.get('q') || '';
  const [query, setQuery] = useState(initialQ);
  const [dept, setDept] = useState(searchParams.get('dept') || '');
  const [results, setResults] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (query.length < 2) return;
    // Deferred so loading lands outside the effect's synchronous phase (React
    // 19 lint: no sync setState in effects) — same behaviour as before.
    const t = setTimeout(() => {
      setLoading(true);
      fetch(`/api/search?q=${encodeURIComponent(query)}${dept ? `&dept=${encodeURIComponent(dept)}` : ''}`)
        .then(r => r.json())
        .then(d => { setResults(d); setLoading(false); })
        .catch(() => setLoading(false));
    }, 220);
    return () => clearTimeout(t);
  }, [query, dept]);

  const products = results?.products ?? [];
  const articles = results?.articles ?? [];
  const categories = results?.categories ?? [];
  const hasResults = products.length > 0 || articles.length > 0 || categories.length > 0;

  const buildUrl = (q: string, department: string) =>
    `/search?q=${encodeURIComponent(q)}${department ? `&dept=${encodeURIComponent(department)}` : ''}`;

  return (
    <div className="container-page py-8 sm:py-10">
      <Breadcrumbs items={[{ label: 'Search' }]} />

      <header className="mb-8 max-w-2xl">
        <span className="section-eyebrow">Find anything</span>
        <h1 className="section-title">Search</h1>
        <p className="section-subtitle">Products, brands, departments and buying guides.</p>
      </header>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (query.trim().length >= 2) router.push(buildUrl(query.trim(), dept));
        }}
        className="mb-10 flex items-center gap-2 rounded-full border border-line bg-white px-5 focus-within:border-accent"
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" className="text-ink-muted" aria-hidden="true">
          <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
        </svg>
        <input
          type="search"
          value={query}
          onChange={e => {
            setQuery(e.target.value);
            if (e.target.value.length < 2) setResults(null);
          }}
          placeholder="Search products, guides, categories…"
          aria-label="Search"
          autoFocus
          className="h-14 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-muted/60"
        />
        <select
          name="dept"
          value={dept}
          onChange={e => setDept(e.target.value)}
          aria-label="Search scope"
          className="h-9 max-w-[40%] shrink-0 cursor-pointer border-l border-line bg-transparent pl-3 pr-1 text-[12.5px] text-ink-muted outline-none"
        >
          <option value="">All departments</option>
          {departments.map(department => (
            <option key={department.slug} value={department.slug}>{department.name}</option>
          ))}
        </select>
        <button type="submit" className="btn btn-primary btn-sm">Search</button>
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
              <p className="mt-2 text-sm text-ink-muted">Try different keywords, or browse the departments.</p>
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
