'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useEffect, useRef } from 'react';
import SavedBadge from './SavedBadge';
import SearchOverlay from './SearchOverlay';
import { HEADER_RAIL_SEED, visibleLinks, type ChromeLink } from '@/lib/chrome-defaults';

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
// 2026-11-20: the rail's fixed links and the department list both arrive from
// the layout — chrome from the `menus` table (admin-owned, seeded with the
// exact chrome that shipped), departments from getNavDepartments() (all of
// them, not only the promoted ones). The wording is still the site's own.
export default function Header({
  navDepartments = [] as Array<{ slug: string; name: string; is_live?: boolean }>,
  railLinks = HEADER_RAIL_SEED,
}: {
  navDepartments?: Array<{ slug: string; name: string; is_live?: boolean }>;
  railLinks?: ChromeLink[];
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // /search already IS a search box. Opening the palette on top of it would put
  // two search inputs on one screen (owner report, 2026-11-26), so on that page
  // the header trigger moves focus to the page's own field instead.
  const pathname = usePathname();
  const onSearchPage = pathname === '/search' || pathname.startsWith('/search/');
  const focusPageSearch = () => {
    const el = document.getElementById('page-search-input') as HTMLInputElement | null;
    if (!el) return false;
    el.scrollIntoView({ block: 'center' });
    el.focus({ preventScroll: true });
    return true;
  };
  const openSearch = () => {
    if (onSearchPage && focusPageSearch()) return;
    setSearchOpen(true);
  };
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

  // ⌘K / Ctrl+K opens search from anywhere on the storefront — except on
  // /search, where it focuses the page's field rather than opening a second one.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (onSearchPage && focusPageSearch()) return;
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSearchPage]);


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
        {navDepartments.map((c) => (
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

          {/* 2026-11-20 (owner): the "Shopping in <country>" block is gone.
              The buy panel already states which Amazon store each link opens,
              and the block was crowding the search field on tablets. */}

          {/* Scoped search — desktop */}
          <div className="mx-auto hidden min-w-[220px] max-w-[640px] flex-1 sm:flex">
            {searchField('hdr')}
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:ml-0">
            <Link href="/saved" className="hidden items-center rounded border border-transparent px-2 py-1.5 text-[12.5px] font-semibold leading-none text-[#1a1206] hover:border-[#1a1206]/40 lg:inline-flex">
              Saved items
            </Link>
            <Link href="/compare" className="hidden items-center rounded border border-transparent px-2 py-1.5 text-[12.5px] font-semibold leading-none text-[#1a1206] hover:border-[#1a1206]/40 lg:inline-flex">
              Compare
            </Link>
            <SavedBadge />
            <button
              type="button"
              onClick={openSearch}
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

          {navDepartments.map((category) => (
            <Link key={category.slug} href={`/category/${category.slug}`} className="chrome-link shrink-0">
              {category.name}
            </Link>
          ))}

          {/* JOB B (owner, 2026-11-20): labels, hrefs, order and visibility
              come from the `menus` table via the admin; the seed array is the
              fallback so a fresh database renders the same rail. */}
          {visibleLinks(railLinks).map((link) => (
            <Link key={`${link.href}-${link.label}`} href={link.href} className="chrome-link shrink-0">
              {link.label}
            </Link>
          ))}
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
                {navDepartments.map((category) => (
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
                {navDepartments.length === 0 && (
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
                {navDepartments.map((category) => (
                  <Link key={category.slug} href={`/category/${category.slug}`} onClick={() => setMobileOpen(false)} className="flex items-center justify-between py-3 text-[14px] text-[#0f1111]">
                    {category.name}
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
                  </Link>
                ))}
                {navDepartments.length === 0 && (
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

      {/* Never render the palette over /search: that page carries its own field,
          so a second search input would be a duplicate (owner report, 2026-11-26).
          Deriving it here means an open palette cannot survive the navigation. */}
      {searchOpen && !onSearchPage && (
        <SearchOverlay open onClose={() => setSearchOpen(false)} categories={navDepartments} />
      )}
    </header>
  );
}
