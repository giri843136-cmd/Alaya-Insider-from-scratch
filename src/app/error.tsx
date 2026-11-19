'use client';

import { useEffect } from 'react';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Application error:', error);
  }, [error]);

  return (
    <div className="min-h-[70vh] bg-paper flex items-center justify-center px-4 py-20">
      <div className="w-full max-w-md text-center">
        <p className="text-[10px] uppercase tracking-[0.14em] text-warm">Something broke</p>
        <h1 className="mt-4 font-display text-[clamp(1.9rem,3vw,2.6rem)] leading-[1.08] tracking-[-0.015em] text-accent">
          This page could not load
        </h1>
        <p className="mt-4 text-[0.9375rem] leading-relaxed text-ink-muted">
          An unexpected error interrupted the page. Trying again usually works.
        </p>
        {error?.message && (
          <p className="mt-4 break-all rounded-[12px] border border-line bg-ivory p-3 text-xs text-ink-muted">
            {error.message}
          </p>
        )}
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <button onClick={() => reset()} className="btn btn-primary w-full sm:w-auto">
            Try again
          </button>
          <a href="/" className="btn btn-outline w-full sm:w-auto">
            Back home
          </a>
        </div>
      </div>
    </div>
  );
}
