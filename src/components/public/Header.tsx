'use client';

import Link from 'next/link';
import { useState, useEffect, useRef } from 'react';
import SavedBadge from './SavedBadge';
import SearchOverlay from './SearchOverlay';

// UNIT L (owner ruling, 2026-09-26): category links in the nav are PROMOTED
// by the ONE shared predicate — a category appears here only while it holds
// at least one live published product (direct or via children). UNIT W
// (2026-09-28): the LINKS themselves come from the DB (featured ∩
// promotable, labels = the owner's own category names).
//
// 2026-11-19 COMMERCE CHROME (owner: "front design in same this screenshot …
// each major and minor detail same as amazon.com"): the two-tier storefront
// bar a mass-market retailer runs —
//   row 1 (orange): menu · wordmark · where you are shopping from · search
//                   scoped by department · saved · compare · saved count
//   row 2 (dark)  : "All" + the promoted departments + the store's other
//                   real destinations, scrolling sideways when they overflow
//   panel         : the full department list, unchanged in content
// The navigation DATA is untouched: every category link still comes from
// getPromotedNavCategories(), and every href here resolves to a real route
// (chrome-links.guard.test.ts). The wording is the site's own.
export default function Header({
  navCategories = [] as Array<{ slug: string; name: string }>,
  storeLabel = '',
}: {
  navCategories?: Array<{ slug: string; name: string }>;
  storeLabel?: string;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Compact-on-scroll.
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        setScrolled(window.scrollY > 12);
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
      if (target && !target.closest('#department-panel') && !target.closest('#department-trigger')) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, [menuOpen]);

  const openMenu = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setMenuOpen(true);
  };
  const scheduleClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setMenuOpen(false), 140);
  };

  /** The scoped search field — one markup path, rendered in both rows. */
  const searchField = (idPrefix: string) => (
    <form
      action="/search"
      method="get"
      role="search"
      className="flex min-w-0 flex-1 items-stretch overflow-hidden rounded-md bg-white focus-within:ring-2 focus-within:ring-forest/60"
    >
      <label htmlFor={`${idPrefix}-dept`} className="sr-only">Search department</label>
      <select
        id={`${idPrefix}-dept`}
        name="dept"
        defaultValue=""
        className="hidden max-w-[128px] shrink-0 cursor-pointer border-r border-[#d5d5d5] bg-[#f3f3f3] px-2.5 text-[12px] text-[#0f1111] outline-none sm:block"
      >
        <option value="">All</option>
        {navCategories.map((c) => (
          <option key={c.slug} value={c.slug}>{c.name}</option>
        ))}
      </select>
      <label htmlFor={`${idPrefix}-q`} className="sr-only">Search products, brands and guides</label>
      <input
        id={`${idPrefix}-q`}
        name="q"
        type="search"
        placeholder="Search products, brands, guides"
        className="h-10 min-w-0 flex-1 bg-white px-3 text-[13.5px] text-[#0f1111] outline-none placeholder:text-[#6b6b6b]"
      />
      <button
        type="submit"
        aria-label="Search"
        className="flex w-11 shrink-0 items-center justify-center bg-forest text-white transition-colors hover:bg-forest-deep"
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true">
          <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
        </svg>
      </button>
    </form>
  );

  return (
    <header className={`sticky top-0 z-50 ${scrolled ? 'shadow-[0_10px_24px_-18px_rgba(15,17,17,0.7)]' : ''}`}>
      {/* ── Row 1 — the orange commerce bar ─────────────────────────────── */}
      <div className="chrome-bar">
        <div className="container-page flex h-[58px] items-center gap-1.5 sm:gap-3">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
            aria-expanded={mobileOpen}
            className="flex h-9 items-center gap-1 rounded border border-transparent px-1.5 text-[13px] font-semibold text-[#1a1206] transition hover:border-[#1a1206]/40 lg:hidden"
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
            <span className="hidden sm:inline">All</span>
          </button>

          {/* Wordmark */}
          <Link href="/" aria-label="Alaya Insider — home" className="group flex shrink-0 items-center gap-2 rounded px-1 py-1 hover:ring-1 hover:ring-[#1a1206]/30">
            <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-md bg-forest font-display text-[15px] leading-none text-white">A</span>
            <span className="flex flex-col leading-none">
              <span className="font-display text-[20px] tracking-[-0.02em] text-[#1a1206]">Alaya</span>
              <span className="mt-[3px] text-[7.5px] font-semibold uppercase tracking-[0.34em] text-[#1a1206]/70">Insider</span>
            </span>
          </Link>

          {/* Where the affiliate links open — the storefront's own "Deliver to". */}
          {storeLabel && (
            <div className="ml-1 hidden items-start gap-1.5 rounded px-1.5 py-1 leading-tight text-[#1a1206] md:flex">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-0.5 shrink-0">
                <path d="M12 21s7-5.4 7-11a7 7 0 10-14 0c0 5.6 7 11 7 11z" /><circle cx="12" cy="10" r="2.4" />
              </svg>
              <span className="flex flex-col">
                <span className="text-[10.5px] text-[#1a1206]/70">Shopping in</span>
                <span className="text-[12.5px] font-semibold">{storeLabel}</span>
              </span>
            </div>
          )}

          {/* Scoped search — desktop */}
          <div className="mx-auto hidden min-w-0 max-w-[640px] flex-1 sm:flex">
            {searchField('hdr')}
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:ml-0">
            <Link href="/saved" className="hidden flex-col rounded border border-transparent px-2 py-1 leading-tight text-[#1a1206] hover:border-[#1a1206]/40 md:flex">
              <span className="text-[10.5px] text-[#1a1206]/70">Your</span>
              <span className="text-[12.5px] font-semibold">Saved items</span>
            </Link>
            <Link href="/compare" className="hidden flex-col rounded border border-transparent px-2 py-1 leading-tight text-[#1a1206] hover:border-[#1a1206]/40 md:flex">
              <span className="text-[10.5px] text-[#1a1206]/70">Products to</span>
              <span className="text-[12.5px] font-semibold">Compare</span>
            </Link>
            <SavedBadge />
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search"
              className="flex h-9 w-9 items-center justify-center rounded text-[#1a1206] hover:bg-[#1a1206]/10 sm:hidden"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
              </svg>
            </button>
          </div>
        </div>

        {/* Scoped search — mobile, its own row exactly like the reference */}
        <div className="container-page pb-2.5 sm:hidden">{searchField('mob')}</div>
      </div>

      {/* ── Row 2 — the dark department rail ─────────────────────────────── */}
      <div className="chrome-nav">
        <div className="container-page flex h-10 items-center gap-0.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            id="department-trigger"
            onClick={() => setMenuOpen((v) => !v)}
            onMouseEnter={openMenu}
            onMouseLeave={scheduleClose}
            onFocus={openMenu}
            aria-expanded={menuOpen}
            aria-controls="department-panel"
            className="chrome-link shrink-0 font-semibold"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
            All
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`transition-transform duration-300 ${menuOpen ? 'rotate-180' : ''}`}>
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>

          {navCategories.map((category) => (
            <Link key={category.slug} href={`/category/${category.slug}`} className="chrome-link shrink-0">
              {category.name}
            </Link>
          ))}

          <Link href="/products" className="chrome-link shrink-0">Shop all</Link>
          <Link href="/products?sort=popular" className="chrome-link shrink-0">Trending products</Link>
          <Link href="/collections" className="chrome-link shrink-0">Collections</Link>
          <Link href="/journal" className="chrome-link shrink-0">Guides</Link>
          <Link href="/brands" className="chrome-link shrink-0">Brands</Link>
          <Link href="/categories" className="chrome-link shrink-0">All departments</Link>
        </div>
      </div>

      {/* Department panel — the full list behind "All". */}
      {menuOpen && (
        <div
          id="department-panel"
          onMouseEnter={openMenu}
          onMouseLeave={scheduleClose}
          className="absolute left-0 right-0 top-full z-40 hidden max-h-[calc(100vh-104px)] overflow-y-auto border-b border-cardline bg-white shadow-[0_40px_60px_-40px_rgba(15,17,17,0.5)] lg:block"
        >
          <div className="container-page grid grid-cols-[1.7fr_1fr] gap-12 py-8">
            <div>
              <p className="mb-3 text-[13px] font-bold text-[#0f1111]">Departments</p>
              <ul className="grid grid-cols-3 gap-x-5 gap-y-0.5">
                {navCategories.map((category) => (
                  <li key={category.slug}>
                    <Link
                      href={`/category/${category.slug}`}
                      onClick={() => setMenuOpen(false)}
                      className="block rounded px-1.5 py-1.5 text-[13px] text-[#0f1111] hover:bg-cream hover:underline"
                    >
                      {category.name}
                    </Link>
                  </li>
                ))}
                {navCategories.length === 0 && (
                  <li className="py-2 text-[13px] text-ink-muted">Departments open as products are curated.</li>
                )}
              </ul>
              <Link href="/categories" onClick={() => setMenuOpen(false)} className="mt-4 inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#0f1111] underline underline-offset-4">
                All departments
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
              </Link>
            </div>

            <div className="border-l border-cardline pl-10">
              <p className="mb-3 text-[13px] font-bold text-[#0f1111]">Start here</p>
              <ul className="space-y-1.5">
                <li><Link href="/products?sort=popular" onClick={() => setMenuOpen(false)} className="text-[13px] text-ink-muted hover:text-[#0f1111] hover:underline">Trending products</Link></li>
                <li><Link href="/products?editors_pick=true" onClick={() => setMenuOpen(false)} className="text-[13px] text-ink-muted hover:text-[#0f1111] hover:underline">Editor&apos;s picks</Link></li>
                <li><Link href="/collections" onClick={() => setMenuOpen(false)} className="text-[13px] text-ink-muted hover:text-[#0f1111] hover:underline">Collections</Link></li>
                <li><Link href="/brands" onClick={() => setMenuOpen(false)} className="text-[13px] text-ink-muted hover:text-[#0f1111] hover:underline">Brands</Link></li>
                <li><Link href="/journal" onClick={() => setMenuOpen(false)} className="text-[13px] text-ink-muted hover:text-[#0f1111] hover:underline">Buying guides</Link></li>
                <li><Link href="/saved" onClick={() => setMenuOpen(false)} className="text-[13px] text-ink-muted hover:text-[#0f1111] hover:underline">Saved items</Link></li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[75] lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
            className="absolute inset-0 bg-ink/50"
          />
          <div className="absolute inset-y-0 left-0 flex w-[86%] max-w-sm flex-col bg-white shadow-float">
            <div className="flex items-center justify-between bg-forest px-5 py-4 text-white">
              <p className="text-[15px] font-bold">All</p>
              <button type="button" onClick={() => setMobileOpen(false)} aria-label="Close menu" className="flex h-9 w-9 items-center justify-center rounded text-white hover:bg-white/15">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-4">
              <p className="mb-1.5 text-[13px] font-bold text-[#0f1111]">Departments</p>
              <nav aria-label="Mobile departments" className="mb-5 divide-y divide-cardline border-y border-cardline">
                {navCategories.map((category) => (
                  <Link key={category.slug} href={`/category/${category.slug}`} onClick={() => setMobileOpen(false)} className="flex items-center justify-between py-3 text-[14px] text-[#0f1111]">
                    {category.name}
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
                  </Link>
                ))}
                {navCategories.length === 0 && (
                  <p className="py-3 text-[13px] text-ink-muted">Departments open as products are curated.</p>
                )}
              </nav>

              <p className="mb-1.5 text-[13px] font-bold text-[#0f1111]">Shop</p>
              <nav aria-label="Mobile shop" className="mb-5 space-y-0.5">
                {[
                  { href: '/products', label: 'Shop all' },
                  { href: '/products?sort=popular', label: 'Trending products' },
                  { href: '/products?editors_pick=true', label: "Editor's picks" },
                  { href: '/collections', label: 'Collections' },
                  { href: '/brands', label: 'Brands' },
                  { href: '/categories', label: 'All departments' },
                  { href: '/journal', label: 'Guides' },
                  { href: '/compare', label: 'Compare' },
                  { href: '/saved', label: 'Saved items' },
                  { href: '/about', label: 'About' },
                  { href: '/contact', label: 'Contact' },
                ].map((link) => (
                  <Link key={link.href} href={link.href} onClick={() => setMobileOpen(false)} className="block rounded px-1 py-2.5 text-[14px] text-ink-muted hover:bg-cream hover:text-[#0f1111]">
                    {link.label}
                  </Link>
                ))}
              </nav>
            </div>

            <div className="border-t border-cardline px-5 py-4">
              <p className="text-[10.5px] leading-relaxed text-ink-muted/80">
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
