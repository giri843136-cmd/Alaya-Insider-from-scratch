import Link from 'next/link';
import { headers } from 'next/headers';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import ProductCard from '@/components/public/ProductCard';
import { resolveVisitorStore } from '@/lib/geo';
import { runSiteSearch } from '@/lib/site-search';
import { canonicalMeta, ogMeta } from '@/lib/seo';
import type { Metadata } from 'next';
import SearchBox from './SearchBox';

/**
 * /search — SERVER-RENDERED (2026-11-19, Amazon-grammar pass).
 *
 * It used to be a client component that fetched /api/search after a debounce:
 * the served HTML held zero results, crawlers saw an empty page, and every
 * query flashed a skeleton. The query now runs during the RSC render — the
 * results, the count and every link are in the first byte of the response.
 * The box is the only client code (SearchBox.tsx).
 */

export const dynamic = 'force-dynamic';

function first(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? '') : (v ?? '');
}

export async function generateMetadata(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<Metadata> {
  const q = first((await props?.searchParams)?.q).trim();
  const title = q ? `${q} — search — Alaya Insider` : 'Search — Alaya Insider';
  // A result page is a query variant of one canonical path; an empty query is
  // not content at all. Neither may compete with the catalogue.
  return {
    title,
    ...canonicalMeta('/search'),
    ...ogMeta({
      path: '/search',
      title,
      description: 'Search the Alaya Insider catalogue, brands and guides.',
      allowSiteDefault: true,
    }),
    ...(q.length < 2 ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function SearchPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = first((await props?.searchParams)?.q).trim();
  const geo = resolveVisitorStore(await headers());
  const { products, articles, categories } = await runSiteSearch(q, geo.store);
  const total = products.length + articles.length + categories.length;
  const hasResults = total > 0;

  return (
    <div className="container-page py-8 sm:py-10">
      <Breadcrumbs items={[{ label: 'Search' }]} />

      <header className="mb-6 max-w-2xl">
        <h1 className="text-[1.6rem] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[1.75rem]">
          {q ? <>Results for “{q}”</> : 'Search'}
        </h1>
        <p className="mt-1 text-[13px] text-ink-muted" aria-live="polite">
          {q.length < 2
            ? 'Search products, brands, departments and buying guides.'
            : hasResults
              ? `${total} ${total === 1 ? 'result' : 'results'}`
              : 'No results'}
        </p>
      </header>

      <SearchBox initialQuery={q} />

      {q.length > 0 && q.length < 2 && (
        <p className="text-sm text-ink-muted">Type at least two characters to search.</p>
      )}

      {q.length >= 2 && hasResults && (
        <div>
          {products.length > 0 && (
            <section className="mb-12">
              <div className="mb-4 flex items-baseline justify-between border-b border-line pb-2">
                <h2 className="text-[15px] font-semibold text-ink">Products</h2>
                <p className="text-[11.5px] text-ink-muted">{products.length} {products.length === 1 ? 'match' : 'matches'}</p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5">
                {products.map((p: any) => (
                  <ProductCard key={p.id ?? p.slug} product={p} />
                ))}
              </div>
            </section>
          )}

          {categories.length > 0 && (
            <section className="mb-12">
              <h2 className="mb-3 text-[15px] font-semibold text-ink">Departments</h2>
              <div className="flex flex-wrap gap-2">
                {categories.map((c: any) => (
                  <Link key={c.id ?? c.slug} href={`/category/${c.slug}`} className="chip">{c.name}</Link>
                ))}
              </div>
            </section>
          )}

          {articles.length > 0 && (
            <section className="mb-12">
              <h2 className="mb-3 text-[15px] font-semibold text-ink">Guides</h2>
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
                    <span aria-hidden="true" className="text-ink-muted transition group-hover:translate-x-0.5 group-hover:text-accent">→</span>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {q.length >= 2 && !hasResults && (
        <div className="rounded-xl border border-line bg-paper px-6 py-16 text-center">
          <p className="font-display text-xl text-accent">No results for “{q}”</p>
          <p className="mt-2 text-sm text-ink-muted">Check the spelling, use fewer words, or start from a department.</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link href="/products" className="btn btn-primary">Browse products</Link>
            <Link href="/categories" className="btn btn-outline">All departments</Link>
          </div>
        </div>
      )}
    </div>
  );
}
