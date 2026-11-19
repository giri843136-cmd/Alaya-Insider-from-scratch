'use client';

// The global boundary replaces the root layout, so it cannot rely on Tailwind
// or the design tokens being loaded. All styling here is inline and local.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '48px 16px',
          background: '#fbfaf7',
          color: '#1b1926',
          fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif',
          WebkitFontSmoothing: 'antialiased',
        }}
      >
        <div style={{ width: '100%', maxWidth: 430, textAlign: 'center' }}>
          <p style={{ margin: 0, fontSize: 10, letterSpacing: '0.14em', textTransform: 'uppercase', color: '#8b7e74' }}>
            Something broke
          </p>
          <h1
            style={{
              margin: '16px 0 0',
              fontFamily: 'Fraunces, "Iowan Old Style", "Palatino Linotype", Georgia, serif',
              fontSize: 38,
              fontWeight: 500,
              lineHeight: 1.08,
              letterSpacing: '-0.015em',
              color: '#2d2b3d',
            }}
          >
            This page could not load
          </h1>
          <p style={{ margin: '16px 0 0', fontSize: 15, lineHeight: 1.6, color: '#57536a' }}>
            The site hit an unexpected error. Trying again usually works.
          </p>
          {error?.message && (
            <div
              style={{
                marginTop: 16,
                padding: 12,
                border: '1px solid #e9e4dc',
                borderRadius: 12,
                background: '#f8f6f3',
                textAlign: 'left',
              }}
            >
              <p style={{ margin: 0, fontSize: 12, color: '#57536a', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}>
                {error.message}
              </p>
              {error?.digest && (
                <p style={{ margin: '6px 0 0', fontSize: 11, color: '#8b7e74' }}>Digest: {error.digest}</p>
              )}
            </div>
          )}
          <div style={{ marginTop: 28, display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              onClick={() => reset()}
              style={{
                height: 46,
                padding: '0 22px',
                borderRadius: 999,
                border: '1px solid #2d2b3d',
                background: '#2d2b3d',
                color: '#fff',
                fontSize: 13,
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Try again
            </button>
            <a
              href="/"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                height: 46,
                padding: '0 22px',
                borderRadius: 999,
                border: '1px solid #d9d2c7',
                color: '#2d2b3d',
                fontSize: 13,
                fontWeight: 500,
                textDecoration: 'none',
              }}
            >
              Back home
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
