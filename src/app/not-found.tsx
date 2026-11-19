import Link from 'next/link';

const suggestions = [
  { href: '/categories', label: 'Categories' },
  { href: '/collections', label: 'Collections' },
  { href: '/journal', label: 'Journal' },
];

export default function NotFound() {
  return (
    <div className="min-h-[70vh] bg-paper flex items-center justify-center px-4 py-20">
      <div className="w-full max-w-md text-center">
        <p className="text-[10px] uppercase tracking-[0.14em] text-warm">404</p>
        <h1 className="mt-4 font-display text-[clamp(1.9rem,3vw,2.6rem)] leading-[1.08] tracking-[-0.015em] text-accent">
          This page has moved on
        </h1>
        <p className="mt-4 text-[0.9375rem] leading-relaxed text-ink-muted">
          The link is broken or the page no longer exists. The catalogue is still here.
        </p>
        <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link href="/products" className="btn btn-primary w-full sm:w-auto">
            Browse the catalogue
          </Link>
          <Link href="/" className="btn btn-outline w-full sm:w-auto">
            Back home
          </Link>
        </div>
        <div className="mt-12 border-t border-line pt-6">
          <p className="text-[10px] uppercase tracking-[0.14em] text-warm">Try instead</p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-ink-muted">
            {suggestions.map(link => (
              <Link key={link.href} href={link.href} className="link-underline hover:text-accent">
                {link.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
