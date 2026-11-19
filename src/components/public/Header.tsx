'use client';

import Link from 'next/link';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import SavedBadge from './SavedBadge';
import SearchOverlay from './SearchOverlay';

// UNIT L (owner ruling, 2026-09-26): category links in the nav are PROMOTED
// by the ONE shared predicate — a category appears here only while it holds
// at least one live published product (direct or via children). UNIT W
// (2026-09-28): the LINKS themselves come from the DB (featured ∩
// promotable, labels = the owner's own category names) instead of
// hard-coded legacy slugs — after the 15-main reconciliation the old
// hard-coded slugs are demoted children.
//
// 2026 storefront refresh: the chrome is now a two-tier header —
//   utility bar (scrolled away) / sticky shop bar (logo, departments,
//   command-palette search, saved items) — plus a full-width department
//   panel and a slide-in mobile drawer. Navigation data is untouched:
//   every category link still comes from getPromotedNavCategories().
export default function Header({ navCategories = [] as Array<{ slug: string; name: string }> }: { navCategories?: Array<{ slug: string; name: string }> }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [progress, setProgress] = useState(0);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const router = useRouter();

  // Compact-on-scroll + reading progress.
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        const y = window.scrollY;
        const doc = document.documentElement;
        const max = doc.scrollHeight - window.innerHeight;
        setScrolled(y > 12);
        setProgress(max > 0 ? Math.min(1, y / max) : 0);
        frame = 0;
      });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  // Body scroll lock for the mobile drawer.
  useEffect(() => {
    if (!mobileOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [mobileOpen]);

  // ⌘K / Ctrl+K opens search from anywhere on the storefront.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Escape or a click outside closes the department panel.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target?.closest('#department-panel') || target?.closest('#department-trigger')) return;
      setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [menuOpen]);

  const openMenu = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setMenuOpen(true);
  }, []);
  const scheduleClose = useCallback(() => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setMenuOpen(false), 140);
  }, []);

  const navLinks = [
    { href: '/products', label: 'Shop All' },
    ...navCategories.map((c) => ({ href: `/category/${c.slug}`, label: c.name })),
    { href: '/journal', label: 'Guides' },
    { href: '/collections', label: 'Collections' },
  ];
  // The inline bar shows a curated slice; every department lives in the panel.
  const inlineCategories = navCategories.slice(0, 4);

  return (
    <header className={`sticky top-0 z-50 ${scrolled ? 'is-scrolled' : ''}`}>
      {/* Reading progress — a hairline, never a distraction. */}
      <div aria-hidden="true" className="pointer-events-none fixed left-0 right-0 top-0 z-[60] h-[2px]">
        <div
          className="h-full origin-left bg-accent/70 transition-transform duration-150 ease-out"
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>

      {/* Utility bar — scrolls away with the page. */}
      <div className="on-dark hidden bg-ink text-white/55 sm:block">
        <div className="container-page flex h-9 items-center justify-between text-[11px]">
          <p className="flex items-center gap-2 tracking-[0.02em]">
            <span aria-hidden="true" className="h-1 w-1 rounded-full bg-sage-light" />
            Curated picks · every affiliate link disclosed
          </p>
          <nav aria-label="Secondary" className="flex items-center gap-6">
            <Link href="/compare" className="transition-colors hover:text-white">Compare</Link>
            <Link href="/about" className="transition-colors hover:text-white">About</Link>
            <Link href="/contact" className="transition-colors hover:text-white">Contact</Link>
          </nav>
        </div>
      </div>

      {/* Sticky shop bar */}
      <div className={`border-b border-line/80 bg-paper/85 backdrop-blur-xl transition-all duration-300 ${scrolled ? 'bg-paper/95 shadow-[0_14px_34px_-30px_rgba(27,25,38,0.65)]' : ''}`}>
        <div className="container-page flex h-[64px] items-center gap-2 md:h-[68px]">
          {/* Mobile menu */}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
            aria-expanded={mobileOpen}
            className="-ml-2 flex h-10 w-10 items-center justify-center rounded-full text-ink transition hover:bg-accent/5 xl:hidden"
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h10" />
            </svg>
          </button>

          {/* Wordmark */}
          <Link href="/" aria-label="Alaya Insider — home" className="group flex items-center gap-2.5">
            <span aria-hidden="true" className="flex h-9 w-9 items-center justify-center rounded-full bg-accent font-display text-[15px] leading-none text-white transition-transform duration-500 ease-out-expo group-hover:-rotate-6">
              A
            </span>
            <span className="flex flex-col leading-none">
              <span className="font-display text-[21px] tracking-[-0.02em] text-accent">Alaya</span>
              <span className="mt-[5px] text-[8px] font-semibold uppercase tracking-[0.36em] text-warm">Insider</span>
            </span>
          </Link>

          {/* Inline departments */}
          <nav aria-label="Shop departments" className="ml-6 hidden items-center gap-0.5 xl:flex">
            <div
              className="relative"
              onMouseEnter={openMenu}
              onMouseLeave={scheduleClose}
            >
              <button
                type="button"
                id="department-trigger"
                onClick={() => setMenuOpen((v) => !v)}
                onFocus={openMenu}
                aria-expanded={menuOpen}
                aria-controls="department-panel"
                className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition ${menuOpen ? 'bg-accent/5 text-accent' : 'text-ink/75 hover:bg-accent/5 hover:text-accent'}`}
              >
                Shop
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`transition-transform duration-300 ${menuOpen ? 'rotate-180' : ''}`}>
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>
            </div>
            {inlineCategories.map((category) => (
              <Link key={category.slug} href={`/category/${category.slug}`} className="flex h-9 items-center rounded-full px-3 text-[13px] font-medium text-ink/75 transition hover:bg-accent/5 hover:text-accent">
                {category.name}
              </Link>
            ))}
            <Link href="/journal" className="flex h-9 items-center rounded-full px-3 text-[13px] font-medium text-ink/75 transition hover:bg-accent/5 hover:text-accent">Guides</Link>
            <Link href="/collections" className="flex h-9 items-center rounded-full px-3 text-[13px] font-medium text-ink/75 transition hover:bg-accent/5 hover:text-accent">Collections</Link>
          </nav>

          <div className="ml-auto flex items-center gap-1">
            {/* Amazon-grammar pass: a real search FIELD, not a trigger button —
                submit works with no JavaScript, and ⌘K still opens the overlay
                for keyboard users. */}
            <form
              action="/search"
              role="search"
              onSubmit={() => setSearchOpen(false)}
              className="hidden h-10 items-center gap-2 rounded-lg border border-line bg-white pl-3 pr-1.5 transition focus-within:border-accent hover:border-line-strong md:flex md:w-[240px] xl:w-[320px]"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true" className="shrink-0 text-ink-muted">
                <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
              </svg>
              <label htmlFor="site-search" className="sr-only">Search products, brands and guides</label>
              <input
                id="site-search"
                name="q"
                type="search"
                placeholder="Search products, brands, guides"
                autoComplete="off"
                className="min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-muted/80"
              />
              <button
                type="submit"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-accent text-white transition hover:bg-accent-light"
                aria-label="Search"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
                </svg>
              </button>
            </form>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search"
              className="flex h-10 w-10 items-center justify-center rounded-full text-ink transition hover:bg-accent/5 md:hidden"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
              </svg>
            </button>

            <SavedBadge />

            <Link href="/products" className="btn btn-primary btn-sm ml-1 hidden md:inline-flex">
              Shop all
            </Link>
          </div>
        </div>

        {/* Department panel — full width, type-led, closes on leave/Escape. */}
        {menuOpen && (
          <>
            <div
              id="department-panel"
              onMouseEnter={openMenu}
              onMouseLeave={scheduleClose}
              className="absolute left-0 right-0 top-full z-40 hidden border-b border-line bg-paper shadow-[0_40px_60px_-40px_rgba(27,25,38,0.35)] xl:block"
            >
              <div className="container-page grid grid-cols-[1.6fr_1fr] gap-12 py-9">
                <div>
                  <p className="mb-4 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-muted/70">Departments</p>
                  <ul className="grid grid-cols-3 gap-x-8 gap-y-1">
                    {navCategories.map((category) => (
                      <li key={category.slug}>
                        <Link
                          href={`/category/${category.slug}`}
                          onClick={() => setMenuOpen(false)}
                          className="group flex items-center justify-between gap-2 rounded-lg py-2 text-[13px] font-medium text-ink/80 transition hover:text-accent"
                        >
                          <span>{category.name}</span>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="opacity-0 transition-all duration-300 group-hover:translate-x-0.5 group-hover:opacity-100">
                            <path d="M5 12h14M12 5l7 7-7 7" />
                          </svg>
                        </Link>
                      </li>
                    ))}
                    {navCategories.length === 0 && (
                      <li className="py-2 text-[13px] text-ink-muted">Departments open as products are curated.</li>
                    )}
                  </ul>
                  <Link href="/categories" onClick={() => setMenuOpen(false)} className="link-arrow mt-5">
                    All departments
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7" /></svg>
                  </Link>
                </div>

                <div className="border-l border-line pl-12">
                  <p className="mb-4 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-muted/70">Start here</p>
                  <ul className="space-y-2.5">
                    <li><Link href="/products?sort=popular" onClick={() => setMenuOpen(false)} className="text-[13px] text-ink/80 transition hover:text-accent">Trending products</Link></li>
                    <li><Link href="/products?editors_pick=true" onClick={() => setMenuOpen(false)} className="text-[13px] text-ink/80 transition hover:text-accent">Editor&apos;s picks</Link></li>
                    <li><Link href="/collections" onClick={() => setMenuOpen(false)} className="text-[13px] text-ink/80 transition hover:text-accent">Collections</Link></li>
                    <li><Link href="/brands" onClick={() => setMenuOpen(false)} className="text-[13px] text-ink/80 transition hover:text-accent">Brands</Link></li>
                    <li><Link href="/journal" onClick={() => setMenuOpen(false)} className="text-[13px] text-ink/80 transition hover:text-accent">Buying guides</Link></li>
                    <li><Link href="/saved" onClick={() => setMenuOpen(false)} className="text-[13px] text-ink/80 transition hover:text-accent">Saved items</Link></li>
                  </ul>
                  <p className="mt-7 max-w-[220px] font-display text-[15px] leading-snug text-accent">
                    Better products, better choices — curated for everyday life.
                  </p>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[75] xl:hidden">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
            className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]"
          />
          <div className="absolute inset-y-0 left-0 flex w-[86%] max-w-sm flex-col bg-paper shadow-float">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <Link href="/" onClick={() => setMobileOpen(false)} aria-label="Alaya Insider — home" className="flex items-center gap-2.5">
                <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-full bg-accent font-display text-[13px] text-white">A</span>
                <span className="flex flex-col leading-none">
                  <span className="font-display text-[18px] tracking-tight text-accent">Alaya</span>
                  <span className="mt-1 text-[7px] font-semibold uppercase tracking-[0.34em] text-warm">Insider</span>
                </span>
              </Link>
              <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close menu" className="flex h-10 w-10 items-center justify-center rounded-full text-ink transition hover:bg-accent/5">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-5">
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const data = new FormData(event.currentTarget);
                  const q = String(data.get('q') || '').trim();
                  if (q) {
                    setMobileOpen(false);
                    router.push(`/search?q=${encodeURIComponent(q)}`);
                  }
                }}
                className="mb-6 flex items-center gap-2 rounded-full border border-line bg-white px-4"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" className="text-ink-muted" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
                <input name="q" type="search" placeholder="Search products, brands, guides…" aria-label="Search" className="h-11 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-ink-muted/60" />
              </form>

              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-muted/70">Departments</p>
              <nav aria-label="Mobile departments" className="mb-6 divide-y divide-line/70 border-y border-line/70">
                <Link href="/products" onClick={() => setMobileOpen(false)} className="flex items-center justify-between py-3.5 text-[15px] font-medium text-ink">Shop all <span aria-hidden="true" className="text-ink-muted/40">→</span></Link>
                {navCategories.map((category) => (
                  <Link key={category.slug} href={`/category/${category.slug}`} onClick={() => setMobileOpen(false)} className="flex items-center justify-between py-3.5 text-[15px] text-ink/85">
                    {category.name}
                    <span aria-hidden="true" className="text-ink-muted/40">→</span>
                  </Link>
                ))}
              </nav>

              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-muted/70">Discover</p>
              <nav aria-label="Mobile discover" className="space-y-1">
                {[
                  { href: '/journal', label: 'Guides' },
                  { href: '/collections', label: 'Collections' },
                  { href: '/categories', label: 'All departments' },
                  { href: '/brands', label: 'Brands' },
                  { href: '/compare', label: 'Compare' },
                  { href: '/saved', label: 'Saved items' },
                  { href: '/about', label: 'About' },
                  { href: '/contact', label: 'Contact' },
                ].map((link) => (
                  <Link key={link.href} href={link.href} onClick={() => setMobileOpen(false)} className="block rounded-lg px-1 py-2.5 text-[14px] text-ink-muted transition hover:text-accent">
                    {link.label}
                  </Link>
                ))}
              </nav>
            </div>

            <div className="border-t border-line px-5 py-4">
              <p className="text-[10px] leading-relaxed text-ink-muted/70">
                Curated picks · every affiliate link disclosed · prices live on Amazon.
              </p>
            </div>
          </div>
        </div>
      )}

      {searchOpen && (
        <SearchOverlay open onClose={() => setSearchOpen(false)} categories={navCategories} />
      )}
    </header>
  );
}
