'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createRequestGate } from '@/lib/latest-request';
import { normalizeSearchInput } from '@/lib/search-input';
import { isSearchResponse } from '@/lib/search-response';

interface NavCategory { slug: string; name: string }

const RECENT_KEY = 'alaya:recent-searches';
const MAX_RECENT = 5;

function readRecent(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string').slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function remember(query: string) {
  try {
    const next = [query, ...readRecent().filter((item) => item.toLowerCase() !== query.toLowerCase())].slice(0, MAX_RECENT);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* best effort */
  }
}

export default function SearchOverlay({ open, onClose, categories = [] }: {
  open: boolean;
  onClose: () => void;
  categories?: NavCategory[];
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const gate = useRef(createRequestGate());
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const [recent] = useState<string[]>(() => (typeof window === 'undefined' ? [] : readRecent()));

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusTimer = window.setTimeout(() => inputRef.current?.focus(), 40);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;

      const focusable = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )).filter((element) => !element.hasAttribute('aria-hidden'));
      if (!focusable.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialogRef.current.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialogRef.current.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      if (timer.current) window.clearTimeout(timer.current);
      gate.current.cancel();
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [open, onClose]);

  const runSearch = (value: string) => {
    setQuery(value);
    setActiveSuggestion(-1);
    setError(false);
    if (timer.current) window.clearTimeout(timer.current);

    const normalized = normalizeSearchInput(value);
    if (!normalized.usable) {
      gate.current.cancel();
      setResults(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    timer.current = window.setTimeout(async () => {
      const { token, signal } = gate.current.begin();
      try {
        const params = new URLSearchParams({ q: normalized.query });
        const response = await fetch(`/api/search?${params.toString()}`, { signal });
        if (!response.ok) throw new Error('Search request failed');

        const payload: unknown = await response.json();
        if (!isSearchResponse(payload)) throw new Error('Invalid search response');
        if (gate.current.isCurrent(token)) {
          setResults(payload);
          setError(false);
        }
      } catch {
        if (gate.current.isCurrent(token)) {
          setResults(null);
          setError(true);
        }
      } finally {
        if (gate.current.isCurrent(token)) setLoading(false);
      }
    }, 220);
  };

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = normalizeSearchInput(query);
    if (!normalized.usable) return;
    remember(normalized.query);
    onClose();
    router.push(`/search?q=${encodeURIComponent(normalized.query)}`);
  };

  if (!open) return null;

  const products = results?.products ?? [];
  const articles = results?.articles ?? [];
  const matchedCategories = results?.categories ?? [];
  const hasResults = products.length > 0 || articles.length > 0 || matchedCategories.length > 0;
  const suggestions: string[] = [
    ...(results?.suggestion ? [results.suggestion] : []),
    ...products.slice(0, 4).map((product: any) => product.name).filter((name: unknown): name is string => typeof name === 'string'),
  ].filter((value, index, values) => values.indexOf(value) === index);

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && suggestions.length > 0) {
      event.preventDefault();
      setActiveSuggestion((current) => (current + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp' && suggestions.length > 0) {
      event.preventDefault();
      setActiveSuggestion((current) => current <= 0 ? suggestions.length - 1 : current - 1);
    } else if (event.key === 'Enter' && activeSuggestion >= 0) {
      event.preventDefault();
      const selected = suggestions[activeSuggestion];
      if (selected) runSearch(selected);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex justify-center">
      <button type="button" aria-label="Close search" onClick={onClose} className="absolute inset-0 h-full w-full cursor-default bg-ink/45 backdrop-blur-[3px]" tabIndex={-1} />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Search Alaya Insider"
        className="relative mt-0 h-full w-full overflow-y-auto bg-paper shadow-float sm:mt-16 sm:h-auto sm:max-h-[80vh] sm:max-w-3xl sm:rounded-3xl"
      >
        <form onSubmit={submit} className="sticky top-0 z-10 flex items-center gap-3 border-b border-line bg-paper/95 px-4 py-4 backdrop-blur sm:px-6">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" className="text-ink-muted" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => runSearch(event.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="Search products, brands and guides…"
            aria-label="Search products, brands and guides"
            aria-controls="search-suggestions"
            aria-autocomplete="list"
            aria-expanded={suggestions.length > 0}
            aria-activedescendant={activeSuggestion >= 0 ? `search-suggestion-${activeSuggestion}` : undefined}
            className="h-9 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-muted/60"
          />
          <button type="button" onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition hover:bg-white hover:text-accent" aria-label="Close search">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 18L6 6" /></svg>
          </button>
          <kbd className="hidden rounded border border-line bg-white px-1.5 py-1 font-sans text-[10px] text-ink-muted sm:block">ESC</kbd>
          <button type="submit" className="btn btn-primary btn-sm">Search</button>
        </form>

        <div id="search-suggestions" className="p-4 sm:p-6" aria-live="polite" aria-busy={loading}>
          {loading && <div className="space-y-3" aria-label="Loading search suggestions">{[0, 1, 2].map((index) => <div key={index} className="skeleton h-14 w-full" aria-hidden="true" />)}</div>}

          {!loading && error && (
            <div className="py-10 text-center" role="alert">
              <p className="font-display text-xl text-accent">We’re having trouble loading search.</p>
              <p className="mt-2 text-sm text-ink-muted">Please check your connection and try again.</p>
              <button type="button" className="btn btn-outline mt-4" onClick={() => runSearch(query)}>Try again</button>
            </div>
          )}

          {!loading && !error && results && !hasResults && (
            <div className="py-10 text-center">
              <p className="font-display text-xl text-accent">We couldn't find a match.</p>
              <p className="mt-2 text-sm text-ink-muted">Check the spelling, try a shorter search, or explore a department.</p>
            </div>
          )}

          {!loading && !error && !results && (
            <div className="grid gap-8 sm:grid-cols-[1.2fr_1fr]">
              <div>
                <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted/70">Browse departments</p>
                <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                  {categories.slice(0, 8).map((category) => (
                    <li key={category.slug}>
                      <Link href={`/category/${category.slug}`} onClick={onClose} className="flex items-center justify-between rounded-lg px-3 py-2.5 text-sm text-ink transition hover:bg-white hover:text-accent">
                        {category.name}<span aria-hidden="true" className="text-ink-muted/50">→</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              {recent.length > 0 && (
                <div>
                  <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted/70">Recent searches</p>
                  <div className="flex flex-wrap gap-2">{recent.map((term) => <button key={term} type="button" className="chip" onClick={() => runSearch(term)}>{term}</button>)}</div>
                </div>
              )}
            </div>
          )}

          {!loading && !error && results && hasResults && (
            <div className="space-y-7">
              {suggestions.length > 0 && (
                <div>
                  {results.fuzzy && <p className="mb-3 text-[12.5px] text-ink-muted">No exact match — showing close matches.</p>}
                  <ul role="listbox" aria-label="Search suggestions">
                    {suggestions.slice(0, 6).map((suggestion, index) => (
                      <li key={suggestion} id={`search-suggestion-${index}`} role="option" aria-selected={activeSuggestion === index}>
                        <button type="button" className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm ${activeSuggestion === index ? 'bg-white text-accent' : 'text-ink hover:bg-white hover:text-accent'}`} onMouseEnter={() => setActiveSuggestion(index)} onClick={() => runSearch(suggestion)}>
                          <span>{suggestion}</span><span aria-hidden="true">→</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {products.length > 0 && <section><p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted/70">Products</p><ul className="divide-y divide-line/70">{products.slice(0, 6).map((product: any) => <li key={product.id ?? product.slug}><Link href={`/product/${product.slug}`} onClick={onClose} className="group flex items-center gap-4 rounded-lg px-2 py-3 transition hover:bg-white"><span className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-ivory">{product.primary_image ? <img src={product.primary_image} alt="" width={48} height={48} className="h-full w-full object-cover" loading="lazy" /> : null}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-ink group-hover:text-accent">{product.name}</span><span className="block truncate text-xs text-ink-muted">{[product.brand_name, 'See price on Amazon'].filter(Boolean).join(' · ')}</span></span><span aria-hidden="true" className="text-ink-muted/50">→</span></Link></li>)}</ul></section>}

              {matchedCategories.length > 0 && <section><p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted/70">Departments</p><div className="flex flex-wrap gap-2">{matchedCategories.map((category: any) => <Link key={category.slug} href={`/category/${category.slug}`} onClick={onClose} className="chip">{category.name}</Link>)}</div></section>}

              {articles.length > 0 && <section><p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-muted/70">Guides</p><ul className="space-y-1">{articles.slice(0, 4).map((article: any) => <li key={article.id ?? article.slug}><Link href={`/journal/${article.slug}`} onClick={onClose} className="flex items-center justify-between rounded-lg px-2 py-2.5 text-sm text-ink transition hover:bg-white"><span className="truncate">{article.title}</span><span aria-hidden="true" className="ml-3 shrink-0">→</span></Link></li>)}</ul></section>}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-line/70 px-4 py-3 text-[11px] text-ink-muted/70 sm:px-6">
          <span>Prices and availability live on Amazon.</span>
          <button type="button" onClick={() => {
            const normalized = normalizeSearchInput(query);
            if (!normalized.usable) return;
            remember(normalized.query);
            onClose();
            router.push(`/search?q=${encodeURIComponent(normalized.query)}`);
          }} className="link-arrow text-[11px] text-ink-muted hover:text-accent">See all results →</button>
        </div>
      </div>
    </div>
  );
}
