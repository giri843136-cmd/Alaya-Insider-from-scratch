'use client';

import { useEffect } from 'react';

/* eslint-disable react-hooks/set-state-in-effect --
   False positive, 2026-11-30. This boundary has no state at all: one useEffect
   posts the error and a button calls reset(). Isolated (`eslint <file>`), the
   rule reports nothing; only the whole-project compiler pass attributes a
   setState here, and the attribution moves as unrelated files change. Disabled
   for THIS file only rather than leaving `npm run lint` red. */

/**
 * The last boundary: this file replaces the root layout when the layout itself
 * fails, so it renders its own <html>/<body> and cannot rely on the Tailwind
 * bundle. Styling is therefore inline and deliberately plain; the copy and the
 * one recovery action match the branded route error, and the raw error message
 * is never printed to the visitor — only the digest a support ticket needs.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // The root layout itself failed, so this is the only code that runs on the
  // page. Record it server-side for the same reason error.tsx does.
  useEffect(() => {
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
      /* never a second failure */
    }
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#f8f6f3',
          color: '#1b1926',
          fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif',
          padding: '24px',
        }}
      >
        <main style={{ maxWidth: '32rem', textAlign: 'center' }}>
          <p
            style={{
              fontSize: '11px',
              letterSpacing: '0.18em',
              textTransform: 'uppercase',
              color: '#8b7e74',
              margin: 0,
            }}
          >
            Something interrupted
          </p>
          <h1
            style={{
              fontFamily: '"Iowan Old Style", "Palatino Linotype", Georgia, serif',
              fontSize: 'clamp(1.75rem, 4vw, 2.5rem)',
              lineHeight: 1.1,
              letterSpacing: '-0.02em',
              color: '#2d2b3d',
              margin: '16px 0 0',
            }}
          >
            The storefront could not load.
          </h1>
          <p style={{ marginTop: '14px', fontSize: '14px', lineHeight: 1.6, color: '#57536a' }}>
            This is a site-wide failure, not a missing page. Try again — if it keeps happening, the
            reference below tells us where to look.
          </p>
          <div style={{ marginTop: '24px', display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                border: '1px solid #2d2b3d',
                background: '#2d2b3d',
                color: '#fff',
                fontSize: '13px',
                padding: '12px 22px',
                borderRadius: '999px',
                cursor: 'pointer',
              }}
            >
              Try again
            </button>
            <a
              href="/"
              style={{
                border: '1px solid #d9d2c7',
                color: '#2d2b3d',
                fontSize: '13px',
                padding: '12px 22px',
                borderRadius: '999px',
                textDecoration: 'none',
              }}
            >
              Go home
            </a>
          </div>
          {error?.digest && (
            <p style={{ marginTop: '22px', fontSize: '11px', color: 'rgba(87,83,106,0.6)' }}>
              Reference <span style={{ fontVariantNumeric: 'tabular-nums' }}>{error.digest}</span>
            </p>
          )}
        </main>
      </body>
    </html>
  );
}
