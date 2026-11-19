'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

/**
 * The only client code on /search: the box. Everything it finds is rendered
 * by the server component around it, so the results exist in the HTML.
 *
 * Typing rewrites the URL with replaceState (no history spam); submitting
 * pushes, so back returns to the previous query.
 */
export default function SearchBox({ initialQuery }: { initialQuery: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initialQuery);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const navigate = (term: string, mode: 'push' | 'replace') => {
    const next = `/search${term.trim().length >= 2 ? `?q=${encodeURIComponent(term.trim())}` : ''}`;
    if (mode === 'replace') router.replace(next);
    else router.push(next);
  };

  return (
    <form
      role="search"
      action="/search"
      onSubmit={(event) => {
        event.preventDefault();
        if (timer.current) clearTimeout(timer.current);
        navigate(value, 'push');
      }}
      className="mb-8 flex h-12 items-center gap-2 rounded-lg border border-line bg-white px-3.5 transition focus-within:border-accent"
    >
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" className="shrink-0 text-ink-muted" aria-hidden="true">
        <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
      </svg>
      <label htmlFor="search-input" className="sr-only">Search products, guides and departments</label>
      <input
        id="search-input"
        name="q"
        type="search"
        value={value}
        onChange={(event) => {
          const next = event.target.value;
          setValue(next);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => navigate(next, 'replace'), 350);
        }}
        placeholder="Search products, guides, categories…"
        autoComplete="off"
        autoFocus={!initialQuery}
        className="min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-ink-muted"
      />
      <button type="submit" className="h-8 rounded-md bg-accent px-3 text-[12px] font-medium text-white transition hover:bg-accent-light">
        Search
      </button>
    </form>
  );
}
