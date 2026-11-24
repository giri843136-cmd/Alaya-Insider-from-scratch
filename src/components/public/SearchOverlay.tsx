'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createRequestGate } from '@/lib/latest-request';

interface NavCategory { slug: string; name: string }

const RECENT_KEY = 'alaya:recent-searches';
const MAX_RECENT = 5;

function readRecent(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string').slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function remember(query: string) {
  try {
    const next = [query, ...readRecent().filter((q) => q.toLowerCase() !== query.toLowerCase())].slice(0, MAX_RECENT);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* best effort */
  }
}

/**
 * Command-palette search. Opens from the header trigger or ⌘K / Ctrl+K.
 * Results stream from the existing /api/search endpoint (no new backend);
 * typing is debounced, and every result links to a server-rendered page.
 */
export default function SearchOverlay({
  open,
  onClose,
  categories = [],
}: {
  open: boolean;
  onClose: () => void;
  categories?: NavCategory[];
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Latest-request gate: only the newest search may write results.
  const gate = useRef(createRequestGate());
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  // The header mounts this component only while open, so mount === fresh
  // state. Recent searches are read once, lazily, from localStorage.
  const [recent] = useState<string[]>(() => (typeof window === 'undefined' ? [] : readRecent()));

  useEffect(() => {
    const id = window.setTimeout(() => inputRef.current?.focus(), 40);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(id);
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const runSearch = (value: string) => {
    setQuery(value);
    if (timer.current) clearTimeout(timer.current);
    if (value.trim().length < 2) {
      gate.current.cancel();
      setResults(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    timer.current = setTimeout(async () => {
      // Only the newest request may write (src/lib/latest-request.ts): a slow
      // answer for "muj" must never replace the results for "muji diffuser".
      const { token, signal } = gate.current.begin();
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(value.trim())}`, { signal });
        const data = await res.json();
        if (gate.current.isCurrent(token)) setResults(data);
      } catch {
        if (gate.current.isCurrent(token)) {
          setResults({ products: [], articles: [], categories: [], fuzzy: false, suggestion: null });
        }
      } finally {
        if (gate.current.isCurrent(token)) setLoading(false);
      }
    }, 220);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const q = query.trim();
    if (!q) return;
    remember(q);
    onClose();
    router.push(`/search?q=${encodeURIComponent(q)}`);
  };

  if (!open) return null;

  const products = results?.products ?? [];
  const articles = results?.articles ?? [];
  const matchedCategories = results?.categories ?? [];
  const hasResults = products.length > 0 || articles.length > 0 || matchedCategories.length > 0;

  return (
    <div className="fixed inset-0 z-[80] flex justify-center" role="dialog" aria-modal="true" aria-label="Search Alaya Insider">
      <button
        type="button"
        aria-label="Close search"
        onClick={onClose}
        className="absolute inset-0 h-full w-full cursor-default bg-ink/45 backdrop-blur-[3px]"
        tabIndex={-1}
      />
      <div className="relative mt-0 h-full w-full overflow-y-auto bg-paper shadow-float sm:mt-16 sm:h-auto sm:max-h-[80vh] sm:max-w-3xl sm:rounded-3xl">
        <form onSubmit={submit} className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-paper/95 px-4 py-4 backdrop-blur sm:px-6">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" className="text-ink-muted" aria-hidden="true">
            <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
          </svg>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => runSearch(event.target.value)}
            placeholder="Search products, brands and guides…"
            aria-label="Search products, brands and guides"
            className="h-9 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-muted/60"
          />
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition hover:bg-white hover:text-accent"
            aria-label="Close search"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
          <kbd className="hidden rounded border border-line bg-white px-1.5 py-1 font-sans text-[10px] text-ink-muted sm:block">ESC</kbd>
          <button type="submit" className="btn btn-primary btn-sm">Search</button>
        </form>

        <div className="p-4 sm:p-6">
          {loading && (
            <div className="space-y-3" aria-hidden="true">
              {[0, 1, 2].map((i) => <div key={i} className="skeleton h-14 w-full" />)}
            </div>
          )}

          {!loading && results && !hasResults && (
            <div className="py-10 text-center">
              <p className="font-display text-xl text-accent">No matches for “{query.trim()}”</p>
              <p className="mt-2 text-sm text-ink-muted">
                Check the spelling, try a shorter word, or browse a department below.
              </p>
            </div>
          )}

          {!loading && !results && (
            <div className="grid gap-8 sm:grid-cols-[1.2fr_1fr]">
              <div>
                <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted/70">Browse departments</p>
                <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {categories.slice(0, 8).map((category) => (
                    <li key={category.slug}>
                      <Link
                        href={`/category/${category.slug}`}
                        onClick={onClose}
                        className="flex items-center justify-between rounded-lg px-3 py-2.5 text-sm text-ink transition hover:bg-white hover:text-accent"
                      >
                        {category.name}
                        <span aria-hidden="true" className="text-ink-muted/50">→</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                {recent.length > 0 ? (
                  <>
                    <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted/70">Recent searches</p>
                    <div className="flex flex-wrap gap-2">
                      {recent.map((term) => (
                        <button key={term} type="button" className="chip" onClick={() => runSearch(term)}>
                          {term}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted/70">Start here</p>
                    <ul className="space-y-1 text-sm">
                      <li><Link href="/products?sort=popular" onClick={onClose} className="block rounded-lg px-3 py-2 text-ink hover:bg-white hover:text-accent">Trending products</Link></li>
                      <li><Link href="/journal" onClick={onClose} className="block rounded-lg px-3 py-2 text-ink hover:bg-white hover:text-accent">Buying guides</Link></li>
                      <li><Link href="/collections" onClick={onClose} className="block rounded-lg px-3 py-2 text-ink hover:bg-white hover:text-accent">Collections</Link></li>
                    </ul>
                  </>
                )}
              </div>
            </div>
          )}

          {!loading && results && hasResults && (
            <div className="space-y-7">
              {results.fuzzy && (
                <p className="text-[12.5px] text-ink-muted">
                  No exact match for “{query.trim()}” — these are close matches.
                  {results.suggestion && (
                    <button
                      type="button"
                      onClick={() => runSearch(results.suggestion as string)}
                      className="ml-1.5 font-medium text-accent underline decoration-line underline-offset-4 hover:decoration-accent"
                    >
                      Did you mean “{results.suggestion}”?
                    </button>
                  )}
                </p>
              )}
              {products.length > 0 && (
                <section>
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted/70">Products</p>
                  <ul className="divide-y divide-line/70">
                    {products.slice(0, 6).map((product: any) => (
                      <li key={product.id ?? product.slug}>
                        <Link href={`/product/${product.slug}`} onClick={onClose} className="group flex items-center gap-4 rounded-lg px-2 py-3 transition hover:bg-white">
                          <span className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-ivory">
                            {product.primary_image ? (
                              <img src={product.primary_image} alt="" width={48} height={48} className="h-full w-full object-cover" loading="lazy" decoding="async" />
                            ) : (
                              <span className="block h-full w-full" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium text-ink group-hover:text-accent">{product.name}</span>
                            <span className="block truncate text-xs text-ink-muted">
                              {[product.brand_name, 'See price on Amazon'].filter(Boolean).join(' · ')}
                            </span>
                          </span>
                          <span aria-hidden="true" className="text-ink-muted/50 transition group-hover:translate-x-0.5 group-hover:text-accent">→</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {matchedCategories.length > 0 && (
                <section>
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted/70">Departments</p>
                  <div className="flex flex-wrap gap-2">
                    {matchedCategories.map((category: any) => (
                      <Link key={category.slug} href={`/category/${category.slug}`} onClick={onClose} className="chip">
                        {category.name}
                      </Link>
                    ))}
                  </div>
                </section>
              )}

              {articles.length > 0 && (
                <section>
                  <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted/70">Guides</p>
                  <ul className="space-y-1">
                    {articles.slice(0, 4).map((article: any) => (
                      <li key={article.id ?? article.slug}>
                        <Link href={`/journal/${article.slug}`} onClick={onClose} className="flex items-center justify-between rounded-lg px-2 py-2.5 text-sm text-ink transition hover:bg-white hover:text-accent">
                          <span className="truncate">{article.title}</span>
                          <span aria-hidden="true" className="ml-3 shrink-0 text-ink-muted/50">→</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-line/70 px-4 py-3 text-[11px] text-ink-muted/70 sm:px-6">
          <span>Prices and availability live on Amazon.</span>
          <form onSubmit={submit}>
            <button type="submit" className="link-arrow text-[11px] text-ink-muted hover:text-accent">See all results →</button>
          </form>
        </div>
      </div>
    </div>
  );
}
