import Link from 'next/link';

/**
 * 404, in the house style. The previous page was a centred grey card with a
 * generic "Go Home" button; this one reads like the rest of the storefront —
 * an oversized numeral, one line of display type, and a short list of places
 * that do exist. It stays a server component: the route must answer HTTP 404,
 * not a soft 200.
 */
const SUGGESTIONS: Array<[string, string, string]> = [
  ['The catalogue', 'Every product, one grid', '/products'],
  ['Departments', 'Fifteen shelves to browse', '/categories'],
  ['The Journal', 'Buying guides and notes', '/journal'],
  ['Search', 'Look for something specific', '/search'],
];

export default function NotFound() {
  return (
    <div className="container-page py-16 sm:py-24">
      <div className="grid gap-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.65fr)] lg:items-end">
        <div>
          <span className="section-eyebrow">Error 404</span>
          <p
            aria-hidden="true"
            className="mt-5 font-display text-[clamp(5rem,17vw,10rem)] leading-[0.78] tracking-[-0.055em] text-line-strong"
          >
            404
          </p>
          <h1 className="mt-6 max-w-[20ch] font-display text-[clamp(2rem,4.4vw,3.4rem)] leading-[1.02] tracking-[-0.03em] text-accent">
            This page has moved on.
          </h1>
          <p className="mt-4 max-w-[46ch] text-[14px] leading-relaxed text-ink-muted">
            The link may be old, or the product may have left the catalogue. Everything below is
            still where we left it.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/" className="btn btn-primary">
              Back to the homepage
            </Link>
            <Link href="/products" className="btn btn-outline">
              Browse the catalogue
            </Link>
          </div>
        </div>

        <nav aria-label="Suggested pages" className="border-t border-line pt-6 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-warm">Try instead</p>
          <ul className="mt-2 divide-y divide-line">
            {SUGGESTIONS.map(([label, note, href]) => (
              <li key={href}>
                <Link href={href} className="group flex items-center justify-between gap-4 py-4">
                  <span>
                    <span className="block font-display text-[17px] leading-snug text-ink transition-colors group-hover:text-accent">
                      {label}
                    </span>
                    <span className="mt-0.5 block text-[11.5px] text-ink-muted">{note}</span>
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
