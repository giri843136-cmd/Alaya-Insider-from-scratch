'use client';

import Link from 'next/link';
import { useEffect } from 'react';

/**
 * The route error boundary, in the house style. Same composition as the 404 —
 * oversized mark, display line, two ways out — but the mark is a broken rule
 * rather than a numeral, and the raw message is not dumped on the page (it
 * goes to the console with the digest, which is what support needs).
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Application error:', error);
    /**
     * Also tell the server. Until now this failure existed only in the visitor's
     * own console, so a broken page could persist with no record the operator
     * would ever see. Fire-and-forget: keepalive lets the request outlive a
     * navigation, and nothing here may throw into the boundary — the visitor is
     * already having a bad time. No stack, no query string, no identifiers.
     */
    try {
      void fetch('/api/client-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: error?.message || 'unknown error',
          digest: error?.digest || '',
          path: typeof window === 'undefined' ? '' : window.location.pathname,
        }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      /* reporting must never be the second failure */
    }
  }, [error]);

  return (
    <div className="container-page py-16 sm:py-24">
      <div className="grid gap-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.65fr)] lg:items-end">
        <div>
          <span className="section-eyebrow">Something interrupted</span>
          <div aria-hidden="true" className="mt-7 flex items-center gap-3">
            <span className="h-px w-16 bg-line-strong sm:w-24" />
            <span className="font-display text-[clamp(2.5rem,8vw,4.5rem)] leading-none tracking-[-0.04em] text-line-strong">
              {'//'}
            </span>
          </div>
          <h1 className="mt-6 max-w-[22ch] font-display text-[clamp(2rem,4.4vw,3.4rem)] leading-[1.02] tracking-[-0.03em] text-accent">
            This shelf did not load.
          </h1>
          <p className="mt-4 max-w-[48ch] text-[14px] leading-relaxed text-ink-muted">
            The rest of the site is fine — try the page again, or start from the catalogue. If it
            keeps happening, the timestamped error below will help us find it.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => reset()} className="btn btn-primary">
              Try again
            </button>
            <Link href="/products" className="btn btn-outline">
              Browse the catalogue
            </Link>
          </div>
          {error?.digest && (
            <p className="mt-6 text-[11px] text-ink-muted/60">
              Reference <span className="tabular-nums">{error.digest}</span>
            </p>
          )}
        </div>

        <nav aria-label="Suggested pages" className="border-t border-line pt-6 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-warm">Still open</p>
          <ul className="mt-2 divide-y divide-line">
            {[
              ['Home', '/'],
              ['Departments', '/categories'],
              ['The Journal', '/journal'],
              ['Search', '/search'],
            ].map(([label, href]) => (
              <li key={href}>
                <Link href={href} className="group flex items-center justify-between gap-4 py-4">
                  <span className="font-display text-[17px] leading-snug text-ink transition-colors group-hover:text-accent">
                    {label}
                  </span>
                  <svg
                    width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
                    className="shrink-0 text-ink-muted transition-transform duration-300 ease-out-expo group-hover:translate-x-0.5 group-hover:text-accent"
                  >
                    <path d="M5 12h14M12 5l7 7-7 7" />
                  </svg>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </div>
  );
}
